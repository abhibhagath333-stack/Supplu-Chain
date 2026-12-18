import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { connectDatabase, disconnectDatabase } from '../src/config/db.js';
import { ShipmentModel } from '../src/models/Shipment.js';
import { seedShipmentsData } from '../src/seed/seedShipments.js';
import { seedIndianDemoDataset } from '../src/seed/runSeed.js';

describe('CHAIN SIGHT Backend REST APIs (SQLite3)', () => {
  const app = createApp();
  let createdId = '';

  it('returns 503 DATABASE_UNAVAILABLE when SQLite3 is not connected', async () => {
    await disconnectDatabase();

    const res = await request(app).get('/api/shipments');
    assert.equal(res.status, 503);
    assert.equal(res.body.success, false);
    assert.equal(res.body.error.code, 'DATABASE_UNAVAILABLE');
  });

  describe('with active SQLite3 connection', () => {
    before(async () => {
      const connected = await connectDatabase(':memory:');
      assert.equal(connected, true);

      await ShipmentModel.deleteAll();
      await ShipmentModel.insertMany(seedShipmentsData);
    });

    after(async () => {
      await disconnectDatabase();
    });

    it('GET /api/health returns 200 and connected SQLite3, API, and Socket.IO status', async () => {
      const res = await request(app).get('/api/health');
      assert.equal(res.status, 200);
      assert.equal(res.body.success, true);
      assert.equal(res.body.api.status, 'online');
      assert.equal(res.body.database.connected, true);
      assert.equal(res.body.database.engine, 'sqlite3');
      assert.ok(res.body.socketIO);
    });

    it('GET /api/shipments supports pagination, status filtering, and search', async () => {
      const pageRes = await request(app).get('/api/shipments?page=1&limit=5');
      assert.equal(pageRes.status, 200);
      assert.equal(pageRes.body.success, true);
      assert.equal(pageRes.body.data.length, 5);
      assert.equal(pageRes.body.meta.total, 30);
      assert.equal(pageRes.body.meta.totalPages, 6);

      const statusRes = await request(app).get('/api/shipments?status=Missing');
      assert.equal(statusRes.status, 200);
      assert.equal(statusRes.body.data.length, 2);
      assert.ok(statusRes.body.data.every((s: { status: string }) => s.status === 'Missing'));

      const searchById = await request(app).get('/api/shipments?search=DM-IN-1029');
      assert.equal(searchById.status, 200);
      assert.equal(searchById.body.data.length, 1);
      assert.equal(searchById.body.data[0].shipmentId, 'DM-IN-1029');

      const searchByProduct = await request(app).get('/api/shipments?search=Kraft');
      assert.equal(searchByProduct.status, 200);
      assert.ok(searchByProduct.body.data.length >= 3);
    });

    it('GET /api/shipments/:id handles valid shipmentId, invalid ID (400), and missing ID (404)', async () => {
      const okRes = await request(app).get('/api/shipments/DM-IN-1001');
      assert.equal(okRes.status, 200);
      assert.equal(okRes.body.data.shipmentId, 'DM-IN-1001');

      const invalidRes = await request(app).get('/api/shipments/not_valid!!');
      assert.equal(invalidRes.status, 400);
      assert.equal(invalidRes.body.error.code, 'INVALID_ID');

      const missingRes = await request(app).get('/api/shipments/DM-IN-9999');
      assert.equal(missingRes.status, 404);
      assert.equal(missingRes.body.error.code, 'SHIPMENT_NOT_FOUND');
    });

    it('POST /api/shipments validates payload and creates a shipment', async () => {
      const badRes = await request(app).post('/api/shipments').send({ productName: 'X' });
      assert.equal(badRes.status, 400);
      assert.equal(badRes.body.error.code, 'VALIDATION_ERROR');

      const payload = {
        shipmentId: 'DM-SHP-2099',
        productName: '20 lb Ultra White Copy Paper',
        productCategory: 'Copy Paper',
        quantity: 1500,
        origin: 'Bengaluru, Karnataka (560001)',
        destination: 'Chennai, Tamil Nadu (600001)',
        originCoordinates: { lat: 12.9716, lng: 77.5946 },
        destinationCoordinates: { lat: 13.0827, lng: 80.2707 },
        supplierName: 'Southern Office Supplies',
        dispatchDate: new Date().toISOString(),
        estimatedDelivery: new Date(Date.now() + 4 * 3600 * 1000).toISOString(),
        status: 'Dispatched',
        priority: 'High',
        delayRisk: 'Low',
      };

      const createRes = await request(app).post('/api/shipments').send(payload);
      assert.equal(createRes.status, 201);
      assert.equal(createRes.body.success, true);
      assert.equal(createRes.body.data.shipmentId, 'DM-SHP-2099');
      createdId = createRes.body.data._id;

      const dupRes = await request(app).post('/api/shipments').send(payload);
      assert.equal(dupRes.status, 409);
      assert.equal(dupRes.body.error.code, 'DUPLICATE_RECORD');
    });

    it('PATCH /api/shipments/:id updates shipment details and rejects empty updates', async () => {
      const emptyRes = await request(app).patch(`/api/shipments/${createdId}`).send({});
      assert.equal(emptyRes.status, 400);

      const patchRes = await request(app)
        .patch(`/api/shipments/${createdId}`)
        .send({ quantity: 1800, priority: 'Critical' });
      assert.equal(patchRes.status, 200);
      assert.equal(patchRes.body.data.quantity, 1800);
      assert.equal(patchRes.body.data.priority, 'Critical');
    });

    it('PATCH /api/shipments/:id/status transitions status and appends trackingHistory', async () => {
      const badStatus = await request(app)
        .patch('/api/shipments/DM-SHP-2099/status')
        .send({ status: 'UnknownStatus' });
      assert.equal(badStatus.status, 400);

      const deliveredRes = await request(app)
        .patch('/api/shipments/DM-SHP-2099/status')
        .send({
          status: 'Delivered',
          location: 'Chennai, Tamil Nadu — Receiving Dock 2',
          notes: 'Signed off by receiving desk.',
        });
      assert.equal(deliveredRes.status, 200);
      assert.equal(deliveredRes.body.data.status, 'Delivered');
      assert.ok(deliveredRes.body.data.actualDelivery);
      assert.equal(deliveredRes.body.data.trackingHistory.length, 3);

      const dupTransition = await request(app)
        .patch('/api/shipments/DM-SHP-2099/status')
        .send({ status: 'Delivered' });
      assert.equal(dupTransition.status, 400);
      assert.equal(dupTransition.body.error.code, 'DUPLICATE_STATUS_TRANSITION');

      const invalidTransition = await request(app)
        .patch('/api/shipments/DM-SHP-2099/status')
        .send({ status: 'In Transit' });
      assert.equal(invalidTransition.status, 400);
      assert.equal(invalidTransition.body.error.code, 'INVALID_STATUS_TRANSITION');
    });

    it('GET /api/analytics/overview returns aggregated Indian shipment KPIs and distribution', async () => {
      const res = await request(app).get('/api/analytics/overview');
      assert.equal(res.status, 200);
      assert.equal(res.body.success, true);
      assert.equal(res.body.data.totalShipments, 31);
      assert.equal(res.body.data.statusBreakdown.Processing, 5);
      assert.equal(res.body.data.statusBreakdown.Dispatched, 5);
      assert.equal(res.body.data.statusBreakdown['In Transit'], 10);
      assert.equal(res.body.data.statusBreakdown.Delayed, 5);
      assert.equal(res.body.data.statusBreakdown.Missing, 2);
      assert.ok(res.body.data.statusBreakdown.Delivered >= 4);
      assert.ok(res.body.data.topCorridors.length >= 5);
      assert.ok(res.body.data.cityActivity.length >= 8);
      assert.ok(res.body.data.regionalDistribution.length >= 4);
      assert.ok(res.body.data.totalValueInr > 0);
      assert.ok(res.body.data.totalDistanceKm > 0);
    });

    it('GET /api/analytics/suppliers returns Performance and Reliability scorecard metrics', async () => {
      const res = await request(app).get('/api/analytics/suppliers');
      assert.equal(res.status, 200);
      assert.equal(res.body.success, true);
      assert.ok(Array.isArray(res.body.data.suppliers));
      assert.ok(res.body.data.suppliers.length >= 6);
      const first = res.body.data.suppliers[0];
      assert.ok(typeof first.performance.performanceScore === 'number');
      assert.ok(typeof first.performance.onTimeDeliveryRate === 'number');
      assert.ok(typeof first.reliability.reliabilityScore === 'number');
      assert.ok(first.reliability.trustTier);
      assert.ok(first.reliability.trustSummary);
    });

    it('GET /api/alerts returns delayed, missing, and high-risk alerts', async () => {
      const res = await request(app).get('/api/alerts');
      assert.equal(res.status, 200);
      assert.equal(res.body.success, true);
      assert.ok(res.body.data.length >= 4);
      assert.ok(res.body.meta.criticalCount >= 2);
    });

    it('DELETE /api/shipments/:id removes shipment and returns 404 on subsequent lookup', async () => {
      const delRes = await request(app).delete('/api/shipments/DM-SHP-2099');
      assert.equal(delRes.status, 200);
      assert.equal(delRes.body.success, true);

      const checkRes = await request(app).get('/api/shipments/DM-SHP-2099');
      assert.equal(checkRes.status, 404);
    });

    it('persists newly created shipments and tracking history across SQLite3 file reconnection', async () => {
      const fs = await import('node:fs');
      const os = await import('node:os');
      const path = await import('node:path');
      const tmpDb = path.join(os.tmpdir(), `chainsight-test-${Date.now()}.sqlite`);

      await disconnectDatabase();
      assert.equal(await connectDatabase(tmpDb), true);

      const createRes = await request(app)
        .post('/api/shipments')
        .send({
          shipmentId: 'DM-SHP-3050',
          productName: '24 lb Persistence Audit Paper',
          productCategory: 'Specialty Bond',
          quantity: 750,
          origin: 'Mumbai, Maharashtra (400001)',
          destination: 'Pune, Maharashtra (411001)',
          originCoordinates: { lat: 19.076, lng: 72.8777 },
          destinationCoordinates: { lat: 18.5204, lng: 73.8567 },
          supplierName: 'Western Paper Distributors',
          dispatchDate: new Date().toISOString(),
          estimatedDelivery: new Date(Date.now() + 5 * 3600 * 1000).toISOString(),
          status: 'In Transit',
          priority: 'High',
          delayRisk: 'Low',
        });
      assert.equal(createRes.status, 201);

      await disconnectDatabase();
      const restartedApp = createApp();
      assert.equal(await connectDatabase(tmpDb), true);

      const fetchAfterRestart = await request(restartedApp).get('/api/shipments/DM-SHP-3050');
      assert.equal(fetchAfterRestart.status, 200);
      assert.equal(fetchAfterRestart.body.data.shipmentId, 'DM-SHP-3050');
      assert.equal(fetchAfterRestart.body.data.productName, '24 lb Persistence Audit Paper');
      assert.ok(fetchAfterRestart.body.data.trackingHistory.length >= 2);

      // Idempotent seed check
      const run1 = await seedIndianDemoDataset();
      const run2 = await seedIndianDemoDataset();
      assert.equal(run1.insertedDemoRecords, 35);
      assert.equal(run2.insertedDemoRecords, 0);
      assert.equal(run2.preservedUserRecords, 1);

      await disconnectDatabase();
      fs.rmSync(tmpDb, { force: true });
      await connectDatabase(':memory:');
    });
  });
});
