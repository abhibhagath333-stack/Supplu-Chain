import crypto from 'node:crypto';
import { dbAll, dbGet, dbRun } from '../config/db.js';

export const SHIPMENT_STATUSES = [
  'Processing',
  'Dispatched',
  'In Transit',
  'Delayed',
  'Delivered',
  'Missing',
] as const;

export const SHIPMENT_PRIORITIES = ['Low', 'Medium', 'High', 'Critical'] as const;
export const DELAY_RISK_LEVELS = ['Low', 'Medium', 'High'] as const;
export const QUANTITY_UNITS = ['Boxes', 'Reams', 'Kilograms', 'Tonnes'] as const;

export type ShipmentStatus = (typeof SHIPMENT_STATUSES)[number];
export type ShipmentPriority = (typeof SHIPMENT_PRIORITIES)[number];
export type DelayRiskLevel = (typeof DELAY_RISK_LEVELS)[number];
export type QuantityUnit = (typeof QUANTITY_UNITS)[number];

export interface Coordinates {
  lat: number;
  lng: number;
}

export interface GeoLocationDetail {
  city: string;
  state: string;
  country: string;
  pinCode?: string;
  lat: number;
  lng: number;
}

export interface TrackingHistoryEntry {
  status: ShipmentStatus;
  location: string;
  coordinates?: Coordinates;
  timestamp: Date;
  notes?: string;
}

export interface IShipment {
  _id: string;
  shipmentId: string;
  productName: string;
  productCategory: string;
  quantity: number;
  quantityUnit: QuantityUnit;
  estimatedValueInr: number;
  distanceKm: number;
  origin: string;
  destination: string;
  originCoordinates: Coordinates;
  destinationCoordinates: Coordinates;
  currentCoordinates: Coordinates;
  originLocation?: GeoLocationDetail;
  destinationLocation?: GeoLocationDetail;
  currentLocation?: GeoLocationDetail;
  supplierName: string;
  isDemoSupplier: boolean;
  isDemo: boolean;
  datasetNamespace: string;
  isSimulatedGps: boolean;
  dispatchDate: Date;
  estimatedDelivery: Date;
  actualDelivery: Date | null;
  status: ShipmentStatus;
  priority: ShipmentPriority;
  delayRisk: DelayRiskLevel;
  shipmentType?: 'customer_delivery' | 'replenishment';
  targetInventoryProductId?: string | null;
  targetWarehouse?: string | null;
  inventoryReceived?: boolean;
  trackingHistory: TrackingHistoryEntry[];
  createdAt: Date;
  updatedAt: Date;
}

interface ShipmentRow {
  _id: string;
  shipmentId: string;
  productName: string;
  productCategory: string;
  quantity: number;
  quantityUnit: QuantityUnit;
  estimatedValueInr: number;
  distanceKm: number;
  origin: string;
  destination: string;
  originCoordinates: string;
  destinationCoordinates: string;
  currentCoordinates: string;
  originLocation: string | null;
  destinationLocation: string | null;
  currentLocation: string | null;
  supplierName: string;
  isDemoSupplier: number;
  isDemo: number;
  datasetNamespace: string;
  isSimulatedGps: number;
  dispatchDate: string;
  estimatedDelivery: string;
  actualDelivery: string | null;
  status: ShipmentStatus;
  priority: ShipmentPriority;
  delayRisk: DelayRiskLevel;
  shipmentType: 'customer_delivery' | 'replenishment';
  targetInventoryProductId: string | null;
  targetWarehouse: string | null;
  inventoryReceived: number;
  trackingHistory: string;
  createdAt: string;
  updatedAt: string;
}

export type CreateShipmentRecordInput = Omit<IShipment, '_id' | 'createdAt' | 'updatedAt'> & {
  _id?: string;
  createdAt?: Date | string;
  updatedAt?: Date | string;
};

function generateObjectIdHex(): string {
  return crypto.randomBytes(12).toString('hex');
}

function toIsoString(value: Date | string | null | undefined, fallback?: Date): string | null {
  if (value === null || value === undefined) return fallback ? fallback.toISOString() : null;
  return new Date(value).toISOString();
}

