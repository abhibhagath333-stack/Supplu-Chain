import fs from 'node:fs';
import path from 'node:path';
import sqlite3 from 'sqlite3';
import { env } from './env.js';

export interface DatabaseStatus {
  configured: boolean;
  connected: boolean;
  status: 'connected' | 'disconnected' | 'not_configured';
  engine: 'sqlite3';
  dbPath: string;
  readyState: number;
  error: string | null;
}

let dbInstance: sqlite3.Database | null = null;
let activeDbPath = env.sqliteDbPath;
let lastConnectionError: string | null = null;

function openSqliteDatabase(dbPath: string): Promise<sqlite3.Database> {
  return new Promise((resolve, reject) => {
    const db = new sqlite3.Database(dbPath, (err) => {
      if (err) {
        reject(err);
      } else {
        resolve(db);
      }
    });
  });
}

export function dbExec(sql: string): Promise<void> {
  if (!dbInstance) {
    return Promise.reject(new Error('SQLite3 database is not connected.'));
  }
  const db = dbInstance;
  return new Promise((resolve, reject) => {
    db.exec(sql, (err) => {
      if (err) reject(err);
      else resolve();
    });
  });
}

export function dbRun(
  sql: string,
  params: unknown[] = []
): Promise<{ lastID: number; changes: number }> {
  if (!dbInstance) {
    return Promise.reject(new Error('SQLite3 database is not connected.'));
  }
  const db = dbInstance;
  return new Promise((resolve, reject) => {
    db.run(sql, params, function onRun(err) {
      if (err) reject(err);
      else resolve({ lastID: this.lastID ?? 0, changes: this.changes ?? 0 });
    });
  });
}

export function dbGet<T = Record<string, unknown>>(
  sql: string,
  params: unknown[] = []
): Promise<T | undefined> {
  if (!dbInstance) {
    return Promise.reject(new Error('SQLite3 database is not connected.'));
  }
  const db = dbInstance;
  return new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => {
      if (err) reject(err);
      else resolve(row as T | undefined);
    });
  });
}

export function dbAll<T = Record<string, unknown>>(
  sql: string,
  params: unknown[] = []
): Promise<T[]> {
  if (!dbInstance) {
    return Promise.reject(new Error('SQLite3 database is not connected.'));
  }
  const db = dbInstance;
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => {
      if (err) reject(err);
      else resolve((rows || []) as T[]);
    });
  });
}

