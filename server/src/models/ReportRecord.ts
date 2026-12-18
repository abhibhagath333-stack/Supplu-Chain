import crypto from 'node:crypto';
import { dbAll, dbGet, dbRun } from '../config/db.js';

export const REPORT_TYPES = [
  'delivery_pod',
  'awaiting_receipt',
  'confirmed_receipt',
  'warehouse_alert',
  'route_optimization',
] as const;

export type ReportType = (typeof REPORT_TYPES)[number];

export interface IReportRecord {
  _id: string;
  reportId: string;
  reportType: ReportType;
  title: string;
  summary: string;
  status: 'Pending Confirmation' | 'Confirmed' | 'Recorded';
  shipmentId: string | null;
  productId: string | null;
  warehouse: string | null;
  supplierName: string | null;
  quantity: number | null;
  quantityUnit: string | null;
  estimatedValueInr: number | null;
  payload: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
}

interface ReportRow {
  _id: string;
  reportId: string;
  reportType: ReportType;
  title: string;
  summary: string;
  status: 'Pending Confirmation' | 'Confirmed' | 'Recorded';
  shipmentId: string | null;
  productId: string | null;
  warehouse: string | null;
  supplierName: string | null;
  quantity: number | null;
  quantityUnit: string | null;
  estimatedValueInr: number | null;
  payload: string;
  createdAt: string;
  updatedAt: string;
}

function rowToReport(row: ReportRow): IReportRecord {
  return {
    _id: row._id,
    reportId: row.reportId,
    reportType: row.reportType,
    title: row.title,
    summary: row.summary,
    status: row.status,
    shipmentId: row.shipmentId ?? null,
    productId: row.productId ?? null,
    warehouse: row.warehouse ?? null,
    supplierName: row.supplierName ?? null,
    quantity: row.quantity !== null && row.quantity !== undefined ? Number(row.quantity) : null,
    quantityUnit: row.quantityUnit ?? null,
    estimatedValueInr:
      row.estimatedValueInr !== null && row.estimatedValueInr !== undefined
        ? Number(row.estimatedValueInr)
        : null,
    payload: JSON.parse(row.payload || '{}') as Record<string, unknown>,
    createdAt: new Date(row.createdAt),
    updatedAt: new Date(row.updatedAt),
  };
}

export const ReportModel = {
  async findAll(filter?: { reportType?: string; status?: string }): Promise<IReportRecord[]> {
    const clauses: string[] = [];
    const params: unknown[] = [];

    if (filter?.reportType && filter.reportType !== 'All') {
      clauses.push('reportType = ?');
      params.push(filter.reportType);
    }
    if (filter?.status && filter.status !== 'All') {
      clauses.push('status = ?');
      params.push(filter.status);
    }

    const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const rows = await dbAll<ReportRow>(
      `SELECT * FROM reports ${whereSql} ORDER BY updatedAt DESC`,
      params
    );
    return rows.map(rowToReport);
  },

  async findByReportId(reportId: string): Promise<IReportRecord | null> {
    const row = await dbGet<ReportRow>('SELECT * FROM reports WHERE reportId = ?', [
      reportId.trim().toUpperCase(),
    ]);
    return row ? rowToReport(row) : null;
  },

  async upsert(input: {
    reportId: string;
    reportType: ReportType;
    title: string;
    summary: string;
    status: 'Pending Confirmation' | 'Confirmed' | 'Recorded';
    shipmentId?: string | null;
    productId?: string | null;
    warehouse?: string | null;
    supplierName?: string | null;
    quantity?: number | null;
    quantityUnit?: string | null;
    estimatedValueInr?: number | null;
    payload?: Record<string, unknown>;
  }): Promise<IReportRecord> {
    const key = input.reportId.trim().toUpperCase();
    const nowIso = new Date().toISOString();
    const existing = await ReportModel.findByReportId(key);

    if (!existing) {
      await dbRun(
        `INSERT INTO reports (
          _id, reportId, reportType, title, summary, status,
          shipmentId, productId, warehouse, supplierName,
          quantity, quantityUnit, estimatedValueInr, payload,
          createdAt, updatedAt
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          crypto.randomBytes(12).toString('hex'),
          key,
          input.reportType,
          input.title,
          input.summary,
          input.status,
          input.shipmentId ?? null,
          input.productId ?? null,
          input.warehouse ?? null,
          input.supplierName ?? null,
          input.quantity ?? null,
          input.quantityUnit ?? null,
          input.estimatedValueInr ?? null,
          JSON.stringify(input.payload ?? {}),
          nowIso,
          nowIso,
        ]
      );
    } else {
      await dbRun(
        `UPDATE reports SET
          reportType = ?, title = ?, summary = ?, status = ?,
          shipmentId = ?, productId = ?, warehouse = ?, supplierName = ?,
          quantity = ?, quantityUnit = ?, estimatedValueInr = ?, payload = ?,
          updatedAt = ?
         WHERE reportId = ?`,
        [
          input.reportType,
          input.title,
          input.summary,
          input.status,
          input.shipmentId ?? null,
          input.productId ?? null,
          input.warehouse ?? null,
          input.supplierName ?? null,
          input.quantity ?? null,
          input.quantityUnit ?? null,
          input.estimatedValueInr ?? null,
          JSON.stringify(input.payload ?? {}),
          nowIso,
          key,
        ]
      );
    }

    const saved = await ReportModel.findByReportId(key);
    if (!saved) throw new Error(`Failed to reload report ${key}`);
    return saved;
  },

  async deleteByReportId(reportId: string): Promise<boolean> {
    const res = await dbRun('DELETE FROM reports WHERE reportId = ?', [
      reportId.trim().toUpperCase(),
    ]);
    return res.changes > 0;
  },

  async deleteAll(): Promise<number> {
    const res = await dbRun('DELETE FROM reports');
    return res.changes;
  },
};
