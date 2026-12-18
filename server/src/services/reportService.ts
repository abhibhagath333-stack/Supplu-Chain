import { ReportModel, type IReportRecord } from '../models/ReportRecord.js';
import { ReplenishmentRecordModel } from '../models/ReplenishmentRecord.js';
import { ShipmentModel, type IShipment } from '../models/Shipment.js';
import { getEnrichedInventoryList } from './inventorySyncService.js';

export interface ReportsSummary {
  totalReports: number;
  deliveryPodCount: number;
  awaitingReceiptCount: number;
  confirmedReceiptCount: number;
  warehouseAlertCount: number;
  routeOptimizationCount: number;
}

export interface ReceiverDetailsInput {
  receiverName?: string;
  receiverContact?: string;
  receiverNotes?: string;
  deliveryAddress?: string;
  receivedAt?: Date | string;
}

export async function upsertDeliveredShipmentReport(
  shipment: IShipment,
  receiver?: ReceiverDetailsInput
): Promise<IReportRecord | null> {
  if (shipment.status !== 'Delivered') return null;

  const latestDeliveredEntry = [...(shipment.trackingHistory || [])]
    .reverse()
    .find((h) => h.status === 'Delivered');

  const deliveredAtIso = new Date(
    receiver?.receivedAt ??
      shipment.actualDelivery ??
      latestDeliveredEntry?.timestamp ??
      shipment.updatedAt ??
      new Date()
  ).toISOString();

  const deliveryAddress =
    receiver?.deliveryAddress?.trim() ||
    latestDeliveredEntry?.location ||
    shipment.destination;

  const receiverName =
    receiver?.receiverName?.trim() ||
    (shipment.targetWarehouse
      ? `${shipment.targetWarehouse} — Receiving Desk`
      : 'Destination Receiving Desk');

  const receiverContact = receiver?.receiverContact?.trim() || '+91-80-4090-1200';
  const receiverNotes =
    receiver?.receiverNotes?.trim() ||
    latestDeliveredEntry?.notes ||
    'Delivered and signed at receiving bay.';

  return ReportModel.upsert({
    reportId: `RPT-DEL-${shipment.shipmentId}`,
    reportType: 'delivery_pod',
    title: `Delivery Report (e-POD) — ${shipment.shipmentId}`,
    summary: `Delivered to ${receiverName} at ${deliveryAddress} on ${new Date(deliveredAtIso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST.`,
    status: 'Recorded',
    shipmentId: shipment.shipmentId,
    productId: shipment.targetInventoryProductId ?? null,
    warehouse: shipment.targetWarehouse ?? null,
    supplierName: shipment.supplierName,
    quantity: shipment.quantity,
    quantityUnit: shipment.quantityUnit,
    estimatedValueInr: shipment.estimatedValueInr,
    payload: {
      shipmentLink: `/shipments/${shipment.shipmentId}`,
      productName: shipment.productName,
      productCategory: shipment.productCategory,
      deliveredAt: deliveredAtIso,
      estimatedDelivery: new Date(shipment.estimatedDelivery).toISOString(),
      originAddress: shipment.origin,
      deliveryAddress,
      destinationLocation: shipment.destinationLocation ?? null,
      destinationCoordinates: shipment.destinationCoordinates,
      receiverName,
      receivedBy: receiverName,
      receiverContact,
      receiverNotes,
      distanceKm: shipment.distanceKm,
    },
  });
}