function rowToShipment(row: ShipmentRow): IShipment {
  const rawHistory = JSON.parse(row.trackingHistory || '[]') as Array<{
    status: ShipmentStatus;
    location: string;
    coordinates?: Coordinates;
    timestamp: string;
    notes?: string;
  }>;

  return {
    _id: row._id,
    shipmentId: row.shipmentId,
    productName: row.productName,
    productCategory: row.productCategory,
    quantity: Number(row.quantity),
    quantityUnit: row.quantityUnit,
    estimatedValueInr: Number(row.estimatedValueInr),
    distanceKm: Number(row.distanceKm),
    origin: row.origin,
    destination: row.destination,
    originCoordinates: JSON.parse(row.originCoordinates) as Coordinates,
    destinationCoordinates: JSON.parse(row.destinationCoordinates) as Coordinates,
    currentCoordinates: JSON.parse(row.currentCoordinates) as Coordinates,
    originLocation: row.originLocation ? (JSON.parse(row.originLocation) as GeoLocationDetail) : undefined,
    destinationLocation: row.destinationLocation
      ? (JSON.parse(row.destinationLocation) as GeoLocationDetail)
      : undefined,
    currentLocation: row.currentLocation
      ? (JSON.parse(row.currentLocation) as GeoLocationDetail)
      : undefined,
    supplierName: row.supplierName,
    isDemoSupplier: Boolean(row.isDemoSupplier),
    isDemo: Boolean(row.isDemo),
    datasetNamespace: row.datasetNamespace,
    isSimulatedGps: Boolean(row.isSimulatedGps),
    dispatchDate: new Date(row.dispatchDate),
    estimatedDelivery: new Date(row.estimatedDelivery),
    actualDelivery: row.actualDelivery ? new Date(row.actualDelivery) : null,
    status: row.status,
    priority: row.priority,
    delayRisk: row.delayRisk,
    shipmentType: row.shipmentType || 'customer_delivery',
    targetInventoryProductId: row.targetInventoryProductId ?? null,
    targetWarehouse: row.targetWarehouse ?? null,
    inventoryReceived: Boolean(row.inventoryReceived),
    trackingHistory: rawHistory.map((h) => ({
      ...h,
      timestamp: new Date(h.timestamp),
    })),
    createdAt: new Date(row.createdAt),
    updatedAt: new Date(row.updatedAt),
  };
}

const ALLOWED_SORT_COLUMNS = new Set([
  'createdAt',
  'updatedAt',
  'dispatchDate',
  'estimatedDelivery',
  'quantity',
  'shipmentId',
  'estimatedValueInr',
  'distanceKm',
]);

export interface ShipmentQueryOptions {
  status?: string;
  priority?: string;
  delayRisk?: string;
  search?: string;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
  skip?: number;
  limit?: number;
}

function buildWhereClause(options: ShipmentQueryOptions): { whereSql: string; params: unknown[] } {
  const clauses: string[] = [];
  const params: unknown[] = [];

  if (options.status && options.status !== 'All') {
    clauses.push('status = ?');
    params.push(options.status);
  }
  if (options.priority && options.priority !== 'All') {
    clauses.push('priority = ?');
    params.push(options.priority);
  }
  if (options.delayRisk && options.delayRisk !== 'All') {
    clauses.push('delayRisk = ?');
    params.push(options.delayRisk);
  }
  if (options.search && options.search.trim()) {
    const like = `%${options.search.trim().toLowerCase()}%`;
    clauses.push(
      '(LOWER(shipmentId) LIKE ? OR LOWER(productName) LIKE ? OR LOWER(productCategory) LIKE ? OR LOWER(supplierName) LIKE ? OR LOWER(origin) LIKE ? OR LOWER(destination) LIKE ?)'
    );
    params.push(like, like, like, like, like, like);
  }

  return {
    whereSql: clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '',
    params,
  };
}

