import { AppError } from '../middleware/validate.js';
import type { ShipmentStatus } from '../models/Shipment.js';

export const ALLOWED_STATUS_TRANSITIONS: Record<ShipmentStatus, readonly ShipmentStatus[]> = {
  Processing: ['Dispatched', 'Delayed', 'Missing'],
  Dispatched: ['In Transit', 'Delayed', 'Delivered', 'Missing'],
  'In Transit': ['Delayed', 'Delivered', 'Missing'],
  Delayed: ['In Transit', 'Delivered', 'Missing'],
  Missing: ['In Transit', 'Delayed', 'Delivered'],
  Delivered: [],
};

export function assertValidStatusTransition(
  currentStatus: ShipmentStatus,
  nextStatus: ShipmentStatus
): void {
  if (currentStatus === nextStatus) {
    throw new AppError(
      400,
      'DUPLICATE_STATUS_TRANSITION',
      `Shipment is already in status "${currentStatus}". Choose a different target status.`
    );
  }

  const allowed = ALLOWED_STATUS_TRANSITIONS[currentStatus] || [];
  if (!allowed.includes(nextStatus)) {
    throw new AppError(
      400,
      'INVALID_STATUS_TRANSITION',
      `Invalid status transition from "${currentStatus}" to "${nextStatus}". ${
        allowed.length > 0
          ? `Allowed transitions: ${allowed.join(', ')}.`
          : `"${currentStatus}" is a terminal status.`
      }`
    );
  }
}
