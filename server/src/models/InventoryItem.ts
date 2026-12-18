import crypto from 'node:crypto';
import { dbAll, dbGet, dbRun } from '../config/db.js';
import type { QuantityUnit } from './Shipment.js';

export const INVENTORY_RISK_CATEGORIES = [
  'Healthy',
  'Low Stock',
  'At Risk',
  'Critical',
  'Stockout Predicted',
] as const;

export const DEMAND_SOURCES = ['historical_consumption', 'demo_assumption'] as const;

export type InventoryRiskCategory = (typeof INVENTORY_RISK_CATEGORIES)[number];
export type DemandSource = (typeof DEMAND_SOURCES)[number];

export interface ConsumptionEntry {
  date: Date;
  quantityUsed: number;
  notes?: string;
  source: 'historical' | 'adjustment' | 'demo_seed';
}

export interface IInventoryItem {
  _id: string;
  productId: string;
  productName: string;
  sku: string;
  productCategory: string;
  quantityUnit: QuantityUnit;
  warehouse: string;
  city: string;
  state: string;
  country: string;
  pinCode: string;
  currentStock: number;
  reservedStock: number;
  minimumThreshold: number;
  safetyStock: number;
  averageDailyDemand: number;
  demandSource: DemandSource;
  supplierName: string;
  isDemoSupplier: boolean;
  supplierLeadTimeDays: number;
  reviewPeriodDays: number;
  packSize: number;
  unitCostInr: number;
  lastRestockedDate: Date;
  expectedNextReplenishmentDate: Date | null;
  consumptionHistory: ConsumptionEntry[];
  isDemo: boolean;
  datasetNamespace: string;
  createdAt: Date;
  updatedAt: Date;
}

interface InventoryRow {
  _id: string;
  productId: string;
  productName: string;
  sku: string;
  productCategory: string;
  quantityUnit: QuantityUnit;
  warehouse: string;
  city: string;
  state: string;
  country: string;
  pinCode: string;
  currentStock: number;
  reservedStock: number;
  minimumThreshold: number;
  safetyStock: number;
  averageDailyDemand: number;
  demandSource: DemandSource;
  supplierName: string;
  isDemoSupplier: number;
  supplierLeadTimeDays: number;
  reviewPeriodDays: number;
  packSize: number;
  unitCostInr: number;
  lastRestockedDate: string;
  expectedNextReplenishmentDate: string | null;
  consumptionHistory: string;
  isDemo: number;
  datasetNamespace: string;
  createdAt: string;
  updatedAt: string;
}

export type CreateInventoryRecordInput = Omit<IInventoryItem, '_id' | 'createdAt' | 'updatedAt'> & {
  _id?: string;
  createdAt?: Date | string;
  updatedAt?: Date | string;
};

function toIso(value: Date | string | null | undefined, fallback?: Date): string | null {
  if (value === null || value === undefined) return fallback ? fallback.toISOString() : null;
  return new Date(value).toISOString();
}

function rowToInventory(row: InventoryRow): IInventoryItem {
  const historyRaw = JSON.parse(row.consumptionHistory || '[]') as Array<{
    date: string;
    quantityUsed: number;
    notes?: string;
    source: 'historical' | 'adjustment' | 'demo_seed';
  }>;

  return {
    _id: row._id,
    productId: row.productId,
    productName: row.productName,
    sku: row.sku,
    productCategory: row.productCategory,
    quantityUnit: row.quantityUnit,
    warehouse: row.warehouse,
    city: row.city,
    state: row.state,
    country: row.country,
    pinCode: row.pinCode,
    currentStock: Number(row.currentStock),
    reservedStock: Number(row.reservedStock),
    minimumThreshold: Number(row.minimumThreshold),
    safetyStock: Number(row.safetyStock),
    averageDailyDemand: Number(row.averageDailyDemand),
    demandSource: row.demandSource,
    supplierName: row.supplierName,
    isDemoSupplier: Boolean(row.isDemoSupplier),
    supplierLeadTimeDays: Number(row.supplierLeadTimeDays),
    reviewPeriodDays: Number(row.reviewPeriodDays),
    packSize: Number(row.packSize),
    unitCostInr: Number(row.unitCostInr),
    lastRestockedDate: new Date(row.lastRestockedDate),
    expectedNextReplenishmentDate: row.expectedNextReplenishmentDate
      ? new Date(row.expectedNextReplenishmentDate)
      : null,
    consumptionHistory: historyRaw.map((h) => ({
      ...h,
      date: new Date(h.date),
    })),
    isDemo: Boolean(row.isDemo),
    datasetNamespace: row.datasetNamespace,
    createdAt: new Date(row.createdAt),
    updatedAt: new Date(row.updatedAt),
  };
}