function normalizeCreateParams(input: CreateShipmentRecordInput, now: Date) {
  const id = input._id || generateObjectIdHex();
  const shipmentId = input.shipmentId.trim().toUpperCase();
  const createdAt = toIsoString(input.createdAt, now)!;
  const updatedAt = toIsoString(input.updatedAt, now)!;
  const history = (input.trackingHistory || []).map((h) => ({
    ...h,
    timestamp: toIsoString(h.timestamp, now)!,
  }));

  return {
    id,
    shipmentId,
    values: [
      id,
      shipmentId,
      input.productName,
      input.productCategory,
      input.quantity,
      input.quantityUnit || 'Reams',
      input.estimatedValueInr ?? 75000,
      input.distanceKm ?? 0,
      input.origin,
      input.destination,
      JSON.stringify(input.originCoordinates),
      JSON.stringify(input.destinationCoordinates),
      JSON.stringify(input.currentCoordinates || input.originCoordinates),
      input.originLocation ? JSON.stringify(input.originLocation) : null,
      input.destinationLocation ? JSON.stringify(input.destinationLocation) : null,
      input.currentLocation ? JSON.stringify(input.currentLocation) : null,
      input.supplierName,
      input.isDemoSupplier ? 1 : 0,
      input.isDemo ? 1 : 0,
      input.datasetNamespace || 'user',
      input.isSimulatedGps ? 1 : 0,
      toIsoString(input.dispatchDate, now)!,
      toIsoString(input.estimatedDelivery, now)!,
      toIsoString(input.actualDelivery, undefined),
      input.status || 'Processing',
      input.priority || 'Medium',
      input.delayRisk || 'Low',
      input.shipmentType || 'customer_delivery',
      input.targetInventoryProductId ? input.targetInventoryProductId.toUpperCase() : null,
      input.targetWarehouse ?? null,
      input.inventoryReceived ? 1 : 0,
      JSON.stringify(history),
      createdAt,
      updatedAt,
    ],
  };
}

const INSERT_SQL = `
  INSERT INTO shipments (
    _id, shipmentId, productName, productCategory, quantity, quantityUnit,
    estimatedValueInr, distanceKm, origin, destination,
    originCoordinates, destinationCoordinates, currentCoordinates,
    originLocation, destinationLocation, currentLocation,
    supplierName, isDemoSupplier, isDemo, datasetNamespace, isSimulatedGps,
    dispatchDate, estimatedDelivery, actualDelivery,
    status, priority, delayRisk, shipmentType,
    targetInventoryProductId, targetWarehouse, inventoryReceived,
    trackingHistory, createdAt, updatedAt
  ) VALUES (
    ?, ?, ?, ?, ?, ?,
    ?, ?, ?, ?,
    ?, ?, ?,
    ?, ?, ?,
    ?, ?, ?, ?, ?,
    ?, ?, ?,
    ?, ?, ?, ?,
    ?, ?, ?,
    ?, ?, ?
  )
`;

