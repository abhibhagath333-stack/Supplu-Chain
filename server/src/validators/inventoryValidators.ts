import { z } from 'zod';
import { INVENTORY_RISK_CATEGORIES } from '../models/InventoryItem.js';
import { QUANTITY_UNITS } from '../models/Shipment.js';

export const listInventoryQuerySchema = z.object({
  search: z.string().trim().optional(),
  riskStatus: z.enum(['All', ...INVENTORY_RISK_CATEGORIES]).optional(),
  warehouse: z.string().trim().optional(),
  reviewPeriodDays: z.coerce.number().int().min(1).max(90).optional(),
  sortBy: z
    .enum([
      'productId',
      'productName',
      'availableStock',
      'daysRemaining',
      'averageDailyDemand',
      'reorderPoint',
      'riskStatus',
    ])
    .default('daysRemaining'),
  sortOrder: z.enum(['asc', 'desc']).default('asc'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const createInventorySchema = z
  .object({
    productId: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^INV-[A-Z0-9-]+$/, 'productId must look like INV-BLR-A4-01')
      .optional(),
    productName: z.string().trim().min(2).max(200),
    sku: z.string().trim().toUpperCase().min(3).max(60),
    productCategory: z.string().trim().min(2).max(120),
    quantityUnit: z.enum(QUANTITY_UNITS).default('Reams'),
    warehouse: z.string().trim().min(2).max(160),
    city: z.string().trim().min(2).max(100),
    state: z.string().trim().min(2).max(100),
    country: z.string().trim().default('India'),
    pinCode: z.string().trim().min(4).max(12),
    currentStock: z.number().int().min(0, 'currentStock cannot be negative'),
    reservedStock: z.number().int().min(0, 'reservedStock cannot be negative').default(0),
    minimumThreshold: z.number().int().min(0),
    safetyStock: z.number().int().min(0),
    averageDailyDemand: z.number().min(0),
    demandSource: z.enum(['historical_consumption', 'demo_assumption']).default('demo_assumption'),
    supplierName: z.string().trim().min(2).max(150),
    isDemoSupplier: z.boolean().default(true),
    supplierLeadTimeDays: z.number().int().min(1).max(60),
    reviewPeriodDays: z.number().int().min(1).max(90).default(14),
    packSize: z.number().int().min(1).default(50),
    unitCostInr: z.number().min(0),
  })
  .refine((d) => d.reservedStock <= d.currentStock, {
    message: 'reservedStock cannot exceed currentStock.',
    path: ['reservedStock'],
  });

export const updateInventorySchema = z
  .object({
    productName: z.string().trim().min(2).max(200).optional(),
    minimumThreshold: z.number().int().min(0).optional(),
    safetyStock: z.number().int().min(0).optional(),
    averageDailyDemand: z.number().min(0).optional(),
    supplierName: z.string().trim().min(2).max(150).optional(),
    supplierLeadTimeDays: z.number().int().min(1).max(60).optional(),
    reviewPeriodDays: z.number().int().min(1).max(90).optional(),
    packSize: z.number().int().min(1).optional(),
    unitCostInr: z.number().min(0).optional(),
    reservedStock: z.number().int().min(0).optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one updatable field must be provided.',
  });

export const adjustStockSchema = z.object({
  adjustmentType: z.enum(['consume', 'restock_manual', 'reserve', 'release_reserve', 'audit_set']),
  quantity: z.number().int().min(0, 'Quantity must be >= 0'),
  notes: z.string().trim().max(300).optional(),
});

export const createReplenishmentOrderSchema = z.object({
  productId: z.string().trim().toUpperCase().min(3),
  orderedQuantity: z.number().int().min(1).optional(),
  originCityKey: z.string().trim().optional(),
  notes: z.string().trim().max(300).optional(),
});

export const confirmReceiptSchema = z.object({
  shipmentId: z.string().trim().toUpperCase().min(3),
  receivedBy: z.string().trim().min(2).max(120).default('Warehouse Receiving Desk'),
  receiverContact: z.string().trim().max(80).optional(),
  receiverNotes: z.string().trim().max(300).optional(),
  deliveryAddress: z.string().trim().max(240).optional(),
});

export type ListInventoryQuery = z.infer<typeof listInventoryQuerySchema>;
export type CreateInventoryInput = z.infer<typeof createInventorySchema>;
export type UpdateInventoryInput = z.infer<typeof updateInventorySchema>;
export type AdjustStockInput = z.infer<typeof adjustStockSchema>;
export type CreateReplenishmentOrderInput = z.infer<typeof createReplenishmentOrderSchema>;
export type ConfirmReceiptInput = z.infer<typeof confirmReceiptSchema>;
