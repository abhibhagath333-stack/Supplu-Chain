import type { ReportRecord, Shipment } from '@/types/shipment';
import { formatDateTime, formatInr, formatNumber } from '@/lib/utils';
import { buildStructuredPdfBytes, type PdfSection } from '@/lib/pdfGenerator';

export function extractReportDeliveryMeta(report: ReportRecord): {
  deliveredAt: string;
  deliveryAddress: string;
  originAddress: string;
  receiverName: string;
  receiverContact: string;
  receiverNotes: string;
} {
  const p = report.payload || {};
  const deliveredAt =
    (typeof p.deliveredAt === 'string' && p.deliveredAt) ||
    (typeof p.receivedAt === 'string' && p.receivedAt) ||
    report.updatedAt;
  const deliveryAddress =
    (typeof p.deliveryAddress === 'string' && p.deliveryAddress) ||
    report.warehouse ||
    'Destination Receiving Hub';
  const originAddress =
    (typeof p.originAddress === 'string' && p.originAddress) || 'Origin Dispatch Hub';
  const receiverName =
    (typeof p.receiverName === 'string' && p.receiverName) ||
    (typeof p.receivedBy === 'string' && p.receivedBy) ||
    'Warehouse Receiving Desk';
  const receiverContact =
    (typeof p.receiverContact === 'string' && p.receiverContact) || '+91-80-4090-1200';
  const receiverNotes =
    (typeof p.receiverNotes === 'string' && p.receiverNotes) || report.summary;

  return {
    deliveredAt,
    deliveryAddress,
    originAddress,
    receiverName,
    receiverContact,
    receiverNotes,
  };
}

