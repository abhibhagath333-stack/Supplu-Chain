import crypto from 'node:crypto';
import type { Server as SocketIOServer } from 'socket.io';
import type { IShipment, ShipmentStatus } from '../models/Shipment.js';

export type ShipmentSocketEventName =
  | 'shipment:created'
  | 'shipment:updated'
  | 'shipment:statusChanged'
  | 'shipment:locationUpdated'
  | 'shipment:missing'
  | 'shipment:delayed'
  | 'shipment:deleted';

export interface ShipmentSocketPayload {
  eventId: string;
  eventType: ShipmentSocketEventName;
  timestamp: string;
  shipment: unknown;
  previousStatus?: ShipmentStatus;
  newStatus?: ShipmentStatus;
  source?: 'api' | 'simulator';
}

export interface SimulationStateSnapshot {
  running: boolean;
  shipmentId: string | null;
  stepIndex: number;
  totalSteps: number;
  lastEventAt: string | null;
  lastAction: string | null;
}

let stateProvider: (() => SimulationStateSnapshot) | null = null;

export function setSimulationStateProvider(provider: () => SimulationStateSnapshot): void {
  stateProvider = provider;
}

export function registerTrackingSocket(io: SocketIOServer): void {
  io.on('connection', (socket) => {
    console.log(`[CHAIN SIGHT] Socket client connected: ${socket.id}`);

    if (stateProvider) {
      socket.emit('simulation:state', stateProvider());
    }

    socket.on('disconnect', () => {
      console.log(`[CHAIN SIGHT] Socket client disconnected: ${socket.id}`);
    });
  });
}

export function emitShipmentEvent(
  io: SocketIOServer | undefined,
  eventType: ShipmentSocketEventName,
  shipment: IShipment | Record<string, unknown>,
  options?: {
    previousStatus?: ShipmentStatus;
    newStatus?: ShipmentStatus;
    source?: 'api' | 'simulator';
  }
): void {
  if (!io) return;

  const payload: ShipmentSocketPayload = {
    eventId: crypto.randomUUID(),
    eventType,
    timestamp: new Date().toISOString(),
    shipment,
    ...(options?.previousStatus ? { previousStatus: options.previousStatus } : {}),
    ...(options?.newStatus ? { newStatus: options.newStatus } : {}),
    source: options?.source || 'api',
  };

  io.emit(eventType, payload);
}

export function emitStatusLifecycleEvents(
  io: SocketIOServer | undefined,
  shipment: IShipment | Record<string, unknown>,
  previousStatus: ShipmentStatus,
  newStatus: ShipmentStatus,
  source: 'api' | 'simulator' = 'api'
): void {
  if (!io) return;

  emitShipmentEvent(io, 'shipment:statusChanged', shipment, {
    previousStatus,
    newStatus,
    source,
  });

  if (newStatus === 'Delayed') {
    emitShipmentEvent(io, 'shipment:delayed', shipment, {
      previousStatus,
      newStatus,
      source,
    });
  } else if (newStatus === 'Missing') {
    emitShipmentEvent(io, 'shipment:missing', shipment, {
      previousStatus,
      newStatus,
      source,
    });
  }

  emitShipmentEvent(io, 'shipment:updated', shipment, {
    previousStatus,
    newStatus,
    source,
  });
}

export type InventorySocketEventName =
  | 'inventory:updated'
  | 'inventory:alert'
  | 'inventory:received';

export interface InventorySocketPayload {
  eventId: string;
  eventType: InventorySocketEventName;
  timestamp: string;
  productId?: string;
  shipmentId?: string;
  summary?: unknown;
  source?: 'api' | 'shipment_sync' | 'simulator';
}

export function emitInventoryEvent(
  io: SocketIOServer | undefined,
  eventType: InventorySocketEventName,
  data: Omit<InventorySocketPayload, 'eventId' | 'eventType' | 'timestamp'>
): void {
  if (!io) return;

  const payload: InventorySocketPayload = {
    eventId: crypto.randomUUID(),
    eventType,
    timestamp: new Date().toISOString(),
    ...data,
  };

  io.emit(eventType, payload);
}

export function emitSimulationState(
  io: SocketIOServer | undefined,
  state: SimulationStateSnapshot
): void {
  if (!io) return;
  io.emit('simulation:state', state);
}
