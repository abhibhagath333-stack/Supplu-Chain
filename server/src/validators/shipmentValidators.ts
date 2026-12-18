import { z } from 'zod';
import {
  DELAY_RISK_LEVELS,
  QUANTITY_UNITS,
  SHIPMENT_PRIORITIES,
  SHIPMENT_STATUSES,
} from '../models/Shipment.js';

export const coordinatesSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});

export const geoLocationDetailSchema = z.object({
  city: z.string().trim().min(1).max(100),
  state: z.string().trim().min(1).max(100),
  country: z.string().trim().min(1).max(80).default('India'),
  pinCode: z.string().trim().max(12).optional(),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});

export const trackingHistoryItemSchema = z.object({
  status: z.enum(SHIPMENT_STATUSES),
  location: z.string().trim().min(2).max(200),
  coordinates: coordinatesSchema.optional(),
  timestamp: z.coerce.date().optional(),
  notes: z.string().trim().max(500).optional(),
});

export const createShipmentSchema = z.object({
  shipmentId: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2,8}-[A-Z0-9-]+$/, 'shipmentId must look like DM-IN-1031')
    .optional(),
  productName: z.string().trim().min(2, 'productName must be at least 2 characters').max(200),
  productCategory: z.string().trim().min(2, 'productCategory is required').max(120),
  quantity: z.number().int('quantity must be a whole number').min(1, 'quantity must be >= 1'),
  quantityUnit: z.enum(QUANTITY_UNITS).default('Reams'),
  estimatedValueInr: z.number().min(0).default(75000),
  distanceKm: z.number().min(0).optional(),
  origin: z.string().trim().min(2, 'origin is required').max(200),
  destination: z.string().trim().min(2, 'destination is required').max(200),
  originCoordinates: coordinatesSchema,
  destinationCoordinates: coordinatesSchema,
  currentCoordinates: coordinatesSchema.optional(),
  originLocation: geoLocationDetailSchema.optional(),
  destinationLocation: geoLocationDetailSchema.optional(),
  currentLocation: geoLocationDetailSchema.optional(),
  supplierName: z.string().trim().min(2, 'supplierName is required').max(150),
  isDemoSupplier: z.boolean().optional(),
  isDemo: z.boolean().optional(),
  datasetNamespace: z.string().trim().max(60).optional(),
  isSimulatedGps: z.boolean().optional(),
  dispatchDate: z.coerce.date(),
  estimatedDelivery: z.coerce.date(),
  actualDelivery: z.coerce.date().nullable().optional(),
  status: z.enum(SHIPMENT_STATUSES).default('Processing'),
  priority: z.enum(SHIPMENT_PRIORITIES).default('Medium'),
  delayRisk: z.enum(DELAY_RISK_LEVELS).default('Low'),
  shipmentType: z.enum(['customer_delivery', 'replenishment']).optional(),
  targetInventoryProductId: z.string().trim().toUpperCase().nullable().optional(),
  targetWarehouse: z.string().trim().max(160).nullable().optional(),
  inventoryReceived: z.boolean().optional(),
  trackingHistory: z.array(trackingHistoryItemSchema).optional(),
});

export const updateShipmentSchema = createShipmentSchema
  .omit({ shipmentId: true })
  .partial()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one updatable field must be provided.',
  });

export const updateStatusSchema = z.object({
  status: z.enum(SHIPMENT_STATUSES),
  location: z.string().trim().min(2).max(200).optional(),
  currentCoordinates: coordinatesSchema.optional(),
  notes: z.string().trim().max(500).optional(),
  delayRisk: z.enum(DELAY_RISK_LEVELS).optional(),
  receiverName: z.string().trim().max(150).optional(),
  receiverContact: z.string().trim().max(80).optional(),
  receiverNotes: z.string().trim().max(300).optional(),
});

export const updateLocationSchema = z.object({
  location: z.string().trim().min(2).max(200),
  currentCoordinates: coordinatesSchema,
  notes: z.string().trim().max(500).optional(),
});

export const listShipmentsQuerySchema = z.object({
  search: z.string().trim().optional(),
  status: z.enum(['All', ...SHIPMENT_STATUSES]).optional(),
  priority: z.enum(['All', ...SHIPMENT_PRIORITIES]).optional(),
  delayRisk: z.enum(['All', ...DELAY_RISK_LEVELS]).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
  sortBy: z
    .enum([
      'createdAt',
      'dispatchDate',
      'estimatedDelivery',
      'quantity',
      'shipmentId',
      'estimatedValueInr',
      'distanceKm',
    ])
    .default('createdAt'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
});

export type CreateShipmentInput = z.infer<typeof createShipmentSchema>;
export type UpdateShipmentInput = z.infer<typeof updateShipmentSchema>;
export type UpdateStatusInput = z.infer<typeof updateStatusSchema>;
export type UpdateLocationInput = z.infer<typeof updateLocationSchema>;
export type ListShipmentsQuery = z.infer<typeof listShipmentsQuerySchema>;