export function buildSingleReportFromReceipt(params: {
  shipmentId: string;
  productId: string;
  productName: string;
  sku?: string;
  warehouse: string;
  supplierName: string;
  quantity: number;
  quantityUnit?: string;
  estimatedValueInr?: number;
  originAddress?: string;
  deliveryAddress?: string;
  deliveredAt?: string;
  receivedBy?: string;
  receiverContact?: string;
  receiverNotes?: string;
}): ReportRecord {
  const nowIso = new Date().toISOString();
  const receiverName = params.receivedBy || 'Warehouse Receiving Lead';
  const deliveryAddress = params.deliveryAddress || params.warehouse;
  const deliveredAt = params.deliveredAt || nowIso;

  return {
    _id: `local-${params.shipmentId}`,
    reportId: `RPT-RCPT-${params.shipmentId}`,
    reportType: 'confirmed_receipt',
    title: `Warehouse Receipt Confirmed — ${params.shipmentId}`,
    summary: `+${formatNumber(params.quantity)} ${params.quantityUnit || 'Units'} of ${params.productName} verified by ${receiverName} at ${deliveryAddress}.`,
    status: 'Confirmed',
    shipmentId: params.shipmentId,
    productId: params.productId,
    warehouse: params.warehouse,
    supplierName: params.supplierName,
    quantity: params.quantity,
    quantityUnit: params.quantityUnit || 'Units',
    estimatedValueInr: params.estimatedValueInr ?? null,
    payload: {
      shipmentLink: `/shipments/${params.shipmentId}`,
      sku: params.sku || '',
      productName: params.productName,
      originAddress: params.originAddress || '',
      deliveryAddress,
      deliveredAt,
      receivedBy: receiverName,
      receiverName,
      receiverContact: params.receiverContact || '+91-80-4090-1200',
      receiverNotes:
        params.receiverNotes || 'Physical inventory verified and added to warehouse stock.',
      receivedAt: nowIso,
    },
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

export function buildDeliveryReportFromShipment(
  shipment: Shipment,
  receiver?: {
    receiverName?: string;
    receiverContact?: string;
    receiverNotes?: string;
    deliveryAddress?: string;
  }
): ReportRecord {
  const latestDelivered = [...(shipment.trackingHistory || [])]
    .reverse()
    .find((h) => h.status === 'Delivered');

  const deliveredAt =
    shipment.actualDelivery || latestDelivered?.timestamp || shipment.updatedAt;
  const deliveryAddress =
    receiver?.deliveryAddress?.trim() || latestDelivered?.location || shipment.destination;
  const receiverName =
    receiver?.receiverName?.trim() ||
    (shipment.targetWarehouse
      ? `${shipment.targetWarehouse} — Receiving Desk`
      : 'Destination Receiving Desk');
  const receiverContact = receiver?.receiverContact?.trim() || '+91-80-4090-1200';
  const receiverNotes =
    receiver?.receiverNotes?.trim() ||
    latestDelivered?.notes ||
    'Delivered and signed at receiving bay.';

  return {
    _id: `local-del-${shipment.shipmentId}`,
    reportId: `RPT-DEL-${shipment.shipmentId}`,
    reportType: 'delivery_pod',
    title: `Delivery Report (e-POD) — ${shipment.shipmentId}`,
    summary: `Delivered to ${receiverName} at ${deliveryAddress} (${formatDateTime(deliveredAt)}).`,
    status: shipment.inventoryReceived ? 'Confirmed' : 'Recorded',
    shipmentId: shipment.shipmentId,
    productId: shipment.targetInventoryProductId ?? null,
    warehouse: shipment.targetWarehouse ?? null,
    supplierName: shipment.supplierName,
    quantity: shipment.quantity,
    quantityUnit: shipment.quantityUnit || 'Reams',
    estimatedValueInr: shipment.estimatedValueInr ?? null,
    payload: {
      shipmentLink: `/shipments/${shipment.shipmentId}`,
      productName: shipment.productName,
      productCategory: shipment.productCategory,
      deliveredAt,
      estimatedDelivery: shipment.estimatedDelivery,
      originAddress: shipment.origin,
      deliveryAddress,
      destinationCoordinates: shipment.destinationCoordinates,
      receiverName,
      receivedBy: receiverName,
      receiverContact,
      receiverNotes,
      distanceKm: shipment.distanceKm,
    },
    createdAt: deliveredAt,
    updatedAt: deliveredAt,
  };
}

function triggerBlobDownload(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function downloadReportCsv(report: ReportRecord): void {
  const meta = extractReportDeliveryMeta(report);
  const headers = [
    'Report ID',
    'Report Type',
    'Status',
    'Shipment ID',
    'Product ID',
    'Product / Title',
    'Supplier',
    'Quantity',
    'Unit',
    'Value (INR)',
    'Delivery Time (IST)',
    'Origin Address',
    'Delivery Address',
    'Warehouse',
    'Receiver Name',
    'Receiver Contact',
    'Receiver Notes',
  ];
  const escape = (val: unknown) => `"${String(val ?? '').replace(/"/g, '""')}"`;
  const row = [
    report.reportId,
    report.reportType,
    report.status,
    report.shipmentId,
    report.productId,
    typeof report.payload?.productName === 'string' ? report.payload.productName : report.title,
    report.supplierName,
    report.quantity,
    report.quantityUnit,
    report.estimatedValueInr,
    formatDateTime(meta.deliveredAt),
    meta.originAddress,
    meta.deliveryAddress,
    report.warehouse || '',
    meta.receiverName,
    meta.receiverContact,
    meta.receiverNotes,
  ]
    .map(escape)
    .join(',');

  const csv = `${headers.map(escape).join(',')}\n${row}`;
  triggerBlobDownload(`${report.reportId}.csv`, new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
}

export function downloadReportsListCsv(reports: ReportRecord[]): void {
  const headers = [
    'Report ID',
    'Type',
    'Status',
    'Shipment ID',
    'Product ID',
    'Warehouse',
    'Supplier',
    'Quantity',
    'Unit',
    'Value (INR)',
    'Delivery Time (IST)',
    'Delivery Address',
    'Receiver Name',
    'Receiver Contact',
    'Title',
    'Summary',
  ];
  const escape = (val: unknown) => `"${String(val ?? '').replace(/"/g, '""')}"`;
  const rows = reports.map((r) => {
    const meta = extractReportDeliveryMeta(r);
    return [
      r.reportId,
      r.reportType,
      r.status,
      r.shipmentId,
      r.productId,
      r.warehouse,
      r.supplierName,
      r.quantity,
      r.quantityUnit,
      r.estimatedValueInr,
      formatDateTime(meta.deliveredAt),
      meta.deliveryAddress,
      meta.receiverName,
      meta.receiverContact,
      r.title,
      r.summary,
    ]
      .map(escape)
      .join(',');
  });
  const csv = [headers.map(escape).join(','), ...rows].join('\n');
  triggerBlobDownload(
    `chainsight-reports-${new Date().toISOString().slice(0, 10)}.csv`,
    new Blob([csv], { type: 'text/csv;charset=utf-8;' })
  );
}

export function downloadReportPdf(report: ReportRecord): void {
  const meta = extractReportDeliveryMeta(report);
  const sku = typeof report.payload?.sku === 'string' ? report.payload.sku : '';
  const productName =
    typeof report.payload?.productName === 'string' ? report.payload.productName : report.title;
  const coords = report.payload?.destinationCoordinates as
    | { lat?: number; lng?: number }
    | undefined;
  const coordText =
    coords && typeof coords.lat === 'number' && typeof coords.lng === 'number'
      ? ` (${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)})`
      : '';

  const sections: PdfSection[] = [
    {
      heading: 'Delivery Time & Address',
      rows: [
        { label: 'Delivery Time (IST)', value: formatDateTime(meta.deliveredAt) },
        { label: 'Delivery Address', value: `${meta.deliveryAddress}${coordText}` },
        { label: 'Origin Dispatch Hub', value: meta.originAddress },
        { label: 'Warehouse / Facility', value: report.warehouse || meta.deliveryAddress },
      ],
    },
    {
      heading: 'Receiver Data',
      rows: [
        { label: 'Receiver Name', value: meta.receiverName },
        { label: 'Receiver Contact', value: meta.receiverContact },
        { label: 'Verification Notes', value: meta.receiverNotes },
      ],
    },
    {
      heading: 'Shipment & Cargo Details',
      rows: [
        { label: 'Shipment ID', value: report.shipmentId || '—' },
        { label: 'Product / SKU', value: `${productName}${sku ? ` (${sku})` : ''}` },
        { label: 'Supplier', value: report.supplierName || '—' },
        {
          label: 'Quantity & Value',
          value: `${
            report.quantity !== null
              ? `${formatNumber(report.quantity)} ${report.quantityUnit || ''}`
              : '—'
          }${report.estimatedValueInr !== null ? `  |  ${formatInr(report.estimatedValueInr)}` : ''}`,
        },
      ],
    },
  ];

  const pdfBytes = buildStructuredPdfBytes({
    title: report.title,
    subtitle: `${report.reportId}  |  Status: ${report.status}  |  Generated: ${formatDateTime(new Date().toISOString())}`,
    summary: report.summary,
    sections,
    footer: 'CHAIN SIGHT Supply Chain Operations Ledger (SQLite3)',
  });

  triggerBlobDownload(
    `${report.reportId}.pdf`,
    new Blob([pdfBytes as unknown as BlobPart], { type: 'application/pdf' })
  );
}

export function downloadReportsListPdf(reports: ReportRecord[]): void {
  const sections: PdfSection[] = reports.slice(0, 40).map((rep) => {
    const meta = extractReportDeliveryMeta(rep);
    return {
      heading: `${rep.reportId} - ${rep.status} (${rep.shipmentId || 'System'})`,
      rows: [
        { label: 'Title', value: rep.title },
        { label: 'Delivery Time (IST)', value: formatDateTime(meta.deliveredAt) },
        { label: 'Delivery Address', value: meta.deliveryAddress },
        { label: 'Receiver Data', value: `${meta.receiverName} (${meta.receiverContact})` },
        { label: 'Summary', value: rep.summary },
      ],
    };
  });

  const pdfBytes = buildStructuredPdfBytes({
    title: 'CHAIN SIGHT - Downloadable Operations Reports',
    subtitle: `Exported ${reports.length} report(s)  |  Generated: ${formatDateTime(new Date().toISOString())}`,
    summary:
      'Consolidated archive of delivered shipment e-POD reports, warehouse receipt confirmations, and supply chain optimizer records.',
    sections,
    footer: 'CHAIN SIGHT Reports Archive (CSV & PDF)',
  });

  triggerBlobDownload(
    `chainsight-reports-${new Date().toISOString().slice(0, 10)}.pdf`,
    new Blob([pdfBytes as unknown as BlobPart], { type: 'application/pdf' })
  );
}