export async function syncPendingReceiptReports(): Promise<void> {
  const [items, replenishments, shipments, existingReports] = await Promise.all([
    getEnrichedInventoryList(),
    ReplenishmentRecordModel.findAll(),
    ShipmentModel.findAll(),
    ReportModel.findAll(),
  ]);

  const repByShipment = new Map(replenishments.map((r) => [r.shipmentId, r]));
  const shipById = new Map(shipments.map((s) => [s.shipmentId, s]));
  const existingByReportId = new Map(existingReports.map((r) => [r.reportId, r]));

  // Ensure every Delivered shipment has a Delivery Report (time, address, receiver)
  for (const s of shipments) {
    if (s.status !== 'Delivered') continue;
    const delReportId = `RPT-DEL-${s.shipmentId}`;
    if (!existingByReportId.has(delReportId)) {
      const rep = repByShipment.get(s.shipmentId);
      await upsertDeliveredShipmentReport(s, {
        receiverName: rep?.receivedBy || undefined,
        receivedAt: rep?.receivedAt || s.actualDelivery || undefined,
      });
    }
  }

  for (const item of items) {
    for (const s of item.linkedShipments) {
      if (s.status !== 'Delivered') continue;
      const fullShipment = shipById.get(s.shipmentId);
      const reportId = `RPT-RCPT-${s.shipmentId}`;
      const delReport = existingByReportId.get(`RPT-DEL-${s.shipmentId}`);
      const existingRcpt = existingByReportId.get(reportId);

      const deliveredAtIso = s.actualDelivery
        ? new Date(s.actualDelivery).toISOString()
        : new Date(s.estimatedDelivery).toISOString();
      const deliveryAddress =
        (typeof delReport?.payload?.deliveryAddress === 'string' &&
          delReport.payload.deliveryAddress) ||
        fullShipment?.destination ||
        `${item.warehouse}, ${item.city}, ${item.state} (${item.pinCode})`;

      if (!s.inventoryReceived) {
        await ReportModel.upsert({
          reportId,
          reportType: 'awaiting_receipt',
          title: `Delivered Replenishment Awaiting Warehouse Receipt Confirmation — ${s.shipmentId}`,
          summary: `${item.productName} (+${s.quantity} ${item.quantityUnit}) delivered to ${deliveryAddress}. Confirm physical receipt to add stock.`,
          status: 'Pending Confirmation',
          shipmentId: s.shipmentId,
          productId: item.productId,
          warehouse: item.warehouse,
          supplierName: item.supplierName,
          quantity: s.quantity,
          quantityUnit: item.quantityUnit,
          estimatedValueInr: Math.round(s.quantity * item.unitCostInr),
          payload: {
            shipmentLink: `/shipments/${s.shipmentId}`,
            sku: item.sku,
            productName: item.productName,
            originAddress: s.origin,
            deliveryAddress,
            destinationCoordinates: fullShipment?.destinationCoordinates ?? null,
            deliveredAt: deliveredAtIso,
            estimatedDelivery: s.estimatedDelivery,
            receiverName: `${item.warehouse} — Receiving Desk`,
          },
        });
      } else {
        const rep = repByShipment.get(s.shipmentId);
        const receiverName =
          (typeof existingRcpt?.payload?.receiverName === 'string' &&
            existingRcpt.payload.receiverName) ||
          rep?.receivedBy ||
          'Warehouse Receiving Desk';
        const receiverContact =
          (typeof existingRcpt?.payload?.receiverContact === 'string' &&
            existingRcpt.payload.receiverContact) ||
          '+91-80-4090-1200';
        const receiverNotes =
          (typeof existingRcpt?.payload?.receiverNotes === 'string' &&
            existingRcpt.payload.receiverNotes) ||
          'Physical inventory verified and accepted into warehouse stock.';
        const receivedAtIso = rep?.receivedAt
          ? new Date(rep.receivedAt).toISOString()
          : deliveredAtIso;

        await ReportModel.upsert({
          reportId,
          reportType: 'confirmed_receipt',
          title: `Warehouse Receipt Confirmed — ${s.shipmentId}`,
          summary: `+${s.quantity} ${item.quantityUnit} of ${item.productName} verified by ${receiverName} at ${deliveryAddress}.`,
          status: 'Confirmed',
          shipmentId: s.shipmentId,
          productId: item.productId,
          warehouse: item.warehouse,
          supplierName: item.supplierName,
          quantity: s.quantity,
          quantityUnit: item.quantityUnit,
          estimatedValueInr: Math.round(s.quantity * item.unitCostInr),
          payload: {
            shipmentLink: `/shipments/${s.shipmentId}`,
            sku: item.sku,
            productName: item.productName,
            originAddress: s.origin,
            deliveryAddress,
            destinationCoordinates: fullShipment?.destinationCoordinates ?? null,
            deliveredAt: deliveredAtIso,
            receivedBy: receiverName,
            receiverName,
            receiverContact,
            receiverNotes,
            receivedAt: receivedAtIso,
          },
        });
      }
    }
  }
}

export async function listAllReports(filter?: {
  reportType?: string;
  status?: string;
}): Promise<{ reports: IReportRecord[]; summary: ReportsSummary }> {
  await syncPendingReceiptReports();
  const [allReports, filtered] = await Promise.all([
    ReportModel.findAll(),
    ReportModel.findAll(filter),
  ]);

  const summary: ReportsSummary = {
    totalReports: allReports.length,
    deliveryPodCount: allReports.filter((r) => r.reportType === 'delivery_pod').length,
    awaitingReceiptCount: allReports.filter((r) => r.reportType === 'awaiting_receipt').length,
    confirmedReceiptCount: allReports.filter((r) => r.reportType === 'confirmed_receipt').length,
    warehouseAlertCount: allReports.filter((r) => r.reportType === 'warehouse_alert').length,
    routeOptimizationCount: allReports.filter((r) => r.reportType === 'route_optimization').length,
  };

  return { reports: filtered, summary };
}
