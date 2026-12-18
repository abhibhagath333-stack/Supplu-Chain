import crypto from 'node:crypto';
import { dbAll, dbGet, dbRun } from '../config/db.js';

export const EXCEPTION_TYPES = [
  'Missing Shipment',
  'Overdue Shipment',
  'Extended Inactivity',
  'High-Risk Delivery',
] as const;

export type ExceptionType = (typeof EXCEPTION_TYPES)[number];

export interface IExceptionRecord {
  _id: string;
  alertId: string;
  shipmentId: string;
  exceptionType: ExceptionType;
  severity: 'Critical' | 'Warning';
  status: 'Active' | 'Resolved';
  riskScore: number;
  detectionTime: Date;
  recommendedAction: string;
  lastKnownLocation: string;
  resolvedAt: Date | null;
  resolutionNote: string | null;
  createdAt: Date;
  updatedAt: Date;
}

interface ExceptionRow {
  _id: string;
  alertId: string;
  shipmentId: string;
  exceptionType: ExceptionType;
  severity: 'Critical' | 'Warning';
  status: 'Active' | 'Resolved';
  riskScore: number;
  detectionTime: string;
  recommendedAction: string;
  lastKnownLocation: string;
  resolvedAt: string | null;
  resolutionNote: string | null;
  createdAt: string;
  updatedAt: string;
}

function rowToException(row: ExceptionRow): IExceptionRecord {
  return {
    _id: row._id,
    alertId: row.alertId,
    shipmentId: row.shipmentId,
    exceptionType: row.exceptionType,
    severity: row.severity,
    status: row.status,
    riskScore: Number(row.riskScore),
    detectionTime: new Date(row.detectionTime),
    recommendedAction: row.recommendedAction,
    lastKnownLocation: row.lastKnownLocation,
    resolvedAt: row.resolvedAt ? new Date(row.resolvedAt) : null,
    resolutionNote: row.resolutionNote ?? null,
    createdAt: new Date(row.createdAt),
    updatedAt: new Date(row.updatedAt),
  };
}

export const ExceptionRecordModel = {
  async findAll(orderByResolvedDesc = false): Promise<IExceptionRecord[]> {
    const orderSql = orderByResolvedDesc ? 'ORDER BY resolvedAt DESC' : 'ORDER BY updatedAt DESC';
    const rows = await dbAll<ExceptionRow>(`SELECT * FROM exception_records ${orderSql}`);
    return rows.map(rowToException);
  },

  async insertOnMissing(record: {
    alertId: string;
    shipmentId: string;
    exceptionType: ExceptionType;
    severity: 'Critical' | 'Warning';
    riskScore: number;
    detectionTime: Date;
    recommendedAction: string;
    lastKnownLocation: string;
  }): Promise<void> {
    const nowIso = new Date().toISOString();
    await dbRun(
      `INSERT OR IGNORE INTO exception_records (
        _id, alertId, shipmentId, exceptionType, severity, status,
        riskScore, detectionTime, recommendedAction, lastKnownLocation,
        resolvedAt, resolutionNote, createdAt, updatedAt
      ) VALUES (?, ?, ?, ?, ?, 'Active', ?, ?, ?, ?, NULL, NULL, ?, ?)`,
      [
        crypto.randomBytes(12).toString('hex'),
        record.alertId,
        record.shipmentId,
        record.exceptionType,
        record.severity,
        record.riskScore,
        record.detectionTime.toISOString(),
        record.recommendedAction,
        record.lastKnownLocation,
        nowIso,
        nowIso,
      ]
    );
  },

  async updateActive(
    alertId: string,
    patch: {
      exceptionType: ExceptionType;
      severity: 'Critical' | 'Warning';
      riskScore: number;
      recommendedAction: string;
      lastKnownLocation: string;
    }
  ): Promise<void> {
    await dbRun(
      `UPDATE exception_records
       SET exceptionType = ?, severity = ?, riskScore = ?, recommendedAction = ?, lastKnownLocation = ?, updatedAt = ?
       WHERE alertId = ? AND status = 'Active'`,
      [
        patch.exceptionType,
        patch.severity,
        patch.riskScore,
        patch.recommendedAction,
        patch.lastKnownLocation,
        new Date().toISOString(),
        alertId,
      ]
    );
  },

  async resolve(alertId: string, note: string, resolvedAt = new Date()): Promise<IExceptionRecord | null> {
    const nowIso = new Date().toISOString();
    const res = await dbRun(
      `UPDATE exception_records
       SET status = 'Resolved', resolvedAt = ?, resolutionNote = ?, updatedAt = ?
       WHERE alertId = ?`,
      [resolvedAt.toISOString(), note, nowIso, alertId]
    );
    if (res.changes === 0) return null;
    const row = await dbGet<ExceptionRow>('SELECT * FROM exception_records WHERE alertId = ?', [
      alertId,
    ]);
    return row ? rowToException(row) : null;
  },

  async reopen(alertId: string): Promise<IExceptionRecord | null> {
    const res = await dbRun(
      `UPDATE exception_records
       SET status = 'Active', resolvedAt = NULL, resolutionNote = NULL, updatedAt = ?
       WHERE alertId = ?`,
      [new Date().toISOString(), alertId]
    );
    if (res.changes === 0) return null;
    const row = await dbGet<ExceptionRow>('SELECT * FROM exception_records WHERE alertId = ?', [
      alertId,
    ]);
    return row ? rowToException(row) : null;
  },

  async deleteByAlertIds(alertIds: string[]): Promise<number> {
    if (alertIds.length === 0) return 0;
    const placeholders = alertIds.map(() => '?').join(', ');
    const res = await dbRun(
      `DELETE FROM exception_records WHERE alertId IN (${placeholders})`,
      alertIds
    );
    return res.changes;
  },

  async deleteAll(): Promise<number> {
    const res = await dbRun('DELETE FROM exception_records');
    return res.changes;
  },
};
