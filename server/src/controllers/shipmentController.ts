import type { NextFunction, Request, Response } from 'express';
import type { Server as SocketIOServer } from 'socket.io';
import {
  ShipmentModel,
  type IShipment,
  type ShipmentStatus,
} from '../models/Shipment.js';
import { InventoryItemModel } from '../models/InventoryItem.js';
import { AppError } from '../middleware/validate.js';
import { assertValidStatusTransition } from '../services/shipmentLifecycle.js';
import { calculateRoadDistanceKm } from '../seed/indiaCities.js';
import {
  buildSupplierReliabilityMap,
  calculateShipmentRiskScore,
} from '../services/riskScoringService.js';
import { syncInventoryForShipment } from '../services/inventorySyncService.js';
import { upsertDeliveredShipmentReport } from '../services/reportService.js';
import {
  emitInventoryEvent,
  emitShipmentEvent,
  emitStatusLifecycleEvents,
} from '../sockets/trackingSocket.js';
import type {
  CreateShipmentInput,
  ListShipmentsQuery,
  UpdateLocationInput,
  UpdateShipmentInput,
  UpdateStatusInput,
} from '../validators/shipmentValidators.js';

function getParamId(req: Request): string {
  const raw = req.params.id;
  return Array.isArray(raw) ? raw[0] : raw;
}

function buildIdentifierFilter(rawId: string): { _id?: string; shipmentId?: string } {
  const trimmed = rawId.trim();
  if (/^[0-9a-fA-F]{24}$/.test(trimmed)) {
    return { _id: trimmed };
  }
  if (/^[A-Za-z]{2,8}-[A-Za-z0-9-]+$/.test(trimmed)) {
    return { shipmentId: trimmed.toUpperCase() };
  }
  throw new AppError(
    400,
    'INVALID_ID',
    `Invalid shipment identifier "${rawId}". Provide a valid shipment record ID or tracking ID (e.g., DM-IN-1001).`
  );
}

function generateShipmentId(): string {
  const randomDigits = Math.floor(1100 + Math.random() * 8899);
  return `DM-IN-${randomDigits}`;
}

function getIo(req: Request): SocketIOServer | undefined {
  return req.app.get('io') as SocketIOServer | undefined;
}

