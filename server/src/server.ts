import http from 'node:http';
import { Server as SocketIOServer } from 'socket.io';
import { createApp, isOriginAllowed } from './app.js';
import { connectDatabase, disconnectDatabase } from './config/db.js';
import { env } from './config/env.js';
import { InventoryItemModel } from './models/InventoryItem.js';
import { ShipmentModel } from './models/Shipment.js';
import { seedIndianDemoDataset } from './seed/runSeed.js';
import { registerTrackingSocket } from './sockets/trackingSocket.js';

async function startServer(): Promise<void> {
  const app = createApp();
  const httpServer = http.createServer(app);

  const io = new SocketIOServer(httpServer, {
    cors: {
      origin(origin, callback) {
        if (isOriginAllowed(origin)) {
          callback(null, true);
        } else {
          callback(new Error(`Socket.IO origin ${origin} blocked by CORS`), false);
        }
      },
      methods: ['GET', 'POST', 'PATCH', 'DELETE'],
      credentials: true,
    },
  });

  app.set('io', io);
  registerTrackingSocket(io);

  const connected = await connectDatabase();
  if (connected) {
    const [shipmentCount, inventoryItems] = await Promise.all([
      ShipmentModel.count(),
      InventoryItemModel.findAll(),
    ]);
    if (shipmentCount === 0 && inventoryItems.length === 0) {
      const summary = await seedIndianDemoDataset();
      console.log(
        `[CHAIN SIGHT] Initialized empty SQLite3 store with ${summary.insertedDemoRecords} shipments and ${summary.insertedInventoryRecords} inventory items.`
      );
    }
  }

  httpServer.listen(env.port, () => {
    console.log(`[CHAIN SIGHT] Backend API + Socket.IO listening on http://localhost:${env.port}`);
    console.log(`[CHAIN SIGHT] Allowed CORS origins: ${env.allowedOrigins.join(', ')}`);
  });

  const shutdown = () => {
    io.close();
    httpServer.close(() => {
      void disconnectDatabase().finally(() => process.exit(0));
    });
    setTimeout(() => process.exit(0), 500).unref();
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

startServer();
