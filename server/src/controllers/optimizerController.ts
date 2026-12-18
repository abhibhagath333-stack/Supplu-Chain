import type { NextFunction, Request, Response } from 'express';
import type { Server as SocketIOServer } from 'socket.io';
import { AppError } from '../middleware/validate.js';
import {
  applyRecommendedRoute,
  buildSmartOptimizerOverview,
  executeAutoReplenishment,
} from '../services/optimizerService.js';

function getIo(req: Request): SocketIOServer | undefined {
  return req.app.get('io') as SocketIOServer | undefined;
}

export async function getOptimizerOverview(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const shipmentId =
      typeof req.query.shipmentId === 'string' ? req.query.shipmentId : undefined;
    const data = await buildSmartOptimizerOverview(shipmentId);
    res.status(200).json({
      success: true,
      data,
    });
  } catch (error) {
    next(error);
  }
}

export async function runAutoReplenish(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const productIds = Array.isArray(req.body?.productIds)
      ? (req.body.productIds as string[])
      : undefined;

    const result = await executeAutoReplenishment(getIo(req), productIds);
    res.status(200).json({
      success: true,
      message:
        result.createdShipments.length > 0
          ? `Smart Warehouse dispatched ${result.createdShipments.length} optimal replenishment order(s).`
          : 'All critical inventory SKUs already have incoming replenishment shipments.',
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

export async function applyShipmentRouteOptimization(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const rawId = req.params.shipmentId;
    const shipmentId = Array.isArray(rawId) ? rawId[0] : rawId;
    if (!shipmentId) {
      throw new AppError(400, 'INVALID_ID', 'shipmentId is required.');
    }

    const result = await applyRecommendedRoute(shipmentId, getIo(req));
    res.status(200).json({
      success: true,
      message: `Applied ${result.recommendation.routeStrategy} to ${result.shipment.shipmentId}.`,
      data: result,
    });
  } catch (error) {
    next(error);
  }
}
