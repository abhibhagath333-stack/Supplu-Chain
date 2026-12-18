import express from 'express';
import cors from 'cors';
import type { Server as SocketIOServer } from 'socket.io';
import { env } from './config/env.js';
import { getDatabaseStatus } from './config/db.js';
import shipmentRoutes from './routes/shipmentRoutes.js';
import analyticsRoutes from './routes/analyticsRoutes.js';
import alertRoutes from './routes/alertRoutes.js';
import simulationRoutes from './routes/simulationRoutes.js';
import assistantRoutes from './routes/assistantRoutes.js';
import inventoryRoutes from './routes/inventoryRoutes.js';
import reportRoutes from './routes/reportRoutes.js';
import optimizerRoutes from './routes/optimizerRoutes.js';
import { notFoundHandler } from './middleware/notFound.js';
import { errorHandler } from './middleware/errorHandler.js';

export function isOriginAllowed(origin: string | undefined): boolean {
  if (!origin) return true;
  return env.allowedOrigins.includes(origin);
}

export function createApp() {
  const app = express();

  app.use(
    cors({
      origin(origin, callback) {
        if (isOriginAllowed(origin)) {
          callback(null, true);
        } else {
          callback(new Error(`Origin ${origin} is not permitted by CORS policy.`));
        }
      },
      credentials: true,
    })
  );
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (req, res) => {
    const db = getDatabaseStatus();
    const io = req.app.get('io') as SocketIOServer | undefined;
    const connectedClients = io ? io.engine.clientsCount : 0;

    res.status(200).json({
      success: true,
      service: 'CHAIN SIGHT Telemetry & Shipment API',
      timestamp: new Date().toISOString(),
      api: {
        status: 'online',
        port: env.port,
        uptimeSeconds: Math.round(process.uptime()),
      },
      database: db,
      socketIO: {
        status: io ? 'active' : 'not_initialized',
        connectedClients,
      },
    });
  });

  app.use('/api/shipments', shipmentRoutes);
  app.use('/api/analytics', analyticsRoutes);
  app.use('/api/alerts', alertRoutes);
  app.use('/api/simulation', simulationRoutes);
  app.use('/api/assistant', assistantRoutes);
  app.use('/api/inventory', inventoryRoutes);
  app.use('/api/reports', reportRoutes);
  app.use('/api/optimizer', optimizerRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
