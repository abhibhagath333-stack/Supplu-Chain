import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { connectDatabase, disconnectDatabase } from '../src/config/db.js';
import { ShipmentModel } from '../src/models/Shipment.js';
import { seedIndianDemoDataset } from '../src/seed/runSeed.js';
import {
  INDIA_DEMO_NAMESPACE,
  generateIndianSeedShipments,
} from '../src/seed/seedShipments.js';
import { DEMO_INDIAN_SUPPLIERS } from '../src/seed/indiaCities.js';

function isInsideIndia(lat: number, lng: number): boolean {
  return lat >= 8.0 && lat <= 35.5 && lng >= 68.0 && lng <= 97.5;
}

describe('CHAIN SIGHT India Localization Dataset & Migration Safety (SQLite3)', () => {
  const app = createApp();

  before(async () => {
    await connectDatabase(':memory:');
    await ShipmentModel.deleteAll();
  });

  after(async () => {
    await disconnectDatabase();
  });

  it('generates 30 Indian demo shipments with exact status counts, Indian coordinates, suppliers, and date logic', () => {
    const records = generateIndianSeedShipments();
    assert.equal(records.length, 30);

    const statusCounts: Record<string, number> = {};
    const suppliersSeen = new Set<string>();
    const citiesSeen = new Set<string>();
    const now = Date.now();

    for (const r of records) {
      assert.match(r.shipmentId, /^DM-IN-10\d{2}$/);
      assert.equal(r.isDemo, true);
      assert.equal(r.isDemoSupplier, true);
      assert.equal(r.datasetNamespace, INDIA_DEMO_NAMESPACE);
      assert.equal(r.isSimulatedGps, true);
      assert.ok(r.estimatedValueInr > 0);
      assert.ok(r.distanceKm > 0);

      assert.ok(
        isInsideIndia(r.originCoordinates.lat, r.originCoordinates.lng),
        `Origin out of India for ${r.shipmentId}`
      );
      assert.ok(
        isInsideIndia(r.destinationCoordinates.lat, r.destinationCoordinates.lng),
        `Destination out of India for ${r.shipmentId}`
      );
      assert.ok(
        isInsideIndia(r.currentCoordinates.lat, r.currentCoordinates.lng),
        `Current coords out of India for ${r.shipmentId}`
      );

      if (r.originLocation?.city) citiesSeen.add(r.originLocation.city);
      if (r.destinationLocation?.city) citiesSeen.add(r.destinationLocation.city);

      suppliersSeen.add(r.supplierName);
      statusCounts[r.status] = (statusCounts[r.status] || 0) + 1;

      if (r.status === 'Delivered') {
        assert.ok(r.actualDelivery);
        assert.ok(r.actualDelivery.getTime() <= r.estimatedDelivery.getTime());
      } else {
        assert.equal(r.actualDelivery, null);
      }

      if (r.status === 'Processing') {
        assert.ok(r.dispatchDate.getTime() > now - 60000);
      }
    }

    assert.equal(statusCounts['Processing'], 5);
    assert.equal(statusCounts['Dispatched'], 5);
    assert.equal(statusCounts['In Transit'], 10);
    assert.equal(statusCounts['Delayed'], 5);
    assert.equal(statusCounts['Delivered'], 3);
    assert.equal(statusCounts['Missing'], 2);

    for (const s of DEMO_INDIAN_SUPPLIERS) {
      assert.ok(suppliersSeen.has(s), `Missing supplier ${s}`);
    }

    const requiredCities = [
      'Bengaluru',
      'Chennai',
      'Hyderabad',
      'Mumbai',
      'Pune',
      'New Delhi',
      'Kolkata',
      'Ahmedabad',
      'Kochi',
      'Coimbatore',
      'Jaipur',
      'Nagpur',
    ];
    for (const city of requiredCities) {
      assert.ok(citiesSeen.has(city), `Missing city ${city}`);
    }
  });

  it('safely migrates old US demo records, seeds 30 Indian shipments idempotently, and preserves user-created records', async () => {
    await ShipmentModel.insertMany([
      {
        shipmentId: 'DM-SHP-1001',
        productName: 'Legacy US Demo Bond',
        productCategory: 'Copy Paper',
        quantity: 1000,
        quantityUnit: 'Reams',
        estimatedValueInr: 75000,
        distanceKm: 150,
        origin: 'Scranton, PA',
        destination: 'New York, NY',
        originCoordinates: { lat: 41.4089, lng: -75.6624 },
        destinationCoordinates: { lat: 40.7549, lng: -73.984 },
        currentCoordinates: { lat: 40.9852, lng: -74.6821 },
        supplierName: 'Hammermill Paper Co.',
        isDemoSupplier: true,
        isDemo: true,
        datasetNamespace: 'us-demo',
        isSimulatedGps: true,
        dispatchDate: new Date(),
        estimatedDelivery: new Date(Date.now() + 3600000),
        actualDelivery: null,
        status: 'In Transit',
        priority: 'Medium',
        delayRisk: 'Low',
        trackingHistory: [],
      },
      {
        shipmentId: 'DM-USER-7777',
        productName: 'Custom User Paper Order',
        productCategory: 'A4 Copier Paper',
        quantity: 500,
        quantityUnit: 'Boxes',
        estimatedValueInr: 185000,
        distanceKm: 340,
        origin: 'Bengaluru, Karnataka (560001)',
        destination: 'Chennai, Tamil Nadu (600001)',
        originCoordinates: { lat: 12.9716, lng: 77.5946 },
        destinationCoordinates: { lat: 13.0827, lng: 80.2707 },
        currentCoordinates: { lat: 12.9716, lng: 77.5946 },
        supplierName: 'Custom Paper Mill',
        isDemoSupplier: false,
        isDemo: false,
        datasetNamespace: 'user',
        isSimulatedGps: false,
        dispatchDate: new Date(),
        estimatedDelivery: new Date(Date.now() + 8 * 3600000),
        actualDelivery: null,
        status: 'Dispatched',
        priority: 'High',
        delayRisk: 'Low',
        trackingHistory: [],
      },
    ]);

    const firstRun = await seedIndianDemoDataset();
    assert.equal(firstRun.removedLegacyUsRecords, 1);
    assert.equal(firstRun.insertedDemoRecords, 35);
    assert.equal(firstRun.insertedInventoryRecords, 12);
    assert.equal(firstRun.insertedReplenishments, 5);
    assert.equal(firstRun.preservedUserRecords, 1);

    const secondRun = await seedIndianDemoDataset();
    assert.equal(secondRun.insertedDemoRecords, 0);
    assert.equal(secondRun.existingDemoRecordsUntouched, 35);
    assert.equal(secondRun.insertedInventoryRecords, 0);
    assert.equal(secondRun.preservedUserRecords, 1);

    const overviewRes = await request(app).get('/api/analytics/overview');
    assert.equal(overviewRes.status, 200);
    assert.equal(overviewRes.body.data.totalShipments, 36);
    assert.equal(overviewRes.body.data.statusBreakdown['In Transit'], 12);
    assert.ok(overviewRes.body.data.topCorridors.length >= 8);
    assert.ok(overviewRes.body.data.cityActivity.length >= 10);
    assert.ok(overviewRes.body.data.regionalDistribution.length >= 4);
  });
});
