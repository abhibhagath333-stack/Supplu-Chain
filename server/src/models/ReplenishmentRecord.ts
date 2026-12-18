import crypto from 'node:crypto';
import { dbAll, dbGet, dbRun } from '../config/db.js';
import type { QuantityUnit } from './Shipment.js';

export const REPLENISHMENT_STATUSES = [
  'Requested',
  'In Transit',
  'Delayed',
  'Missing',
  'Delivered Pending Confirmation',
  'Received',
] as const;

export type ReplenishmentStatus = (typeof REPLENISHMENT_STATUSES)[number];

export interface IReplenishmentRecord {
  _id: string;
  replenishmentId: string;
  inventoryProductId: string;
  sku: string;
  warehouse: string;
  shipmentId: string;
  supplierName: string;
  orderedQuantity: number;
  quantityUnit: QuantityUnit;
  estimatedCostInr: number;
  status: ReplenishmentStatus;
  expectedArrivalDate: Date;
  receivedAt: Date | null;
  receivedBy: string | null;
  confirmedOnce: boolean;
  notes?: string;
  isDemo: boolean;
  datasetNamespace: string;
  createdAt: Date;
  updatedAt: Date;
}

interface ReplenishmentRow {
  _id: string;
  replenishmentId: string;
  inventoryProductId: string;
  sku: string;
  warehouse: string;
  shipmentId: string;
  supplierName: string;
  orderedQuantity: number;
  quantityUnit: QuantityUnit;
  estimatedCostInr: number;
  status: ReplenishmentStatus;
  expectedArrivalDate: string;
  receivedAt: string | null;
  receivedBy: string | null;
  confirmedOnce: number;
  notes: string | null;
  isDemo: number;
  datasetNamespace: string;
  createdAt: string;
  updatedAt: string;
}

export type CreateReplenishmentInput = Omit<
  IReplenishmentRecord,
  '_id' | 'createdAt' | 'updatedAt'
> & {
  _id?: string;
  createdAt?: Date | string;
  updatedAt?: Date | string;
};

function toIso(value: Date | string | null | undefined, fallback?: Date): string | null {
  if (value === null || value === undefined) return fallback ? fallback.toISOString() : null;
  return new Date(value).toISOString();
}

function rowToReplenishment(row: ReplenishmentRow): IReplenishmentRecord {
  return {
    _id: row._id,
    replenishmentId: row.replenishmentId,
    inventoryProductId: row.inventoryProductId,
    sku: row.sku,
    warehouse: row.warehouse,
    shipmentId: row.shipmentId,
    supplierName: row.supplierName,
    orderedQuantity: Number(row.orderedQuantity),
    quantityUnit: row.quantityUnit,
    estimatedCostInr: Number(row.estimatedCostInr),
    status: row.status,
    expectedArrivalDate: new Date(row.expectedArrivalDate),
    receivedAt: row.receivedAt ? new Date(row.receivedAt) : null,
    receivedBy: row.receivedBy ?? null,
    confirmedOnce: Boolean(row.confirmedOnce),
    notes: row.notes ?? undefined,
    isDemo: Boolean(row.isDemo),
    datasetNamespace: row.datasetNamespace,
    createdAt: new Date(row.createdAt),
    updatedAt: new Date(row.updatedAt),
  };
}

