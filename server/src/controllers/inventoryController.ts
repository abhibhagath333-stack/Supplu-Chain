import type { NextFunction, Request, Response } from 'express';
import type { Server as SocketIOServer } from 'socket.io';
import { InventoryItemModel } from '../models/InventoryItem.js';
import { ReplenishmentRecordModel } from '../models/ReplenishmentRecord.js';
import { ShipmentModel } from '../models/Shipment.js';
import { AppError } from '../middleware/validate.js';
import { emitInventoryEvent, emitShipmentEvent } from '../sockets/trackingSocket.js';
import {
  confirmReplenishmentReceipt,
  getEnrichedInventoryByProductId,
  getEnrichedInventoryList,
  syncInventoryForShipment,
} from '../services/inventorySyncService.js';
import {
  INDIAN_CITY_HUBS,
  calculateRoadDistanceKm,
  toGeoLocationDetail,
} from '../seed/indiaCities.js';
import type {
  AdjustStockInput,
  ConfirmReceiptInput,
  CreateInventoryInput,
  CreateReplenishmentOrderInput,
  ListInventoryQuery,
  UpdateInventoryInput,
} from '../validators/inventoryValidators.js';

function getIo(req: Request): SocketIOServer | undefined {
  return req.app.get('io') as SocketIOServer | undefined;
}

function getParamId(req: Request): string {
  const raw = req.params.id;
  return Array.isArray(raw) ? raw[0] : raw;
}