export const ShipmentModel = {
  async findAll(options: ShipmentQueryOptions = {}): Promise<IShipment[]> {
    const { whereSql, params } = buildWhereClause(options);
    const sortCol =
      options.sortBy && ALLOWED_SORT_COLUMNS.has(options.sortBy) ? options.sortBy : 'createdAt';
    const sortDir = options.sortOrder === 'asc' ? 'ASC' : 'DESC';

    let sql = `SELECT * FROM shipments ${whereSql} ORDER BY ${sortCol} ${sortDir}`;
    const queryParams = [...params];

    if (options.limit !== undefined) {
      sql += ' LIMIT ?';
      queryParams.push(options.limit);
      if (options.skip !== undefined) {
        sql += ' OFFSET ?';
        queryParams.push(options.skip);
      }
    }

    const rows = await dbAll<ShipmentRow>(sql, queryParams);
    return rows.map(rowToShipment);
  },

  async count(options: ShipmentQueryOptions = {}): Promise<number> {
    const { whereSql, params } = buildWhereClause(options);
    const row = await dbGet<{ count: number }>(
      `SELECT COUNT(*) AS count FROM shipments ${whereSql}`,
      params
    );
    return row ? Number(row.count) : 0;
  },

  async countOutsideNamespace(namespace: string): Promise<number> {
    const row = await dbGet<{ count: number }>(
      'SELECT COUNT(*) AS count FROM shipments WHERE datasetNamespace != ?',
      [namespace]
    );
    return row ? Number(row.count) : 0;
  },

  async findByIdentifier(filter: { _id?: string; shipmentId?: string }): Promise<IShipment | null> {
    if (filter._id) {
      const row = await dbGet<ShipmentRow>('SELECT * FROM shipments WHERE _id = ?', [filter._id]);
      return row ? rowToShipment(row) : null;
    }
    if (filter.shipmentId) {
      const row = await dbGet<ShipmentRow>('SELECT * FROM shipments WHERE shipmentId = ?', [
        filter.shipmentId.toUpperCase(),
      ]);
      return row ? rowToShipment(row) : null;
    }
    return null;
  },

  async findBySupplier(supplierName: string): Promise<IShipment[]> {
    const rows = await dbAll<ShipmentRow>('SELECT * FROM shipments WHERE supplierName = ?', [
      supplierName,
    ]);
    return rows.map(rowToShipment);
  },

  async findAllReplenishmentLinked(productId?: string): Promise<IShipment[]> {
    if (productId) {
      const rows = await dbAll<ShipmentRow>(
        'SELECT * FROM shipments WHERE targetInventoryProductId = ?',
        [productId.toUpperCase()]
      );
      return rows.map(rowToShipment);
    }
    const rows = await dbAll<ShipmentRow>(
      "SELECT * FROM shipments WHERE shipmentType = 'replenishment' OR (targetInventoryProductId IS NOT NULL AND targetInventoryProductId != '')"
    );
    return rows.map(rowToShipment);
  },

  async findActiveForInventory(productId: string): Promise<IShipment[]> {
    const rows = await dbAll<ShipmentRow>(
      `SELECT * FROM shipments
       WHERE targetInventoryProductId = ?
         AND status IN ('Processing', 'Dispatched', 'In Transit', 'Delayed')
       ORDER BY estimatedDelivery ASC`,
      [productId.toUpperCase()]
    );
    return rows.map(rowToShipment);
  },

  async findForSimulation(preferredId?: string): Promise<IShipment | null> {
    if (preferredId) {
      const row = await dbGet<ShipmentRow>(
        `SELECT * FROM shipments
         WHERE shipmentId = ? AND status IN ('Processing', 'Dispatched', 'In Transit')`,
        [preferredId.toUpperCase()]
      );
      if (row) return rowToShipment(row);
    }

    for (const st of ['In Transit', 'Dispatched', 'Processing'] as const) {
      const row = await dbGet<ShipmentRow>(
        'SELECT * FROM shipments WHERE status = ? ORDER BY updatedAt DESC LIMIT 1',
        [st]
      );
      if (row) return rowToShipment(row);
    }
    return null;
  },

  async create(input: CreateShipmentRecordInput): Promise<IShipment> {
    const now = new Date();
    const { shipmentId, values } = normalizeCreateParams(input, now);
    await dbRun(INSERT_SQL, values);
    const created = await ShipmentModel.findByIdentifier({ shipmentId });
    if (!created) {
      throw new Error(`Failed to reload newly created shipment ${shipmentId}`);
    }
    return created;
  },

  async insertMany(items: CreateShipmentRecordInput[]): Promise<IShipment[]> {
    const created: IShipment[] = [];
    for (const item of items) {
      created.push(await ShipmentModel.create(item));
    }
    return created;
  },

  async upsertSeedRecord(
    rec: CreateShipmentRecordInput,
    options?: { refreshDemo?: boolean; demoNamespace?: string }
  ): Promise<'inserted' | 'updated' | 'untouched'> {
    const existing = await ShipmentModel.findByIdentifier({ shipmentId: rec.shipmentId });
    if (!existing) {
      await ShipmentModel.create(rec);
      return 'inserted';
    }
    if (
      options?.refreshDemo &&
      (existing.datasetNamespace === options.demoNamespace || existing.isDemo)
    ) {
      const { createdAt: _c, updatedAt: _u, ...rest } = rec;
      await ShipmentModel.updateById(existing._id, rest);
      return 'updated';
    }
    return 'untouched';
  },

  async updateById(_id: string, updates: Partial<IShipment>): Promise<IShipment | null> {
    const existing = await ShipmentModel.findByIdentifier({ _id });
    if (!existing) return null;

    const merged: IShipment = {
      ...existing,
      ...updates,
      _id: existing._id,
      shipmentId: updates.shipmentId ? updates.shipmentId.toUpperCase() : existing.shipmentId,
      updatedAt: new Date(),
    };

    const history = (merged.trackingHistory || []).map((h) => ({
      ...h,
      timestamp: toIsoString(h.timestamp, new Date())!,
    }));

    await dbRun(
      `UPDATE shipments SET
        productName = ?, productCategory = ?, quantity = ?, quantityUnit = ?,
        estimatedValueInr = ?, distanceKm = ?, origin = ?, destination = ?,
        originCoordinates = ?, destinationCoordinates = ?, currentCoordinates = ?,
        originLocation = ?, destinationLocation = ?, currentLocation = ?,
        supplierName = ?, isDemoSupplier = ?, isDemo = ?, datasetNamespace = ?, isSimulatedGps = ?,
        dispatchDate = ?, estimatedDelivery = ?, actualDelivery = ?,
        status = ?, priority = ?, delayRisk = ?, shipmentType = ?,
        targetInventoryProductId = ?, targetWarehouse = ?, inventoryReceived = ?,
        trackingHistory = ?, updatedAt = ?
       WHERE _id = ?`,
      [
        merged.productName,
        merged.productCategory,
        merged.quantity,
        merged.quantityUnit,
        merged.estimatedValueInr,
        merged.distanceKm,
        merged.origin,
        merged.destination,
        JSON.stringify(merged.originCoordinates),
        JSON.stringify(merged.destinationCoordinates),
        JSON.stringify(merged.currentCoordinates),
        merged.originLocation ? JSON.stringify(merged.originLocation) : null,
        merged.destinationLocation ? JSON.stringify(merged.destinationLocation) : null,
        merged.currentLocation ? JSON.stringify(merged.currentLocation) : null,
        merged.supplierName,
        merged.isDemoSupplier ? 1 : 0,
        merged.isDemo ? 1 : 0,
        merged.datasetNamespace,
        merged.isSimulatedGps ? 1 : 0,
        toIsoString(merged.dispatchDate, new Date())!,
        toIsoString(merged.estimatedDelivery, new Date())!,
        toIsoString(merged.actualDelivery, undefined),
        merged.status,
        merged.priority,
        merged.delayRisk,
        merged.shipmentType || 'customer_delivery',
        merged.targetInventoryProductId ? merged.targetInventoryProductId.toUpperCase() : null,
        merged.targetWarehouse ?? null,
        merged.inventoryReceived ? 1 : 0,
        JSON.stringify(history),
        merged.updatedAt.toISOString(),
        _id,
      ]
    );

    return ShipmentModel.findByIdentifier({ _id });
  },

  async claimForInventoryReceipt(shipmentId: string): Promise<IShipment | null> {
    const key = shipmentId.trim().toUpperCase();
    const res = await dbRun(
      `UPDATE shipments
       SET inventoryReceived = 1, updatedAt = ?
       WHERE shipmentId = ? AND status = 'Delivered' AND inventoryReceived = 0`,
      [new Date().toISOString(), key]
    );
    if (res.changes !== 1) return null;
    return ShipmentModel.findByIdentifier({ shipmentId: key });
  },

  async releaseInventoryReceiptClaim(shipmentId: string): Promise<void> {
    await dbRun('UPDATE shipments SET inventoryReceived = 0, updatedAt = ? WHERE shipmentId = ?', [
      new Date().toISOString(),
      shipmentId.trim().toUpperCase(),
    ]);
  },

  async deleteByIdentifier(filter: { _id?: string; shipmentId?: string }): Promise<IShipment | null> {
    const existing = await ShipmentModel.findByIdentifier(filter);
    if (!existing) return null;
    await dbRun('DELETE FROM shipments WHERE _id = ?', [existing._id]);
    return existing;
  },

  async deleteLegacyUsSeed(legacyIds: string[]): Promise<number> {
    if (legacyIds.length === 0) return 0;
    const placeholders = legacyIds.map(() => '?').join(', ');
    const res = await dbRun(
      `DELETE FROM shipments
       WHERE (shipmentId IN (${placeholders}) AND isDemo != 0)
          OR datasetNamespace = 'us-demo'`,
      legacyIds
    );
    return res.changes;
  },

  async deleteAll(): Promise<number> {
    const res = await dbRun('DELETE FROM shipments');
    return res.changes;
  },
};
