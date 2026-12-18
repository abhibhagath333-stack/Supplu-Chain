import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { Server as SocketIOServer } from 'socket.io';
import { io as ioClient, type Socket } from 'socket.io-client';
import { createApp } from '../src/app.js';
import { connectDatabase, disconnectDatabase } from '../src/config/db.js';
import { InventoryItemModel } from '../src/models/InventoryItem.js';
import { ReplenishmentRecordModel } from '../src/models/ReplenishmentRecord.js';
import { ShipmentModel } from '../src/models/Shipment.js';
import { seedIndianDemoDataset } from '../src/seed/runSeed.js';
import { registerTrackingSocket, type InventorySocketPayload } from '../src/sockets/trackingSocket.js';

function waitForEvent<T>(socket: Socket, event: string, timeoutMs = 4000): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`Timed out waiting for socket event "${event}"`));
    }, timeoutMs);
    socket.once(event, (payload: T) => {
      clearTimeout(timer);
      resolve(payload);
    });
  });
}

describe('CHAIN SIGHT Checkpoint 2 — Inventory Predictor & Shipment Integration (SQLite3)', () => {
  const app = createApp();
  let httpServer: http.Server;
  let io: SocketIOServer;
  let baseUrl = '';
  let socketClient: Socket;
  const tmpDbPath = path.join(os.tmpdir(), `chainsight-inv-${Date.now()}.sqlite`);

  before(async () => {
    await connectDatabase(tmpDbPath);

    await Promise.all([
      ShipmentModel.deleteAll(),
      InventoryItemModel.deleteAll(),
      ReplenishmentRecordModel.deleteAll(),
    ]);
    await seedIndianDemoDataset();

    httpServer = http.createServer(app);
    io = new SocketIOServer(httpServer, { cors: { origin: '*' } });
    app.set('io', io);
    registerTrackingSocket(io);

    await new Promise<void>((resolve) => {
      httpServer.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = httpServer.address();
    const port = typeof addr === 'object' && addr ? addr.port : 5066;
    baseUrl = `http://127.0.0.1:${port}`;

    socketClient = ioClient(baseUrl, { transports: ['websocket'] });
    await new Promise<void>((resolve) => socketClient.on('connect', () => resolve()));
  });

  after(async () => {
    socketClient?.disconnect();
    io?.close();
    httpServer?.close();
    await disconnectDatabase();
    fs.rmSync(tmpDbPath, { force: true });
  });

  it('TEST 1: Healthy inventory shows Healthy when available stock exceeds ROP & horizon', async () => {
    const res = await request(baseUrl).get('/api/inventory/INV-BLR-A4-01');
    assert.equal(res.status, 200);
    assert.equal(res.body.data.availableStock, 3800);
    assert.equal(res.body.data.prediction.riskStatus, 'Healthy');
    assert.equal(res.body.data.recommendation.needsReorder, false);
  });

  it('TEST 2: Low inventory approaching ROP shows Low Stock', async () => {
    const res = await request(baseUrl).get('/api/inventory/INV-DEL-NB-04');
    assert.equal(res.status, 200);
    assert.equal(res.body.data.availableStock, 36);
    assert.equal(res.body.data.prediction.riskStatus, 'Low Stock');
  });

  it('TEST 3 & TEST 4: Predicted shortage and restock recommendation with INR cost', async () => {
    const res = await request(baseUrl).get('/api/inventory/INV-NAG-A3-10');
    assert.equal(res.status, 200);
    const item = res.body.data;
    assert.equal(item.availableStock, 70);
    assert.equal(item.prediction.riskStatus, 'Stockout Predicted');
    assert.ok(item.prediction.daysRemaining < item.supplierLeadTimeDays);
    assert.equal(item.recommendation.needsReorder, true);
    assert.ok(item.recommendation.recommendedReorderQty > 0);
    assert.equal(item.recommendation.recommendedReorderQty % item.packSize, 0);
    assert.equal(
      item.recommendation.estimatedReorderCostInr,
      item.recommendation.recommendedReorderQty * item.unitCostInr
    );
  });

  it('TEST 5: Incoming shipment improves projected stock without increasing available stock', async () => {
    const before = await request(baseUrl).get('/api/inventory/INV-BLR-A4-01');
    const initialAvail = before.body.data.availableStock;
    const initialProjected = before.body.data.prediction.projectedStock;

    const invEventPromise = waitForEvent<InventorySocketPayload>(socketClient, 'inventory:updated');

    const orderRes = await request(baseUrl)
      .post('/api/inventory/replenishments')
      .send({ productId: 'INV-BLR-A4-01', orderedQuantity: 500, originCityKey: 'chennai' });
    assert.equal(orderRes.status, 201);

    const ev = await invEventPromise;
    assert.equal(ev.productId, 'INV-BLR-A4-01');

    const afterRes = await request(baseUrl).get('/api/inventory/INV-BLR-A4-01');
    assert.equal(afterRes.body.data.availableStock, initialAvail);
    assert.equal(afterRes.body.data.incomingStock, 500);
    assert.equal(afterRes.body.data.prediction.projectedStock, initialProjected + 500);
  });

  it('TEST 6: Delayed shipment updates expected replenishment and triggers inventory risk/alert', async () => {
    const res = await request(baseUrl).get('/api/inventory/INV-CHE-BP-06');
    assert.equal(res.status, 200);
    assert.equal(res.body.data.prediction.hasDelayedReplenishment, true);
    assert.equal(res.body.data.prediction.riskStatus, 'At Risk');

    const alertPromise = waitForEvent<InventorySocketPayload>(socketClient, 'inventory:alert');
    const delayRes = await request(baseUrl)
      .patch('/api/shipments/DM-IN-2001/status')
      .send({ status: 'Delayed', location: 'Gurugram Checkpost', notes: 'NH-48 hold' });
    assert.equal(delayRes.status, 200);

    const alertEv = await alertPromise;
    assert.equal(alertEv.productId, 'INV-JAI-BP-11');
  });

  it('TEST 7: Missing shipment triggers inventory exposure warning and excludes from reliable incoming', async () => {
    const res = await request(baseUrl).get('/api/inventory/INV-KOL-A4-09');
    assert.equal(res.status, 200);
    assert.equal(res.body.data.prediction.hasMissingReplenishment, true);
    assert.equal(res.body.data.prediction.missingExposureStock, 1600);
    assert.equal(res.body.data.incomingStock, 0);
    assert.ok(['At Risk', 'Critical', 'Stockout Predicted'].includes(res.body.data.prediction.riskStatus));
  });

  it('TEST 8: Delivered shipment increases physical stock ONLY after receiving confirmation, exactly once', async () => {
    const before = await request(baseUrl).get('/api/inventory/INV-KOC-TH-07');
    assert.equal(before.body.data.currentStock, 210);
    assert.equal(before.body.data.availableStock, 180);
    assert.equal(before.body.data.prediction.deliveredPendingConfirmationStock, 450);

    const recPromise = waitForEvent<InventorySocketPayload>(socketClient, 'inventory:received');
    const confirmRes = await request(baseUrl)
      .post('/api/inventory/replenishments/confirm-receipt')
      .send({ shipmentId: 'DM-IN-2004', receivedBy: 'Kochi Warehouse Lead' });
    assert.equal(confirmRes.status, 200);

    const recEv = await recPromise;
    assert.equal(recEv.productId, 'INV-KOC-TH-07');

    const after = await request(baseUrl).get('/api/inventory/INV-KOC-TH-07');
    assert.equal(after.body.data.currentStock, 660);
    assert.equal(after.body.data.availableStock, 630);
    assert.equal(after.body.data.prediction.deliveredPendingConfirmationStock, 0);

    const dupRes = await request(baseUrl)
      .post('/api/inventory/replenishments/confirm-receipt')
      .send({ shipmentId: 'DM-IN-2004', receivedBy: 'Retry Bot' });
    assert.equal(dupRes.status, 409);
    assert.equal(dupRes.body.error.code, 'DUPLICATE_RECEIPT');

    const afterDup = await request(baseUrl).get('/api/inventory/INV-KOC-TH-07');
    assert.equal(afterDup.body.data.currentStock, 660);
  });

  it('rejects negative or over-available stock adjustments and updates demand on consumption', async () => {
    const badRes = await request(baseUrl)
      .post('/api/inventory/INV-NAG-A3-10/adjust')
      .send({ adjustmentType: 'consume', quantity: 9999 });
    assert.equal(badRes.status, 400);
    assert.equal(badRes.body.error.code, 'INSUFFICIENT_AVAILABLE_STOCK');

    const okConsume = await request(baseUrl)
      .post('/api/inventory/INV-MUM-PO-02/adjust')
      .send({ adjustmentType: 'consume', quantity: 20, notes: 'Daily dispatch batch' });
    assert.equal(okConsume.status, 200);
    assert.equal(okConsume.body.data.currentStock, 960);
  });

  it('TEST 9: Persists inventory, consumption, and restock recommendations across server/SQLite3 restart', async () => {
    await disconnectDatabase();
    const restartedApp = createApp();
    await connectDatabase(tmpDbPath);

    const overviewRes = await request(restartedApp).get('/api/inventory/overview');
    assert.equal(overviewRes.status, 200);
    assert.equal(overviewRes.body.data.totalProducts, 12);

    const kochiAfterRestart = await request(restartedApp).get('/api/inventory/INV-KOC-TH-07');
    assert.equal(kochiAfterRestart.status, 200);
    assert.equal(kochiAfterRestart.body.data.currentStock, 660);
  });

  it('TEST 10: Reports API stores delivered (time, address, receiver) and awaiting receipt reports and transitions them on confirmation', async () => {
    const deliverRes = await request(baseUrl)
      .patch('/api/shipments/DM-IN-2005/status')
      .send({
        status: 'Delivered',
        location: 'Pune Chakan Industrial Hub — Gate Bay 4, Pune 411001',
        notes: 'Arrived at Pune warehouse dock.',
        receiverName: 'Vikram Kulkarni',
        receiverContact: '+91-98220-55410',
      });
    assert.equal(deliverRes.status, 200);
    assert.ok(deliverRes.body.deliveryReport);
    assert.equal(deliverRes.body.deliveryReport.payload.receiverName, 'Vikram Kulkarni');
    assert.equal(deliverRes.body.deliveryReport.payload.receiverContact, '+91-98220-55410');
    assert.ok(deliverRes.body.deliveryReport.payload.deliveredAt);
    assert.ok(deliverRes.body.deliveryReport.payload.deliveryAddress.includes('Pune Chakan'));

    const reportsRes = await request(baseUrl).get('/api/reports');
    assert.equal(reportsRes.status, 200);
    assert.equal(reportsRes.body.success, true);
    assert.ok(reportsRes.body.summary.awaitingReceiptCount >= 1);
    assert.ok(reportsRes.body.summary.deliveryPodCount >= 1);

    const pendingReport = reportsRes.body.data.find(
      (r: { shipmentId: string; reportType: string }) =>
        r.shipmentId === 'DM-IN-2005' && r.reportType === 'awaiting_receipt'
    );
    assert.ok(pendingReport, 'Expected DM-IN-2005 awaiting_receipt report in /api/reports');
    assert.equal(pendingReport.status, 'Pending Confirmation');

    const confirmRes = await request(baseUrl)
      .post('/api/inventory/replenishments/confirm-receipt')
      .send({
        shipmentId: 'DM-IN-2005',
        receivedBy: 'Vikram Kulkarni',
        receiverContact: '+91-98220-55410',
        deliveryAddress: 'Pune Chakan Industrial Hub — Gate Bay 4',
      });
    assert.equal(confirmRes.status, 200);

    const afterConfirm = await request(baseUrl).get('/api/reports');
    assert.equal(afterConfirm.status, 200);
    const confirmedReport = afterConfirm.body.data.find(
      (r: { shipmentId: string; reportType: string }) =>
        r.shipmentId === 'DM-IN-2005' && r.reportType === 'confirmed_receipt'
    );
    assert.ok(confirmedReport, 'Expected DM-IN-2005 to move to confirmed_receipt');
    assert.equal(confirmedReport.status, 'Confirmed');
    assert.equal(confirmedReport.payload.receiverName, 'Vikram Kulkarni');
    assert.equal(confirmedReport.payload.receiverContact, '+91-98220-55410');
    assert.ok(confirmedReport.payload.deliveredAt);
    assert.ok(confirmedReport.payload.deliveryAddress);
  });

  it('TEST 11: Smart Warehouse & Route Optimizer APIs monitor stock, auto-replenish, and recommend routes', async () => {
    const optRes = await request(baseUrl).get('/api/optimizer/overview');
    assert.equal(optRes.status, 200);
    assert.equal(optRes.body.success, true);
    assert.ok(optRes.body.data.smartWarehouse.totalSkusMonitored >= 12);
    assert.ok(optRes.body.data.routeOptimizer.recommendations.length >= 1);

    const autoRes = await request(baseUrl).post('/api/optimizer/auto-replenish').send({});
    assert.equal(autoRes.status, 200);
    assert.equal(autoRes.body.success, true);

    const firstRec = optRes.body.data.routeOptimizer.recommendations[0];
    const applyRes = await request(baseUrl)
      .post(`/api/optimizer/routes/${firstRec.shipmentId}/apply`)
      .send();
    assert.equal(applyRes.status, 200);
    assert.equal(applyRes.body.success, true);
    assert.ok(applyRes.body.data.reportId);
  });
});