export const InventoryItemModel = {
  async findAll(): Promise<IInventoryItem[]> {
    const rows = await dbAll<InventoryRow>('SELECT * FROM inventory_items ORDER BY productId ASC');
    return rows.map(rowToInventory);
  },

  async findByProductIdOrSku(productIdOrSku: string): Promise<IInventoryItem | null> {
    const key = productIdOrSku.trim().toUpperCase();
    const row = await dbGet<InventoryRow>(
      'SELECT * FROM inventory_items WHERE productId = ? OR sku = ?',
      [key, key]
    );
    return row ? rowToInventory(row) : null;
  },

  async create(input: CreateInventoryRecordInput): Promise<IInventoryItem> {
    const now = new Date();
    const id = input._id || crypto.randomBytes(12).toString('hex');
    const productId = input.productId.trim().toUpperCase();
    const sku = input.sku.trim().toUpperCase();
    const history = (input.consumptionHistory || []).map((h) => ({
      ...h,
      date: toIso(h.date, now)!,
    }));

    await dbRun(
      `INSERT INTO inventory_items (
        _id, productId, productName, sku, productCategory, quantityUnit,
        warehouse, city, state, country, pinCode,
        currentStock, reservedStock, minimumThreshold, safetyStock, averageDailyDemand,
        demandSource, supplierName, isDemoSupplier, supplierLeadTimeDays, reviewPeriodDays,
        packSize, unitCostInr, lastRestockedDate, expectedNextReplenishmentDate,
        consumptionHistory, isDemo, datasetNamespace, createdAt, updatedAt
      ) VALUES (
        ?, ?, ?, ?, ?, ?,
        ?, ?, ?, ?, ?,
        ?, ?, ?, ?, ?,
        ?, ?, ?, ?, ?,
        ?, ?, ?, ?,
        ?, ?, ?, ?, ?
      )`,
      [
        id,
        productId,
        input.productName,
        sku,
        input.productCategory,
        input.quantityUnit || 'Reams',
        input.warehouse,
        input.city,
        input.state,
        input.country || 'India',
        input.pinCode,
        input.currentStock,
        input.reservedStock ?? 0,
        input.minimumThreshold,
        input.safetyStock,
        input.averageDailyDemand,
        input.demandSource || 'demo_assumption',
        input.supplierName,
        input.isDemoSupplier ? 1 : 0,
        input.supplierLeadTimeDays,
        input.reviewPeriodDays ?? 14,
        input.packSize ?? 50,
        input.unitCostInr,
        toIso(input.lastRestockedDate, now)!,
        toIso(input.expectedNextReplenishmentDate, undefined),
        JSON.stringify(history),
        input.isDemo ? 1 : 0,
        input.datasetNamespace || 'user',
        toIso(input.createdAt, now)!,
        toIso(input.updatedAt, now)!,
      ]
    );

    const created = await InventoryItemModel.findByProductIdOrSku(productId);
    if (!created) throw new Error(`Failed to reload inventory item ${productId}`);
    return created;
  },

  async upsertSeedRecord(
    item: CreateInventoryRecordInput,
    options?: { refreshDemo?: boolean; demoNamespace?: string }
  ): Promise<'inserted' | 'updated' | 'untouched'> {
    const existing = await InventoryItemModel.findByProductIdOrSku(item.productId);
    if (!existing) {
      await InventoryItemModel.create(item);
      return 'inserted';
    }
    if (
      options?.refreshDemo &&
      (existing.datasetNamespace === options.demoNamespace || existing.isDemo)
    ) {
      const { createdAt: _c, updatedAt: _u, ...rest } = item;
      await InventoryItemModel.updateByProductId(existing.productId, rest);
      return 'updated';
    }
    return 'untouched';
  },

  async updateByProductId(
    productId: string,
    updates: Partial<IInventoryItem>
  ): Promise<IInventoryItem | null> {
    const existing = await InventoryItemModel.findByProductIdOrSku(productId);
    if (!existing) return null;

    const merged: IInventoryItem = {
      ...existing,
      ...updates,
      _id: existing._id,
      productId: existing.productId,
      updatedAt: new Date(),
    };

    const history = (merged.consumptionHistory || []).map((h) => ({
      ...h,
      date: toIso(h.date, new Date())!,
    }));

    await dbRun(
      `UPDATE inventory_items SET
        productName = ?, sku = ?, productCategory = ?, quantityUnit = ?,
        warehouse = ?, city = ?, state = ?, country = ?, pinCode = ?,
        currentStock = ?, reservedStock = ?, minimumThreshold = ?, safetyStock = ?,
        averageDailyDemand = ?, demandSource = ?, supplierName = ?, isDemoSupplier = ?,
        supplierLeadTimeDays = ?, reviewPeriodDays = ?, packSize = ?, unitCostInr = ?,
        lastRestockedDate = ?, expectedNextReplenishmentDate = ?,
        consumptionHistory = ?, isDemo = ?, datasetNamespace = ?, updatedAt = ?
       WHERE productId = ?`,
      [
        merged.productName,
        merged.sku.toUpperCase(),
        merged.productCategory,
        merged.quantityUnit,
        merged.warehouse,
        merged.city,
        merged.state,
        merged.country,
        merged.pinCode,
        merged.currentStock,
        merged.reservedStock,
        merged.minimumThreshold,
        merged.safetyStock,
        merged.averageDailyDemand,
        merged.demandSource,
        merged.supplierName,
        merged.isDemoSupplier ? 1 : 0,
        merged.supplierLeadTimeDays,
        merged.reviewPeriodDays,
        merged.packSize,
        merged.unitCostInr,
        toIso(merged.lastRestockedDate, new Date())!,
        toIso(merged.expectedNextReplenishmentDate, undefined),
        JSON.stringify(history),
        merged.isDemo ? 1 : 0,
        merged.datasetNamespace,
        merged.updatedAt.toISOString(),
        existing.productId,
      ]
    );

    return InventoryItemModel.findByProductIdOrSku(existing.productId);
  },

  async incrementStock(productId: string, delta: number): Promise<IInventoryItem | null> {
    const key = productId.trim().toUpperCase();
    const nowIso = new Date().toISOString();
    const res = await dbRun(
      `UPDATE inventory_items
       SET currentStock = currentStock + ?, lastRestockedDate = ?, updatedAt = ?
       WHERE productId = ?`,
      [delta, nowIso, nowIso, key]
    );
    if (res.changes === 0) return null;
    return InventoryItemModel.findByProductIdOrSku(key);
  },

  async deleteAll(): Promise<number> {
    const res = await dbRun('DELETE FROM inventory_items');
    return res.changes;
  },
};
