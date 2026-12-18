import {
  connectDatabase,
  disconnectDatabase,
  getDatabaseStatus,
} from '../config/db.js';
import { ShipmentModel } from '../models/Shipment.js';
import { InventoryItemModel } from '../models/InventoryItem.js';
import { ReplenishmentRecordModel } from '../models/ReplenishmentRecord.js';
import { ExceptionRecordModel } from '../models/ExceptionRecord.js';
import {
  INDIA_DEMO_NAMESPACE,
  LEGACY_US_SEED_IDS,
  generateIndianSeedShipments,
} from './seedShipments.js';
import { generateIndianSeedInventory } from './seedInventory.js';
import { syncPendingReceiptReports } from '../services/reportService.js';

export interface SeedExecutionSummary {
  removedLegacyUsRecords: number;
  insertedDemoRecords: number;
  existingDemoRecordsUntouched: number;
  preservedUserRecords: number;
  insertedInventoryRecords: number;
  existingInventoryUntouched: number;
  insertedReplenishments: number;
}

export async function seedIndianDemoDataset(options?: {
  refreshDemo?: boolean;
}): Promise<SeedExecutionSummary> {
  const freshShipments = generateIndianSeedShipments();
  const { inventoryItems, replenishmentShipments, replenishmentRecords } =
    generateIndianSeedInventory();
  const allDemoShipments = [...freshShipments, ...replenishmentShipments];
  const refreshDemo = options?.refreshDemo ?? false;

  const legacyAlertIds = LEGACY_US_SEED_IDS.map((id) => `ALT-${id}`);
  const [removedLegacyUsRecords] = await Promise.all([
    ShipmentModel.deleteLegacyUsSeed(LEGACY_US_SEED_IDS),
    ExceptionRecordModel.deleteByAlertIds(legacyAlertIds),
  ]);

  let insertedDemoRecords = 0;
  let existingDemoRecordsUntouched = 0;
  for (const rec of allDemoShipments) {
    const outcome = await ShipmentModel.upsertSeedRecord(rec, {
      refreshDemo,
      demoNamespace: INDIA_DEMO_NAMESPACE,
    });
    if (outcome === 'inserted') insertedDemoRecords += 1;
    else existingDemoRecordsUntouched += 1;
  }

  let insertedInventoryRecords = 0;
  let existingInventoryUntouched = 0;
  for (const item of inventoryItems) {
    const outcome = await InventoryItemModel.upsertSeedRecord(
      {
        ...item,
        expectedNextReplenishmentDate: item.expectedNextReplenishmentDate ?? null,
      },
      {
        refreshDemo,
        demoNamespace: INDIA_DEMO_NAMESPACE,
      }
    );
    if (outcome === 'inserted') insertedInventoryRecords += 1;
    else existingInventoryUntouched += 1;
  }

  let insertedReplenishments = 0;
  for (const rep of replenishmentRecords) {
    const outcome = await ReplenishmentRecordModel.upsertSeedRecord(
      {
        ...rep,
        receivedAt: rep.receivedAt ?? null,
        receivedBy: rep.receivedBy ?? null,
      },
      {
        refreshDemo,
        demoNamespace: INDIA_DEMO_NAMESPACE,
      }
    );
    if (outcome === 'inserted') insertedReplenishments += 1;
  }

  const preservedUserRecords = await ShipmentModel.countOutsideNamespace(INDIA_DEMO_NAMESPACE);
  await syncPendingReceiptReports();

  return {
    removedLegacyUsRecords,
    insertedDemoRecords,
    existingDemoRecordsUntouched,
    preservedUserRecords,
    insertedInventoryRecords,
    existingInventoryUntouched,
    insertedReplenishments,
  };
}

async function runSeed(): Promise<void> {
  const connected = await connectDatabase();
  if (!connected) {
    const status = getDatabaseStatus();
    console.error(`[CHAIN SIGHT Seed] Aborted: ${status.error}`);
    process.exit(1);
  }

  try {
    const refreshDemo = process.argv.includes('--refresh-demo');
    const summary = await seedIndianDemoDataset({ refreshDemo });
    console.log(
      `[CHAIN SIGHT Seed] Idempotent India seed complete: ` +
        `shipmentsInserted=${summary.insertedDemoRecords}, ` +
        `inventoryInserted=${summary.insertedInventoryRecords}, ` +
        `replenishmentsInserted=${summary.insertedReplenishments}, ` +
        `removedLegacyUS=${summary.removedLegacyUsRecords}, ` +
        `preservedUserRecords=${summary.preservedUserRecords}.`
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error(`[CHAIN SIGHT Seed] Failed: ${message}`);
    process.exitCode = 1;
  } finally {
    await disconnectDatabase();
  }
}

const isDirectExecution =
  process.argv[1] && process.argv[1].toLowerCase().includes('runseed');

if (isDirectExecution) {
  void runSeed();
}
