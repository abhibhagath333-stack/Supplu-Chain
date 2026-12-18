import type { Server as SocketIOServer } from 'socket.io';
import { InventoryItemModel } from '../models/InventoryItem.js';
import {
  ReplenishmentRecordModel,
  type ReplenishmentStatus,
} from '../models/ReplenishmentRecord.js';
import { ShipmentModel, type IShipment } from '../models/Shipment.js';
import { ReportModel } from '../models/ReportRecord.js';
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

  if (shipment.status === 'Delivered') {
    await ReportModel.upsert({
      reportId: `RPT-RCPT-${shipment.shipmentId}`,
      reportType: shipment.inventoryReceived ? 'confirmed_receipt' : 'awaiting_receipt',
      title: shipment.inventoryReceived
        ? `Warehouse Receipt Confirmed — ${shipment.shipmentId}`
        : `Delivered Replenishment Awaiting Warehouse Receipt Confirmation — ${shipment.shipmentId}`,
      summary: shipment.inventoryReceived
        ? `+${shipment.quantity} ${item.quantityUnit} of ${item.productName} verified and added to ${item.warehouse}.`
        : `${item.productName} (+${shipment.quantity} ${item.quantityUnit}) delivered to ${item.warehouse}. Confirm physical receipt to add stock.`,
      status: shipment.inventoryReceived ? 'Confirmed' : 'Pending Confirmation',
      shipmentId: shipment.shipmentId,
      productId: item.productId,
      warehouse: shipment.targetWarehouse || item.warehouse,
      supplierName: shipment.supplierName,
      quantity: shipment.quantity,
      quantityUnit: shipment.quantityUnit || item.quantityUnit,
      estimatedValueInr:
        shipment.estimatedValueInr ?? Math.round(shipment.quantity * item.unitCostInr),
      payload: {
        shipmentLink: `/shipments/${shipment.shipmentId}`,
        sku: item.sku,
        productName: item.productName,
      },
    });
  }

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
  io?: SocketIOServer,
  receiverMeta?: {
    receiverContact?: string;
    receiverNotes?: string;
    deliveryAddress?: string;
  }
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

  const receiverName = receivedBy.trim() || 'Warehouse Receiving Desk';
  const deliveryAddress =
    receiverMeta?.deliveryAddress?.trim() ||
    claimedShipment.destination ||
    `${updatedInventory.warehouse}, ${updatedInventory.city}, ${updatedInventory.state} (${updatedInventory.pinCode})`;
  const receiverContact = receiverMeta?.receiverContact?.trim() || '+91-80-4090-1200';
  const receiverNotes =
    receiverMeta?.receiverNotes?.trim() ||
    'Physical inventory verified and added to warehouse stock.';
  const nowIso = new Date().toISOString();

  await ReportModel.upsert({
    reportId: `RPT-RCPT-${shipmentId}`,
    reportType: 'confirmed_receipt',
    title: `Warehouse Receipt Confirmed — ${shipmentId}`,
    summary: `+${claimedShipment.quantity} ${updatedInventory.quantityUnit} of ${updatedInventory.productName} verified by ${receiverName} at ${deliveryAddress}.`,
    status: 'Confirmed',
    shipmentId,
    productId: updatedInventory.productId,
    warehouse: updatedInventory.warehouse,
    supplierName: claimedShipment.supplierName,
    quantity: claimedShipment.quantity,
    quantityUnit: updatedInventory.quantityUnit,
    estimatedValueInr:
      claimedShipment.estimatedValueInr ??
      Math.round(claimedShipment.quantity * updatedInventory.unitCostInr),
    payload: {
      shipmentLink: `/shipments/${shipmentId}`,
      sku: updatedInventory.sku,
      productName: updatedInventory.productName,
      originAddress: claimedShipment.origin,
      deliveryAddress,
      destinationCoordinates: claimedShipment.destinationCoordinates,
      deliveredAt: claimedShipment.actualDelivery
        ? new Date(claimedShipment.actualDelivery).toISOString()
        : nowIso,
      receivedBy: receiverName,
      receiverName,
      receiverContact,
      receiverNotes,
      receivedAt: nowIso,
    },
  });

  await ReportModel.upsert({
    reportId: `RPT-DEL-${shipmentId}`,
    reportType: 'delivery_pod',
    title: `Delivery Report (e-POD) — ${shipmentId}`,
    summary: `Delivered to ${receiverName} at ${deliveryAddress} (${new Date(nowIso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST).`,
    status: 'Confirmed',
    shipmentId,
    productId: updatedInventory.productId,
    warehouse: updatedInventory.warehouse,
    supplierName: claimedShipment.supplierName,
    quantity: claimedShipment.quantity,
    quantityUnit: updatedInventory.quantityUnit,
    estimatedValueInr:
      claimedShipment.estimatedValueInr ??
      Math.round(claimedShipment.quantity * updatedInventory.unitCostInr),
    payload: {
      shipmentLink: `/shipments/${shipmentId}`,
      productName: updatedInventory.productName,
      productCategory: claimedShipment.productCategory,
      deliveredAt: claimedShipment.actualDelivery
        ? new Date(claimedShipment.actualDelivery).toISOString()
        : nowIso,
      estimatedDelivery: new Date(claimedShipment.estimatedDelivery).toISOString(),
      originAddress: claimedShipment.origin,
      deliveryAddress,
      destinationCoordinates: claimedShipment.destinationCoordinates,
      receiverName,
      receivedBy: receiverName,
      receiverContact,
      receiverNotes,
      receivedAt: nowIso,
    },
  });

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