export async function listInventory(
  _req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const query = res.locals.validatedQuery as ListInventoryQuery;
    const allItems = await getEnrichedInventoryList({
      reviewPeriodDaysOverride: query.reviewPeriodDays,
    });

    const warehouses = Array.from(new Set(allItems.map((i) => i.warehouse))).sort();

    let filtered = allItems.filter((item) => {
      if (query.riskStatus && query.riskStatus !== 'All') {
        if (item.prediction.riskStatus !== query.riskStatus) return false;
      }
      if (query.warehouse && query.warehouse !== 'All') {
        if (item.warehouse !== query.warehouse) return false;
      }
      if (query.search) {
        const q = query.search.toLowerCase();
        const hit =
          item.productId.toLowerCase().includes(q) ||
          item.productName.toLowerCase().includes(q) ||
          item.sku.toLowerCase().includes(q) ||
          item.warehouse.toLowerCase().includes(q) ||
          item.city.toLowerCase().includes(q) ||
          item.supplierName.toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });

    const riskRank: Record<string, number> = {
      'Stockout Predicted': 5,
      Critical: 4,
      'At Risk': 3,
      'Low Stock': 2,
      Healthy: 1,
    };

    filtered = filtered.sort((a, b) => {
      const dir = query.sortOrder === 'asc' ? 1 : -1;
      switch (query.sortBy) {
        case 'productId':
          return a.productId.localeCompare(b.productId) * dir;
        case 'productName':
          return a.productName.localeCompare(b.productName) * dir;
        case 'availableStock':
          return (a.availableStock - b.availableStock) * dir;
        case 'averageDailyDemand':
          return (a.averageDailyDemand - b.averageDailyDemand) * dir;
        case 'reorderPoint':
          return (a.prediction.reorderPoint - b.prediction.reorderPoint) * dir;
        case 'riskStatus':
          return (riskRank[a.prediction.riskStatus] - riskRank[b.prediction.riskStatus]) * dir;
        case 'daysRemaining':
        default: {
          const da = a.prediction.daysRemaining ?? 99999;
          const db = b.prediction.daysRemaining ?? 99999;
          return (da - db) * dir;
        }
      }
    });

    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / query.limit));
    const start = (query.page - 1) * query.limit;
    const paged = filtered.slice(start, start + query.limit);

    res.status(200).json({
      success: true,
      data: paged,
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages,
        hasNextPage: query.page < totalPages,
        hasPrevPage: query.page > 1,
        warehouses,
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function getInventoryOverview(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const rawReview = req.query.reviewPeriodDays;
    const reviewPeriodDaysOverride =
      typeof rawReview === 'string' && !Number.isNaN(Number(rawReview))
        ? Math.max(1, Math.min(90, Number(rawReview)))
        : undefined;

    const [items, linkedShipments] = await Promise.all([
      getEnrichedInventoryList({ reviewPeriodDaysOverride }),
      ShipmentModel.findAllReplenishmentLinked(),
    ]);

    const pendingShipments = linkedShipments.filter(
      (s) =>
        Boolean(s.targetInventoryProductId) &&
        ['Processing', 'Dispatched', 'In Transit', 'Delayed'].includes(s.status)
    );

    const totalProducts = items.length;
    const totalAvailableInventory = items.reduce((sum, i) => sum + i.availableStock, 0);
    const totalAvailableValueInr = items.reduce(
      (sum, i) => sum + i.availableStock * i.unitCostInr,
      0
    );

    const productsAtRisk = items.filter((i) =>
      ['Low Stock', 'At Risk', 'Critical', 'Stockout Predicted'].includes(
        i.prediction.riskStatus
      )
    ).length;

    const predictedStockouts = items.filter(
      (i) => i.prediction.riskStatus === 'Stockout Predicted'
    ).length;

    const pendingIncomingValue = pendingShipments.reduce(
      (sum, s) => sum + (s.estimatedValueInr || 0),
      0
    );
    const recommendedOrderValue = items
      .filter((i) => i.recommendation.needsReorder)
      .reduce((sum, i) => sum + i.recommendation.estimatedReorderCostInr, 0);
    const pendingReplenishmentValueInr =
      pendingIncomingValue > 0 ? pendingIncomingValue : recommendedOrderValue;

    const riskBreakdown = {
      Healthy: 0,
      'Low Stock': 0,
      'At Risk': 0,
      Critical: 0,
      'Stockout Predicted': 0,
    };
    for (const i of items) {
      riskBreakdown[i.prediction.riskStatus] += 1;
    }

    const stockComparisonChart = items.slice(0, 10).map((i) => ({
      sku: i.sku,
      product: i.productCategory,
      city: i.city,
      availableStock: i.availableStock,
      reorderPoint: i.prediction.reorderPoint,
      safetyStock: i.safetyStock,
      incomingStock: i.incomingStock,
    }));

    const projectedConsumptionChart = Array.from({ length: 8 }, (_, day) => {
      let totalRemaining = 0;
      for (const item of items) {
        const consumed = item.averageDailyDemand * day;
        totalRemaining += Math.max(0, Math.round(item.availableStock - consumed));
      }
      return {
        day: day === 0 ? 'Today' : `Day +${day}`,
        projectedAvailable: totalRemaining,
      };
    });

    const shortagePredictions = items
      .filter((i) => i.prediction.riskStatus !== 'Healthy')
      .sort((a, b) => (a.prediction.daysRemaining ?? 999) - (b.prediction.daysRemaining ?? 999));

    const restockRecommendations = items
      .filter((i) => i.recommendation.needsReorder)
      .sort(
        (a, b) =>
          b.recommendation.estimatedReorderCostInr - a.recommendation.estimatedReorderCostInr
      );

    const pendingReceipts = items.flatMap((i) =>
      i.linkedShipments
        .filter((s) => s.status === 'Delivered' && !s.inventoryReceived)
        .map((s) => ({
          ...s,
          productId: i.productId,
          productName: i.productName,
          sku: i.sku,
          warehouse: i.warehouse,
          quantityUnit: i.quantityUnit,
        }))
    );

    res.status(200).json({
      success: true,
      data: {
        totalProducts,
        totalAvailableInventory,
        totalAvailableValueInr,
        productsAtRisk,
        predictedStockouts,
        pendingReplenishmentValueInr,
        pendingIncomingValueInr: pendingIncomingValue,
        recommendedOrderValueInr: recommendedOrderValue,
        riskBreakdown,
        stockComparisonChart,
        projectedConsumptionChart,
        shortagePredictions,
        restockRecommendations,
        pendingReceipts,
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function getInventoryById(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const idParam = getParamId(req);
    const rawReview = req.query.reviewPeriodDays;
    const reviewPeriodDaysOverride =
      typeof rawReview === 'string' && !Number.isNaN(Number(rawReview))
        ? Math.max(1, Math.min(90, Number(rawReview)))
        : undefined;

    const item = await getEnrichedInventoryByProductId(idParam, {
      reviewPeriodDaysOverride,
    });
    if (!item) {
      throw new AppError(
        404,
        'INVENTORY_NOT_FOUND',
        `Inventory product "${idParam}" not found.`
      );
    }

    res.status(200).json({
      success: true,
      data: item,
    });
  } catch (error) {
    next(error);
  }
}

export async function createInventory(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const input = req.body as CreateInventoryInput;
    const productId =
      input.productId ||
      `INV-${input.city.slice(0, 3).toUpperCase()}-${Math.floor(100 + Math.random() * 899)}`;

    const created = await InventoryItemModel.create({
      ...input,
      productId,
      expectedNextReplenishmentDate: null,
      isDemo: false,
      datasetNamespace: 'user',
      lastRestockedDate: new Date(),
      consumptionHistory:
        input.averageDailyDemand > 0
          ? [
              {
                date: new Date(),
                quantityUsed: input.averageDailyDemand,
                notes: 'Initial baseline demand registered.',
                source: 'historical',
              },
            ]
          : [],
    });

    const enriched = await getEnrichedInventoryByProductId(created.productId);
    emitInventoryEvent(getIo(req), 'inventory:updated', {
      productId: created.productId,
      source: 'api',
    });

    res.status(201).json({
      success: true,
      message: `Inventory item ${created.productId} registered.`,
      data: enriched,
    });
  } catch (error) {
    next(error);
  }
}

export async function updateInventory(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const idParam = getParamId(req).trim().toUpperCase();
    const updates = req.body as UpdateInventoryInput;

    const existing = await InventoryItemModel.findByProductIdOrSku(idParam);
    if (!existing) {
      throw new AppError(404, 'INVENTORY_NOT_FOUND', `Inventory product "${idParam}" not found.`);
    }

    if (
      updates.reservedStock !== undefined &&
      updates.reservedStock > existing.currentStock
    ) {
      throw new AppError(
        400,
        'INVALID_RESERVED_STOCK',
        `Reserved stock (${updates.reservedStock}) cannot exceed current stock (${existing.currentStock}).`
      );
    }

    await InventoryItemModel.updateByProductId(existing.productId, updates);

    const enriched = await getEnrichedInventoryByProductId(existing.productId);
    emitInventoryEvent(getIo(req), 'inventory:updated', {
      productId: existing.productId,
      source: 'api',
    });

    res.status(200).json({
      success: true,
      message: `Inventory ${existing.productId} updated.`,
      data: enriched,
    });
  } catch (error) {
    next(error);
  }
}

export async function adjustInventoryStock(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const idParam = getParamId(req).trim().toUpperCase();
    const { adjustmentType, quantity, notes } = req.body as AdjustStockInput;

    const item = await InventoryItemModel.findByProductIdOrSku(idParam);
    if (!item) {
      throw new AppError(404, 'INVENTORY_NOT_FOUND', `Inventory product "${idParam}" not found.`);
    }

    let nextCurrentStock = item.currentStock;
    let nextReservedStock = item.reservedStock;
    let nextDemandSource = item.demandSource;
    let nextAvgDailyDemand = item.averageDailyDemand;
    let nextLastRestockedDate = item.lastRestockedDate;
    const nextHistory = [...item.consumptionHistory];

    if (adjustmentType === 'consume') {
      const available = item.currentStock - item.reservedStock;
      if (quantity > available) {
        throw new AppError(
          400,
          'INSUFFICIENT_AVAILABLE_STOCK',
          `Cannot consume ${quantity} ${item.quantityUnit}: only ${available} ${item.quantityUnit} available.`
        );
      }
      nextCurrentStock -= quantity;
      nextHistory.push({
        date: new Date(),
        quantityUsed: quantity,
        notes: notes || 'Recorded consumption.',
        source: 'adjustment',
      });
      nextDemandSource = 'historical_consumption';

      const recent = nextHistory.slice(-14);
      if (recent.length >= 3) {
        const avg =
          recent.reduce((sum, e) => sum + e.quantityUsed, 0) / recent.length;
        nextAvgDailyDemand = Number(avg.toFixed(1));
      }
    } else if (adjustmentType === 'restock_manual') {
      nextCurrentStock += quantity;
      nextLastRestockedDate = new Date();
    } else if (adjustmentType === 'reserve') {
      if (item.reservedStock + quantity > item.currentStock) {
        throw new AppError(
          400,
          'INVALID_RESERVED_STOCK',
          `Cannot reserve ${quantity}: total reserved (${item.reservedStock + quantity}) would exceed current stock (${item.currentStock}).`
        );
      }
      nextReservedStock += quantity;
    } else if (adjustmentType === 'release_reserve') {
      if (quantity > item.reservedStock) {
        throw new AppError(
          400,
          'INVALID_RESERVED_STOCK',
          `Cannot release ${quantity}: only ${item.reservedStock} reserved.`
        );
      }
      nextReservedStock -= quantity;
    } else if (adjustmentType === 'audit_set') {
      if (quantity < item.reservedStock) {
        throw new AppError(
          400,
          'NEGATIVE_AVAILABLE_STOCK',
          `Audit stock (${quantity}) cannot be less than reserved stock (${item.reservedStock}).`
        );
      }
      nextCurrentStock = quantity;
    }

    await InventoryItemModel.updateByProductId(item.productId, {
      currentStock: nextCurrentStock,
      reservedStock: nextReservedStock,
      demandSource: nextDemandSource,
      averageDailyDemand: nextAvgDailyDemand,
      lastRestockedDate: nextLastRestockedDate,
      consumptionHistory: nextHistory,
    });

    const enriched = await getEnrichedInventoryByProductId(item.productId);
    const io = getIo(req);

    emitInventoryEvent(io, 'inventory:updated', {
      productId: item.productId,
      summary: enriched
        ? {
            riskStatus: enriched.prediction.riskStatus,
            availableStock: enriched.availableStock,
          }
        : undefined,
      source: 'api',
    });

    if (
      enriched &&
      ['At Risk', 'Critical', 'Stockout Predicted'].includes(enriched.prediction.riskStatus)
    ) {
      emitInventoryEvent(io, 'inventory:alert', {
        productId: item.productId,
        summary: {
          riskStatus: enriched.prediction.riskStatus,
          reason: enriched.prediction.riskReasons[0],
        },
        source: 'api',
      });
    }

    res.status(200).json({
      success: true,
      message: `Stock adjustment (${adjustmentType}) applied to ${item.productId}.`,
      data: enriched,
    });
  } catch (error) {
    next(error);
  }
}

export async function createReplenishmentOrder(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { productId, orderedQuantity, originCityKey, notes } =
      req.body as CreateReplenishmentOrderInput;

    const enriched = await getEnrichedInventoryByProductId(productId);
    if (!enriched) {
      throw new AppError(404, 'INVENTORY_NOT_FOUND', `Inventory product "${productId}" not found.`);
    }

    const qty =
      orderedQuantity ?? (enriched.recommendation.recommendedReorderQty || enriched.packSize * 4);
    const destHub =
      Object.values(INDIAN_CITY_HUBS).find(
        (h) => h.city.toLowerCase() === enriched.city.toLowerCase()
      ) || INDIAN_CITY_HUBS.bengaluru;

    const originHub =
      (originCityKey && INDIAN_CITY_HUBS[originCityKey.toLowerCase()]) ||
      Object.values(INDIAN_CITY_HUBS).find((h) => h.key !== destHub.key) ||
      INDIAN_CITY_HUBS.mumbai;

    const shipmentId = `DM-IN-${Math.floor(2100 + Math.random() * 7800)}`;
    const now = new Date();
    const eta = new Date(now.getTime() + enriched.supplierLeadTimeDays * 86400000);
    const distanceKm = calculateRoadDistanceKm(originHub, destHub);
    const estimatedCostInr = Math.round(qty * enriched.unitCostInr);

    const shipment = await ShipmentModel.create({
      shipmentId,
      productName: enriched.productName,
      productCategory: enriched.productCategory,
      quantity: qty,
      quantityUnit: enriched.quantityUnit,
      estimatedValueInr: estimatedCostInr,
      distanceKm,
      origin: originHub.label,
      destination: `${enriched.city}, ${enriched.state} (${enriched.pinCode})`,
      originCoordinates: { lat: originHub.lat, lng: originHub.lng },
      destinationCoordinates: { lat: destHub.lat, lng: destHub.lng },
      currentCoordinates: { lat: originHub.lat, lng: originHub.lng },
      originLocation: toGeoLocationDetail(originHub),
      destinationLocation: toGeoLocationDetail(destHub),
      currentLocation: toGeoLocationDetail(originHub),
      supplierName: enriched.supplierName,
      isDemoSupplier: enriched.isDemoSupplier,
      isDemo: false,
      datasetNamespace: 'user',
      isSimulatedGps: true,
      dispatchDate: now,
      estimatedDelivery: eta,
      actualDelivery: null,
      status: 'Dispatched',
      priority:
        enriched.prediction.riskStatus === 'Stockout Predicted' ||
        enriched.prediction.riskStatus === 'Critical'
          ? 'Critical'
          : 'High',
      delayRisk: 'Low',
      shipmentType: 'replenishment',
      targetInventoryProductId: enriched.productId,
      targetWarehouse: enriched.warehouse,
      inventoryReceived: false,
      trackingHistory: [
        {
          status: 'Processing',
          location: originHub.label,
          coordinates: { lat: originHub.lat, lng: originHub.lng },
          timestamp: now,
          notes: notes || `Replenishment order created for ${enriched.productId}.`,
        },
        {
          status: 'Dispatched',
          location: originHub.label,
          coordinates: { lat: originHub.lat, lng: originHub.lng },
          timestamp: now,
          notes: `Dispatched ${qty} ${enriched.quantityUnit} to ${enriched.warehouse}.`,
        },
      ],
    });

    const io = getIo(req);
    emitShipmentEvent(io, 'shipment:created', shipment);
    const syncedInventory = await syncInventoryForShipment(shipment, io, 'shipment_sync');

    res.status(201).json({
      success: true,
      message: `Replenishment shipment ${shipmentId} created for ${enriched.productId}.`,
      data: {
        shipment,
        inventory: syncedInventory,
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function confirmInventoryReceipt(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { shipmentId, receivedBy, receiverContact, receiverNotes, deliveryAddress } =
      req.body as ConfirmReceiptInput;
    const result = await confirmReplenishmentReceipt(shipmentId, receivedBy, getIo(req), {
      receiverContact,
      receiverNotes,
      deliveryAddress,
    });

    res.status(200).json({
      success: true,
      message: `Confirmed receipt of ${result.shipment.shipmentId} (+${result.shipment.quantity} ${result.inventory.quantityUnit}) into ${result.inventory.warehouse}.`,
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

export async function listReplenishments(
  _req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const records = await ReplenishmentRecordModel.findAll();

    res.status(200).json({
      success: true,
      data: records,
    });
  } catch (error) {
    next(error);
  }
}