export async function listShipments(
  _req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const query = res.locals.validatedQuery as ListShipmentsQuery;
    const skip = (query.page - 1) * query.limit;

    const filterOpts = {
      status: query.status,
      priority: query.priority,
      delayRisk: query.delayRisk,
      search: query.search,
    };

    const [shipments, total, allForSupplierStats] = await Promise.all([
      ShipmentModel.findAll({
        ...filterOpts,
        sortBy: query.sortBy,
        sortOrder: query.sortOrder,
        skip,
        limit: query.limit,
      }),
      ShipmentModel.count(filterOpts),
      ShipmentModel.findAll(),
    ]);

    const supplierMap = buildSupplierReliabilityMap(allForSupplierStats);
    const enriched = shipments.map((s) => ({
      ...s,
      riskAssessment: calculateShipmentRiskScore(s, supplierMap),
    }));

    const totalPages = Math.max(1, Math.ceil(total / query.limit));

    res.status(200).json({
      success: true,
      data: enriched,
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages,
        hasNextPage: query.page < totalPages,
        hasPrevPage: query.page > 1,
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function getShipmentById(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const idParam = getParamId(req);
    const filter = buildIdentifierFilter(idParam);
    const shipment = await ShipmentModel.findByIdentifier(filter);

    if (!shipment) {
      throw new AppError(
        404,
        'SHIPMENT_NOT_FOUND',
        `No shipment found for identifier "${idParam}".`
      );
    }

    const supplierShipments = await ShipmentModel.findBySupplier(shipment.supplierName);
    const supplierMap = buildSupplierReliabilityMap(supplierShipments);

    res.status(200).json({
      success: true,
      data: {
        ...shipment,
        riskAssessment: calculateShipmentRiskScore(shipment, supplierMap),
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function createShipment(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const input = req.body as CreateShipmentInput;
    const shipmentId = input.shipmentId || generateShipmentId();
    const currentCoordinates = input.currentCoordinates || input.originCoordinates;

    const trackingHistory =
      input.trackingHistory && input.trackingHistory.length > 0
        ? input.trackingHistory.map((item) => ({
            ...item,
            timestamp: item.timestamp || new Date(),
          }))
        : [
            {
              status: 'Processing' as ShipmentStatus,
              location: input.origin,
              coordinates: input.originCoordinates,
              timestamp: new Date(),
              notes: `Shipment ${shipmentId} registered in CHAIN SIGHT.`,
            },
            ...(input.status !== 'Processing'
              ? [
                  {
                    status: input.status,
                    location: input.origin,
                    coordinates: currentCoordinates,
                    timestamp: new Date(),
                    notes: `Initial dispatch status set to ${input.status}.`,
                  },
                ]
              : []),
          ];

    const distanceKm =
      input.distanceKm ??
      calculateRoadDistanceKm(input.originCoordinates, input.destinationCoordinates);

    const created: IShipment = await ShipmentModel.create({
      ...input,
      shipmentId,
      quantityUnit: input.quantityUnit || 'Reams',
      estimatedValueInr: input.estimatedValueInr ?? 75000,
      distanceKm,
      currentCoordinates,
      isDemoSupplier: input.isDemoSupplier ?? false,
      isDemo: input.isDemo ?? false,
      datasetNamespace: input.datasetNamespace || 'user',
      isSimulatedGps: input.isSimulatedGps ?? false,
      actualDelivery:
        input.actualDelivery ?? (input.status === 'Delivered' ? new Date() : null),
      trackingHistory,
    });

    const io = getIo(req);
    emitShipmentEvent(io, 'shipment:created', created);
    if (created.status === 'Delayed') {
      emitShipmentEvent(io, 'shipment:delayed', created);
    } else if (created.status === 'Missing') {
      emitShipmentEvent(io, 'shipment:missing', created);
    }

    if (created.targetInventoryProductId) {
      await syncInventoryForShipment(created, io, 'shipment_sync');
    }

    if (created.status === 'Delivered') {
      await upsertDeliveredShipmentReport(created);
    }

    res.status(201).json({
      success: true,
      message: `Shipment ${created.shipmentId} created.`,
      data: created,
    });
  } catch (error) {
    next(error);
  }
}

export async function updateShipment(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const idParam = getParamId(req);
    const filter = buildIdentifierFilter(idParam);
    const updates = req.body as UpdateShipmentInput;

    const existing = await ShipmentModel.findByIdentifier(filter);
    if (!existing) {
      throw new AppError(
        404,
        'SHIPMENT_NOT_FOUND',
        `Cannot update: no shipment found for identifier "${idParam}".`
      );
    }

    const previousStatus: ShipmentStatus = existing.status;
    const statusChanged = Boolean(updates.status && updates.status !== previousStatus);
    const locationChanged = Boolean(
      updates.currentCoordinates &&
        (updates.currentCoordinates.lat !== existing.currentCoordinates.lat ||
          updates.currentCoordinates.lng !== existing.currentCoordinates.lng)
    );

    if (updates.status && updates.status !== previousStatus) {
      assertValidStatusTransition(previousStatus, updates.status);
    }

    const nextHistory = [...existing.trackingHistory];
    let nextActualDelivery = updates.actualDelivery ?? existing.actualDelivery;
    let nextCurrentCoords = updates.currentCoordinates ?? existing.currentCoordinates;

    if (statusChanged && updates.status) {
      if (updates.status === 'Delivered' && updates.actualDelivery === undefined) {
        nextActualDelivery = new Date();
        nextCurrentCoords = updates.destinationCoordinates ?? existing.destinationCoordinates;
      }
      nextHistory.push({
        status: updates.status,
        location:
          updates.status === 'Delivered'
            ? updates.destination ?? existing.destination
            : updates.origin ?? existing.origin,
        coordinates: nextCurrentCoords,
        timestamp: new Date(),
        notes: `Status changed from ${previousStatus} to ${updates.status}.`,
      });
    } else if (locationChanged) {
      nextHistory.push({
        status: existing.status,
        location: `Coordinates (${nextCurrentCoords.lat.toFixed(4)}, ${nextCurrentCoords.lng.toFixed(4)})`,
        coordinates: nextCurrentCoords,
        timestamp: new Date(),
        notes: 'Location updated via shipment edit.',
      });
    }

    const savedObj = await ShipmentModel.updateById(existing._id, {
      ...updates,
      actualDelivery: nextActualDelivery,
      currentCoordinates: nextCurrentCoords,
      trackingHistory: nextHistory,
    });

    if (!savedObj) {
      throw new AppError(404, 'SHIPMENT_NOT_FOUND', `Shipment "${idParam}" not found.`);
    }

    const io = getIo(req);

    if (locationChanged) {
      emitShipmentEvent(io, 'shipment:locationUpdated', savedObj);
    }

    if (statusChanged) {
      emitStatusLifecycleEvents(io, savedObj, previousStatus, savedObj.status);
    } else {
      emitShipmentEvent(io, 'shipment:updated', savedObj);
    }

    if (savedObj.targetInventoryProductId) {
      await syncInventoryForShipment(savedObj, io, 'shipment_sync');
    }

    if (savedObj.status === 'Delivered') {
      await upsertDeliveredShipmentReport(savedObj);
    }

    res.status(200).json({
      success: true,
      message: `Shipment ${savedObj.shipmentId} updated.`,
      data: savedObj,
    });
  } catch (error) {
    next(error);
  }
}

export async function updateShipmentStatus(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const idParam = getParamId(req);
    const filter = buildIdentifierFilter(idParam);
    const {
      status,
      location,
      currentCoordinates,
      notes,
      delayRisk,
      receiverName,
      receiverContact,
      receiverNotes,
    } = req.body as UpdateStatusInput;

    const existing = await ShipmentModel.findByIdentifier(filter);
    if (!existing) {
      throw new AppError(
        404,
        'SHIPMENT_NOT_FOUND',
        `Cannot update status: no shipment found for identifier "${idParam}".`
      );
    }

    const previousStatus: ShipmentStatus = existing.status;
    assertValidStatusTransition(previousStatus, status);

    const locationChanged = Boolean(
      currentCoordinates &&
        (currentCoordinates.lat !== existing.currentCoordinates.lat ||
          currentCoordinates.lng !== existing.currentCoordinates.lng)
    );

    const nextCoords = currentCoordinates
      ? currentCoordinates
      : status === 'Delivered'
        ? existing.destinationCoordinates
        : existing.currentCoordinates;

    let nextDelayRisk = existing.delayRisk;
    if (delayRisk) {
      nextDelayRisk = delayRisk;
    } else if (status === 'Missing' || status === 'Delayed') {
      nextDelayRisk = 'High';
    } else if (status === 'Delivered') {
      nextDelayRisk = 'Low';
    }

    const nextActualDelivery = status === 'Delivered' ? new Date() : existing.actualDelivery;
    const nextHistory = [
      ...existing.trackingHistory,
      {
        status,
        location: location || (status === 'Delivered' ? existing.destination : existing.origin),
        coordinates: nextCoords,
        timestamp: new Date(),
        notes: notes || `Status transitioned from ${previousStatus} to ${status}.`,
      },
    ];

    const savedObj = await ShipmentModel.updateById(existing._id, {
      status,
      currentCoordinates: nextCoords,
      delayRisk: nextDelayRisk,
      actualDelivery: nextActualDelivery,
      trackingHistory: nextHistory,
    });

    if (!savedObj) {
      throw new AppError(404, 'SHIPMENT_NOT_FOUND', `Shipment "${idParam}" not found.`);
    }

    const io = getIo(req);
    if (locationChanged) {
      emitShipmentEvent(io, 'shipment:locationUpdated', savedObj);
    }
    emitStatusLifecycleEvents(io, savedObj, previousStatus, status);

    if (savedObj.targetInventoryProductId) {
      await syncInventoryForShipment(savedObj, io, 'shipment_sync');
    }

    let deliveryReport = null;
    if (savedObj.status === 'Delivered') {
      deliveryReport = await upsertDeliveredShipmentReport(savedObj, {
        receiverName,
        receiverContact,
        receiverNotes: receiverNotes || notes,
        deliveryAddress: location || savedObj.destination,
        receivedAt: savedObj.actualDelivery ?? new Date(),
      });
    }

    res.status(200).json({
      success: true,
      message: `Shipment ${savedObj.shipmentId} status updated to ${status}.`,
      data: savedObj,
      deliveryReport,
    });
  } catch (error) {
    next(error);
  }
}

export async function updateShipmentLocation(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const idParam = getParamId(req);
    const filter = buildIdentifierFilter(idParam);
    const { location, currentCoordinates, notes } = req.body as UpdateLocationInput;

    const existing = await ShipmentModel.findByIdentifier(filter);
    if (!existing) {
      throw new AppError(
        404,
        'SHIPMENT_NOT_FOUND',
        `Cannot update location: no shipment found for identifier "${idParam}".`
      );
    }

    if (existing.status === 'Delivered') {
      throw new AppError(
        400,
        'INVALID_STATUS_TRANSITION',
        `Cannot update transit location for already Delivered shipment ${existing.shipmentId}.`
      );
    }

    const nextHistory = [
      ...existing.trackingHistory,
      {
        status: existing.status,
        location,
        coordinates: currentCoordinates,
        timestamp: new Date(),
        notes: notes || `Location updated at ${location}.`,
      },
    ];

    const savedObj = await ShipmentModel.updateById(existing._id, {
      currentCoordinates,
      trackingHistory: nextHistory,
    });

    if (!savedObj) {
      throw new AppError(404, 'SHIPMENT_NOT_FOUND', `Shipment "${idParam}" not found.`);
    }

    const io = getIo(req);
    emitShipmentEvent(io, 'shipment:locationUpdated', savedObj);
    emitShipmentEvent(io, 'shipment:updated', savedObj);

    res.status(200).json({
      success: true,
      message: `Shipment ${savedObj.shipmentId} location updated.`,
      data: savedObj,
    });
  } catch (error) {
    next(error);
  }
}

export async function deleteShipment(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const idParam = getParamId(req);
    const filter = buildIdentifierFilter(idParam);
    const deleted = await ShipmentModel.deleteByIdentifier(filter);

    if (!deleted) {
      throw new AppError(
        404,
        'SHIPMENT_NOT_FOUND',
        `Cannot delete: no shipment found for identifier "${idParam}".`
      );
    }

    const io = getIo(req);
    emitShipmentEvent(io, 'shipment:deleted', {
      id: deleted._id,
      shipmentId: deleted.shipmentId,
    });

    if (deleted.targetInventoryProductId) {
      const activeList = await ShipmentModel.findActiveForInventory(
        deleted.targetInventoryProductId
      );
      const nextActive = activeList[0] ?? null;

      await InventoryItemModel.updateByProductId(deleted.targetInventoryProductId, {
        expectedNextReplenishmentDate: nextActive ? nextActive.estimatedDelivery : null,
      });

      emitInventoryEvent(io, 'inventory:updated', {
        productId: deleted.targetInventoryProductId,
        shipmentId: deleted.shipmentId,
        source: 'shipment_sync',
      });
    }

    res.status(200).json({
      success: true,
      message: `Shipment ${deleted.shipmentId} deleted.`,
      data: {
        id: deleted._id,
        shipmentId: deleted.shipmentId,
      },
    });
  } catch (error) {
    next(error);
  }
}