async function initializeSchema(): Promise<void> {
  await dbExec(`
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;

    CREATE TABLE IF NOT EXISTS shipments (
      _id TEXT PRIMARY KEY,
      shipmentId TEXT NOT NULL UNIQUE,
      productName TEXT NOT NULL,
      productCategory TEXT NOT NULL,
      quantity INTEGER NOT NULL,
      quantityUnit TEXT NOT NULL DEFAULT 'Reams',
      estimatedValueInr REAL NOT NULL DEFAULT 75000,
      distanceKm REAL NOT NULL DEFAULT 0,
      origin TEXT NOT NULL,
      destination TEXT NOT NULL,
      originCoordinates TEXT NOT NULL,
      destinationCoordinates TEXT NOT NULL,
      currentCoordinates TEXT NOT NULL,
      originLocation TEXT,
      destinationLocation TEXT,
      currentLocation TEXT,
      supplierName TEXT NOT NULL,
      isDemoSupplier INTEGER NOT NULL DEFAULT 0,
      isDemo INTEGER NOT NULL DEFAULT 0,
      datasetNamespace TEXT NOT NULL DEFAULT 'user',
      isSimulatedGps INTEGER NOT NULL DEFAULT 0,
      dispatchDate TEXT NOT NULL,
      estimatedDelivery TEXT NOT NULL,
      actualDelivery TEXT,
      status TEXT NOT NULL,
      priority TEXT NOT NULL,
      delayRisk TEXT NOT NULL,
      shipmentType TEXT NOT NULL DEFAULT 'customer_delivery',
      targetInventoryProductId TEXT,
      targetWarehouse TEXT,
      inventoryReceived INTEGER NOT NULL DEFAULT 0,
      trackingHistory TEXT NOT NULL,
      createdAt TEXT NOT NULL,
      updatedAt TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_shipments_status ON shipments(status);
    CREATE INDEX IF NOT EXISTS idx_shipments_supplier ON shipments(supplierName);
    CREATE INDEX IF NOT EXISTS idx_shipments_updated ON shipments(updatedAt);
    CREATE INDEX IF NOT EXISTS idx_shipments_target_inv ON shipments(targetInventoryProductId);

    CREATE TABLE IF NOT EXISTS inventory_items (
      _id TEXT PRIMARY KEY,
      productId TEXT NOT NULL UNIQUE,
      productName TEXT NOT NULL,
      sku TEXT NOT NULL UNIQUE,
      productCategory TEXT NOT NULL,
      quantityUnit TEXT NOT NULL DEFAULT 'Reams',
      warehouse TEXT NOT NULL,
      city TEXT NOT NULL,
      state TEXT NOT NULL,
      country TEXT NOT NULL DEFAULT 'India',
      pinCode TEXT NOT NULL,
      currentStock INTEGER NOT NULL,
      reservedStock INTEGER NOT NULL DEFAULT 0,
      minimumThreshold INTEGER NOT NULL,
      safetyStock INTEGER NOT NULL,
      averageDailyDemand REAL NOT NULL,
      demandSource TEXT NOT NULL DEFAULT 'demo_assumption',
      supplierName TEXT NOT NULL,
      isDemoSupplier INTEGER NOT NULL DEFAULT 1,
      supplierLeadTimeDays INTEGER NOT NULL,
      reviewPeriodDays INTEGER NOT NULL DEFAULT 14,
      packSize INTEGER NOT NULL DEFAULT 50,
      unitCostInr REAL NOT NULL,
      lastRestockedDate TEXT NOT NULL,
      expectedNextReplenishmentDate TEXT,
      consumptionHistory TEXT NOT NULL,
      isDemo INTEGER NOT NULL DEFAULT 0,
      datasetNamespace TEXT NOT NULL DEFAULT 'user',
      createdAt TEXT NOT NULL,
      updatedAt TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_inventory_warehouse ON inventory_items(warehouse);

    CREATE TABLE IF NOT EXISTS replenishment_records (
      _id TEXT PRIMARY KEY,
      replenishmentId TEXT NOT NULL UNIQUE,
      inventoryProductId TEXT NOT NULL,
      sku TEXT NOT NULL,
      warehouse TEXT NOT NULL,
      shipmentId TEXT NOT NULL UNIQUE,
      supplierName TEXT NOT NULL,
      orderedQuantity INTEGER NOT NULL,
      quantityUnit TEXT NOT NULL DEFAULT 'Reams',
      estimatedCostInr REAL NOT NULL,
      status TEXT NOT NULL DEFAULT 'Requested',
      expectedArrivalDate TEXT NOT NULL,
      receivedAt TEXT,
      receivedBy TEXT,
      confirmedOnce INTEGER NOT NULL DEFAULT 0,
      notes TEXT,
      isDemo INTEGER NOT NULL DEFAULT 0,
      datasetNamespace TEXT NOT NULL DEFAULT 'user',
      createdAt TEXT NOT NULL,
      updatedAt TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_replenishment_status ON replenishment_records(status);

    CREATE TABLE IF NOT EXISTS exception_records (
      _id TEXT PRIMARY KEY,
      alertId TEXT NOT NULL UNIQUE,
      shipmentId TEXT NOT NULL,
      exceptionType TEXT NOT NULL,
      severity TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Active',
      riskScore INTEGER NOT NULL,
      detectionTime TEXT NOT NULL,
      recommendedAction TEXT NOT NULL,
      lastKnownLocation TEXT NOT NULL,
      resolvedAt TEXT,
      resolutionNote TEXT,
      createdAt TEXT NOT NULL,
      updatedAt TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_exception_status ON exception_records(status);
    CREATE INDEX IF NOT EXISTS idx_exception_shipment ON exception_records(shipmentId);

    CREATE TABLE IF NOT EXISTS reports (
      _id TEXT PRIMARY KEY,
      reportId TEXT NOT NULL UNIQUE,
      reportType TEXT NOT NULL,
      title TEXT NOT NULL,
      summary TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Pending Confirmation',
      shipmentId TEXT,
      productId TEXT,
      warehouse TEXT,
      supplierName TEXT,
      quantity INTEGER,
      quantityUnit TEXT,
      estimatedValueInr REAL,
      payload TEXT NOT NULL,
      createdAt TEXT NOT NULL,
      updatedAt TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_reports_type ON reports(reportType);
    CREATE INDEX IF NOT EXISTS idx_reports_status ON reports(status);
    CREATE INDEX IF NOT EXISTS idx_reports_shipment ON reports(shipmentId);
  `);
}

export function getDatabaseStatus(): DatabaseStatus {
  const configured = Boolean(activeDbPath);
  const connected = dbInstance !== null;

  return {
    configured,
    connected,
    status: connected ? 'connected' : 'disconnected',
    engine: 'sqlite3',
    dbPath: activeDbPath,
    readyState: connected ? 1 : 0,
    error: connected ? null : lastConnectionError,
  };
}

export async function connectDatabase(overridePath?: string): Promise<boolean> {
  const dbPath = (overridePath ?? process.env.SQLITE_DB_PATH ?? env.sqliteDbPath).trim();
  activeDbPath = dbPath;

  try {
    if (dbInstance) {
      await disconnectDatabase();
    }

    if (dbPath !== ':memory:') {
      const dir = path.dirname(dbPath);
      fs.mkdirSync(dir, { recursive: true });
    }

    dbInstance = await openSqliteDatabase(dbPath);
    if (dbPath !== ':memory:') {
      await dbExec('PRAGMA journal_mode = WAL;');
    }
    await initializeSchema();
    lastConnectionError = null;
    console.log(`[CHAIN SIGHT] Connected to SQLite3 database (${dbPath}).`);
    return true;
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown SQLite3 connection error';
    lastConnectionError = `Failed to initialize SQLite3 database: ${message}`;
    dbInstance = null;
    console.error(`[CHAIN SIGHT] ${lastConnectionError}`);
    return false;
  }
}

export async function disconnectDatabase(): Promise<void> {
  if (!dbInstance) return;
  const db = dbInstance;
  dbInstance = null;
  await new Promise<void>((resolve, reject) => {
    db.close((err) => {
      if (err) reject(err);
      else resolve();
    });
  });
}
