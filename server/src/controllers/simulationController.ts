import type { NextFunction, Request, Response } from 'express';
import type { Server as SocketIOServer } from 'socket.io';
import { simulationService } from '../services/simulationService.js';

export function getSimulationStatus(_req: Request, res: Response): void {
  res.status(200).json({
    success: true,
    data: simulationService.getStatus(),
  });
}

export async function startSimulation(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const io = req.app.get('io') as SocketIOServer | undefined;
    const shipmentId =
      typeof req.body?.shipmentId === 'string' ? req.body.shipmentId : undefined;
    const state = await simulationService.start(io, shipmentId);

    res.status(200).json({
      success: true,
      message: `Live simulation started for shipment ${state.shipmentId}.`,
      data: state,
    });
  } catch (error) {
    next(error);
  }
}

export function stopSimulation(req: Request, res: Response): void {
  const io = req.app.get('io') as SocketIOServer | undefined;
  const state = simulationService.stop(io);

  res.status(200).json({
    success: true,
    message: 'Live simulation stopped.',
    data: state,
  });
}
