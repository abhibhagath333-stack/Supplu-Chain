import http from 'node:http';
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { Server as SocketIOServer } from 'socket.io';
import { io as ioClient, type Socket } from 'socket.io-client';
import { createApp } from '../src/app.js';
import { connectDatabase, disconnectDatabase } from '../src/config/db.js';
import { ShipmentModel } from '../src/models/Shipment.js';
import { seedShipmentsData } from '../src/seed/seedShipments.js';
import {
  registerTrackingSocket,
  type ShipmentSocketPayload,
} from '../src/sockets/trackingSocket.js';
import { simulationService } from '../src/services/simulationService.js';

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

describe('CHAIN SIGHT Real-Time Socket.IO & Simulator (SQLite3)', () => {
  const app = createApp();
  let httpServer: http.Server;
  let io: SocketIOServer;
  let baseUrl = '';
  let clientA: Socket;
  let clientB: Socket;

  before(async () => {
    await connectDatabase(':memory:');
    await ShipmentModel.deleteAll();
    await ShipmentModel.insertMany(seedShipmentsData);

    httpServer = http.createServer(app);
    io = new SocketIOServer(httpServer, { cors: { origin: '*' } });
    app.set('io', io);
    registerTrackingSocket(io);

    await new Promise<void>((resolve) => {
      httpServer.listen(0, '127.0.0.1', () => resolve());
    });

    const addr = httpServer.address();
    const port = typeof addr === 'object' && addr ? addr.port : 5055;
    baseUrl = `http://127.0.0.1:${port}`;

    clientA = ioClient(baseUrl, { transports: ['websocket'] });
    clientB = ioClient(baseUrl, { transports: ['websocket'] });

    await Promise.all([
      new Promise<void>((resolve) => clientA.on('connect', () => resolve())),
      new Promise<void>((resolve) => clientB.on('connect', () => resolve())),
    ]);
  });

  after(async () => {
    simulationService.stop(io);
    clientA?.disconnect();
    clientB?.disconnect();
    io?.close();
    httpServer?.close();
    await disconnectDatabase();
  });

  it('broadcasts shipment:created, shipment:delayed, shipment:missing, and shipment:locationUpdated to two clients', async () => {
    const createdPromiseA = waitForEvent<ShipmentSocketPayload>(clientA, 'shipment:created');
    const createdPromiseB = waitForEvent<ShipmentSocketPayload>(clientB, 'shipment:created');

    const createRes = await request(baseUrl)
      .post('/api/shipments')
      .send({
        shipmentId: 'DM-SHP-8801',
        productName: '20 lb Socket Test Bond',
        productCategory: 'Copy Paper',
        quantity: 900,
        origin: 'Bengaluru, Karnataka (560001)',
        destination: 'Mumbai, Maharashtra (400001)',
        originCoordinates: { lat: 12.9716, lng: 77.5946 },
        destinationCoordinates: { lat: 19.076, lng: 72.8777 },
        supplierName: 'Southern Office Supplies',
        dispatchDate: new Date().toISOString(),
        estimatedDelivery: new Date(Date.now() + 3 * 3600 * 1000).toISOString(),
        status: 'In Transit',
        priority: 'High',
        delayRisk: 'Low',
      });
    assert.equal(createRes.status, 201);

    const [evCreateA, evCreateB] = await Promise.all([createdPromiseA, createdPromiseB]);
    assert.equal(evCreateA.eventId, evCreateB.eventId);
    assert.equal((evCreateA.shipment as { shipmentId: string }).shipmentId, 'DM-SHP-8801');

    const locPromiseA = waitForEvent<ShipmentSocketPayload>(clientA, 'shipment:locationUpdated');
    const locPromiseB = waitForEvent<ShipmentSocketPayload>(clientB, 'shipment:locationUpdated');

    const locRes = await request(baseUrl)
      .patch('/api/shipments/DM-SHP-8801/location')
      .send({
        location: 'Pune Expressway Relay',
        currentCoordinates: { lat: 18.5204, lng: 73.8567 },
        notes: 'Passed Pune milepost.',
      });
    assert.equal(locRes.status, 200);

    const [evLocA, evLocB] = await Promise.all([locPromiseA, locPromiseB]);
    assert.equal(evLocA.eventId, evLocB.eventId);

    const delayPromiseA = waitForEvent<ShipmentSocketPayload>(clientA, 'shipment:delayed');
    const statusPromiseB = waitForEvent<ShipmentSocketPayload>(clientB, 'shipment:statusChanged');

    const delayRes = await request(baseUrl)
      .patch('/api/shipments/DM-SHP-8801/status')
      .send({ status: 'Delayed', location: 'Satara Bypass', notes: 'Highway work' });
    assert.equal(delayRes.status, 200);

    const [evDelayA, evStatusB] = await Promise.all([delayPromiseA, statusPromiseB]);
    assert.equal(evDelayA.newStatus, 'Delayed');
    assert.equal(evStatusB.newStatus, 'Delayed');

    const missingPromiseA = waitForEvent<ShipmentSocketPayload>(clientA, 'shipment:missing');
    const missingPromiseB = waitForEvent<ShipmentSocketPayload>(clientB, 'shipment:missing');

    const missingRes = await request(baseUrl)
      .patch('/api/shipments/DM-SHP-8801/status')
      .send({ status: 'Missing', location: 'Unknown', notes: 'Transponder lost' });
    assert.equal(missingRes.status, 200);

    const [evMissingA, evMissingB] = await Promise.all([missingPromiseA, missingPromiseB]);
    assert.equal(evMissingA.eventId, evMissingB.eventId);
  });

  it('POST /api/simulation/start persists steps to SQLite3 and broadcasts via Socket.IO', async () => {
    const simLocPromiseA = waitForEvent<ShipmentSocketPayload>(
      clientA,
      'shipment:locationUpdated',
      5000
    );
    const simLocPromiseB = waitForEvent<ShipmentSocketPayload>(
      clientB,
      'shipment:locationUpdated',
      5000
    );

    const startRes = await request(baseUrl)
      .post('/api/simulation/start')
      .send({ shipmentId: 'DM-IN-1011' });
    assert.equal(startRes.status, 200);
    assert.equal(startRes.body.data.running, true);
    assert.equal(startRes.body.data.shipmentId, 'DM-IN-1011');

    const [evA, evB] = await Promise.all([simLocPromiseA, simLocPromiseB]);
    assert.equal(evA.source, 'simulator');
    assert.equal(evA.eventId, evB.eventId);

    const persisted = await ShipmentModel.findByIdentifier({ shipmentId: 'DM-IN-1011' });
    assert.ok(persisted);
    assert.ok(persisted.trackingHistory.length >= 4);

    const stopRes = await request(baseUrl).post('/api/simulation/stop');
    assert.equal(stopRes.status, 200);
    assert.equal(stopRes.body.data.running, false);
  });
});