export const ReplenishmentRecordModel = {
  async findAll(): Promise<IReplenishmentRecord[]> {
    const rows = await dbAll<ReplenishmentRow>(
      'SELECT * FROM replenishment_records ORDER BY updatedAt DESC'
    );
    return rows.map(rowToReplenishment);
  },

  async findByShipmentId(shipmentId: string): Promise<IReplenishmentRecord | null> {
    const row = await dbGet<ReplenishmentRow>(
      'SELECT * FROM replenishment_records WHERE shipmentId = ?',
      [shipmentId.trim().toUpperCase()]
    );
    return row ? rowToReplenishment(row) : null;
  },

  async upsertByShipmentId(data: {
    replenishmentId: string;
    inventoryProductId: string;
    sku: string;
    warehouse: string;
    shipmentId: string;
    supplierName: string;
    orderedQuantity: number;
    quantityUnit: QuantityUnit;
    estimatedCostInr: number;
    status: ReplenishmentStatus;
    expectedArrivalDate: Date | string;
    receivedAt?: Date | string | null;
    receivedBy?: string | null;
    confirmedOnce?: boolean;
    notes?: string;
    isDemo?: boolean;
    datasetNamespace?: string;
  }): Promise<void> {
    const nowIso = new Date().toISOString();
    const shipmentKey = data.shipmentId.trim().toUpperCase();
    const existing = await ReplenishmentRecordModel.findByShipmentId(shipmentKey);

    if (!existing) {
      await dbRun(
        `INSERT INTO replenishment_records (
          _id, replenishmentId, inventoryProductId, sku, warehouse, shipmentId,
          supplierName, orderedQuantity, quantityUnit, estimatedCostInr, status,
          expectedArrivalDate, receivedAt, receivedBy, confirmedOnce, notes,
          isDemo, datasetNamespace, createdAt, updatedAt
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          crypto.randomBytes(12).toString('hex'),
          data.replenishmentId.toUpperCase(),
          data.inventoryProductId.toUpperCase(),
          data.sku.toUpperCase(),
          data.warehouse,
          shipmentKey,
          data.supplierName,
          data.orderedQuantity,
          data.quantityUnit || 'Reams',
          data.estimatedCostInr,
          data.status,
          toIso(data.expectedArrivalDate, new Date())!,
          toIso(data.receivedAt, undefined),
          data.receivedBy ?? null,
          data.confirmedOnce ? 1 : 0,
          data.notes ?? null,
          data.isDemo ? 1 : 0,
          data.datasetNamespace || 'user',
          nowIso,
          nowIso,
        ]
      );
      return;
    }

    await dbRun(
      `UPDATE replenishment_records SET
        inventoryProductId = ?, sku = ?, warehouse = ?, supplierName = ?,
        orderedQuantity = ?, quantityUnit = ?, estimatedCostInr = ?, status = ?,
        expectedArrivalDate = ?,
        receivedAt = COALESCE(?, receivedAt),
        receivedBy = COALESCE(?, receivedBy),
        confirmedOnce = COALESCE(?, confirmedOnce),
        updatedAt = ?
       WHERE shipmentId = ?`,
      [
        data.inventoryProductId.toUpperCase(),
        data.sku.toUpperCase(),
        data.warehouse,
        data.supplierName,
        data.orderedQuantity,
        data.quantityUnit || 'Reams',
        data.estimatedCostInr,
        data.status,
        toIso(data.expectedArrivalDate, new Date())!,
        data.receivedAt !== undefined ? toIso(data.receivedAt, undefined) : null,
        data.receivedBy !== undefined ? data.receivedBy : null,
        data.confirmedOnce !== undefined ? (data.confirmedOnce ? 1 : 0) : null,
        nowIso,
        shipmentKey,
      ]
    );
  },

  async upsertSeedRecord(
    rep: CreateReplenishmentInput,
    options?: { refreshDemo?: boolean; demoNamespace?: string }
  ): Promise<'inserted' | 'updated' | 'untouched'> {
    const existing = await ReplenishmentRecordModel.findByShipmentId(rep.shipmentId);
    if (!existing) {
      await ReplenishmentRecordModel.upsertByShipmentId(rep);
      return 'inserted';
    }
    if (
      options?.refreshDemo &&
      (existing.datasetNamespace === options.demoNamespace || existing.isDemo)
    ) {
      await ReplenishmentRecordModel.upsertByShipmentId(rep);
      return 'updated';
    }
    return 'untouched';
  },

  async markReceived(shipmentId: string, receivedBy: string): Promise<void> {
    const nowIso = new Date().toISOString();
    await dbRun(
      `UPDATE replenishment_records
       SET status = 'Received', receivedAt = ?, receivedBy = ?, confirmedOnce = 1, updatedAt = ?
       WHERE shipmentId = ?`,
      [nowIso, receivedBy.trim() || 'Warehouse Receiving Desk', nowIso, shipmentId.toUpperCase()]
    );
  },

  async deleteAll(): Promise<number> {
    const res = await dbRun('DELETE FROM replenishment_records');
    return res.changes;
  },
};
