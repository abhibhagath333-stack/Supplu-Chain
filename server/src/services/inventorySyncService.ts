import type { Server as SocketIOServer } from 'socket.io';
import { InventoryItemModel } from '../models/InventoryItem.js';
import {
  ReplenishmentRecordModel,
  type ReplenishmentStatus,
} from '../models/ReplenishmentRecord.js';
import { ShipmentModel, type IShipment } from '../models/Shipment.js';
import { AppError } from '../middleware/validate.js';
import { emitInventoryEvent } from '../sockets/trackingSocket.js';
import { evaluateInventoryItem, type EnrichedInventoryItem } from './inventoryEngine.js';

function mapShipmentStatusToReplenishmentStatus(
  status: IShipment['status'],
  inventoryReceived: boolean
): ReplenishmentStatus {
  if (status === 'Delivered') {
    return inventoryReceived ? 'Received' : 'Delivered Pending Confirmation';
  }
  if (status === 'Delayed') return 'Delayed';
  if (status === 'Missing') return 'Missing';
  if (status === 'Processing') return 'Requested';
  return 'In Transit';
}

export async function getEnrichedInventoryList(options?: {
  reviewPeriodDaysOverride?: number;
}): Promise<EnrichedInventoryItem[]> {
  const [items, linkedShipments] = await Promise.all([
    InventoryItemModel.findAll(),
    ShipmentModel.findAllReplenishmentLinked(),
  ]);

  const byProductId = new Map<string, IShipment[]>();
  for (const s of linkedShipments) {
    if (!s.targetInventoryProductId) continue;
    const key = s.targetInventoryProductId.toUpperCase();
    const arr = byProductId.get(key) || [];
    arr.push(s);
    byProductId.set(key, arr);
  }

  return items.map((item) =>
    evaluateInventoryItem(item, byProductId.get(item.productId.toUpperCase()) || [], options)
  );
}

export async function getEnrichedInventoryByProductId(
  productIdOrSku: string,
  options?: { reviewPeriodDaysOverride?: number }
): Promise<EnrichedInventoryItem | null> {
  const item = await InventoryItemModel.findByProductIdOrSku(productIdOrSku);
  if (!item) return null;

  const linkedShipments = await ShipmentModel.findAllReplenishmentLinked(item.productId);
  return evaluateInventoryItem(item, linkedShipments, options);
}

export async function syncInventoryForShipment(
  shipment: Pick<
    IShipment,
    | 'shipmentId'
    | 'shipmentType'
    | 'targetInventoryProductId'
    | 'targetWarehouse'
    | 'status'
    | 'quantity'
    | 'quantityUnit'
    | 'supplierName'
    | 'estimatedValueInr'
    | 'estimatedDelivery'
    | 'inventoryReceived'
    | 'isDemo'
    | 'datasetNamespace'
  >,
  io?: SocketIOServer,
  source: 'api' | 'shipment_sync' | 'simulator' = 'shipment_sync'
): Promise<EnrichedInventoryItem | null> {
  if (!shipment.targetInventoryProductId) {
    return null;
  }

  const productId = shipment.targetInventoryProductId.toUpperCase();
  const item = await InventoryItemModel.findByProductIdOrSku(productId);
  if (!item) {
    return null;
  }

  const repStatus = mapShipmentStatusToReplenishmentStatus(
    shipment.status,
    Boolean(shipment.inventoryReceived)
  );

  await ReplenishmentRecordModel.upsertByShipmentId({
    replenishmentId: `REP-${shipment.shipmentId}`,
    inventoryProductId: item.productId,
    sku: item.sku,
    warehouse: shipment.targetWarehouse || item.warehouse,
    shipmentId: shipment.shipmentId,
    supplierName: shipment.supplierName,
    orderedQuantity: shipment.quantity,
    quantityUnit: shipment.quantityUnit || item.quantityUnit,
    estimatedCostInr:
      shipment.estimatedValueInr ?? Math.round(shipment.quantity * item.unitCostInr),
    status: repStatus,
    expectedArrivalDate: shipment.estimatedDelivery,
    confirmedOnce: Boolean(shipment.inventoryReceived),
    isDemo: Boolean(shipment.isDemo),
    datasetNamespace: shipment.datasetNamespace || 'user',
  });

  const activeShipments = await ShipmentModel.findActiveForInventory(item.productId);
  await InventoryItemModel.updateByProductId(item.productId, {
    expectedNextReplenishmentDate:
      activeShipments.length > 0 ? activeShipments[0].estimatedDelivery : null,
  });

  const enriched = await getEnrichedInventoryByProductId(item.productId);
  if (enriched) {
    emitInventoryEvent(io, 'inventory:updated', {
      productId: enriched.productId,
      shipmentId: shipment.shipmentId,
      summary: {
        riskStatus: enriched.prediction.riskStatus,
        availableStock: enriched.availableStock,
        incomingStock: enriched.incomingStock,
      },
      source,
    });

    if (
      shipment.status === 'Missing' ||
      shipment.status === 'Delayed' ||
      enriched.prediction.riskStatus === 'Critical' ||
      enriched.prediction.riskStatus === 'Stockout Predicted'
    ) {
      emitInventoryEvent(io, 'inventory:alert', {
        productId: enriched.productId,
        shipmentId: shipment.shipmentId,
        summary: {
          riskStatus: enriched.prediction.riskStatus,
          reason:
            enriched.prediction.riskReasons[0] ||
            `Shipment ${shipment.shipmentId} is ${shipment.status}`,
        },
        source,
      });
    }
  }

  return enriched;
}

export async function confirmReplenishmentReceipt(
  shipmentIdInput: string,
  receivedBy: string,
  io?: SocketIOServer
): Promise<{
  shipment: IShipment;
  inventory: EnrichedInventoryItem;
}> {
  const shipmentId = shipmentIdInput.trim().toUpperCase();
  const existingShipment = await ShipmentModel.findByIdentifier({ shipmentId });

  if (!existingShipment) {
    throw new AppError(404, 'SHIPMENT_NOT_FOUND', `Shipment "${shipmentId}" not found.`);
  }

  if (!existingShipment.targetInventoryProductId) {
    throw new AppError(
      400,
      'NOT_REPLENISHMENT_SHIPMENT',
      `Shipment ${shipmentId} is not linked to an inventory item.`
    );
  }

  if (existingShipment.status !== 'Delivered') {
    throw new AppError(
      400,
      'SHIPMENT_NOT_DELIVERED',
      `Cannot confirm inventory receipt: shipment ${shipmentId} status is "${existingShipment.status}" (must be "Delivered").`
    );
  }

  const claimedShipment = await ShipmentModel.claimForInventoryReceipt(shipmentId);
  if (!claimedShipment) {
    throw new AppError(
      409,
      'DUPLICATE_RECEIPT',
      `Replenishment shipment ${shipmentId} has already been confirmed and added to physical stock.`
    );
  }

  const updatedInventory = await InventoryItemModel.incrementStock(
    claimedShipment.targetInventoryProductId!,
    claimedShipment.quantity
  );

  if (!updatedInventory) {
    await ShipmentModel.releaseInventoryReceiptClaim(shipmentId);
    throw new AppError(
      404,
      'INVENTORY_NOT_FOUND',
      `Target inventory product "${claimedShipment.targetInventoryProductId}" not found.`
    );
  }

  await ReplenishmentRecordModel.markReceived(shipmentId, receivedBy);

  const activeShipments = await ShipmentModel.findActiveForInventory(updatedInventory.productId);
  await InventoryItemModel.updateByProductId(updatedInventory.productId, {
    expectedNextReplenishmentDate:
      activeShipments.length > 0 ? activeShipments[0].estimatedDelivery : null,
  });

  const enriched = await getEnrichedInventoryByProductId(updatedInventory.productId);
  if (!enriched) {
    throw new AppError(500, 'INVENTORY_SYNC_ERROR', 'Failed to reload updated inventory item.');
  }

  emitInventoryEvent(io, 'inventory:received', {
    productId: enriched.productId,
    shipmentId,
    summary: {
      riskStatus: enriched.prediction.riskStatus,
      availableStock: enriched.availableStock,
      incomingStock: enriched.incomingStock,
    },
    source: 'api',
  });

  return {
    shipment: claimedShipment,
    inventory: enriched,
  };
}
