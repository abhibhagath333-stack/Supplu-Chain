import type { DelayRiskLevel, QuantityUnit, ShipmentStatus } from '@/types/shipment';

export const INVENTORY_RISK_CATEGORIES = [
  'Healthy',
  'Low Stock',
  'At Risk',
  'Critical',
  'Stockout Predicted',
] as const;

export type InventoryRiskCategory = (typeof INVENTORY_RISK_CATEGORIES)[number];

export interface ConsumptionEntry {
  date: string;
  quantityUsed: number;
  notes?: string;
  source: 'historical' | 'adjustment' | 'demo_seed';
}

export interface LinkedShipmentSummary {
  shipmentId: string;
  status: ShipmentStatus;
  quantity: number;
  estimatedDelivery: string;
  actualDelivery: string | null;
  inventoryReceived: boolean;
  origin: string;
  destination: string;
  delayRisk: DelayRiskLevel;
}

export interface InventoryPredictionResult {
  availableStock: number;
  incomingStock: number;
  deliveredPendingConfirmationStock: number;
  expectedIncomingStock: number;
  delayedIncomingStock: number;
  missingExposureStock: number;
  effectiveDailyDemand: number;
  demandMethodology: string;
  daysRemaining: number | null;
  leadTimeDemand: number;
  reorderPoint: number;
  horizonDays: number;
  forecastDemand: number;
  projectedStock: number;
  projectedStockAtLeadTime: number;
  estimatedShortageDate: string | null;
  riskStatus: InventoryRiskCategory;
  riskReasons: string[];
  hasDelayedReplenishment: boolean;
  hasMissingReplenishment: boolean;
  hasPendingReceiptConfirmation: boolean;
}

export interface RestockRecommendationResult {
  needsReorder: boolean;
  targetStock: number;
  reorderPoint: number;
  recommendedReorderQty: number;
  estimatedReorderCostInr: number;
  recommendedReorderDate: string | null;
  preferredSupplier: string;
  isDemoSupplier: boolean;
  supplierLeadTimeDays: number;
  reviewPeriodDays: number;
  packSize: number;
  recommendedAction: string;
  explanation: string;
}

export interface InventoryItemRecord {
  _id?: string;
  productId: string;
  productName: string;
  sku: string;
  productCategory: string;
  quantityUnit: QuantityUnit;
  warehouse: string;
  city: string;
  state: string;
  country: string;
  pinCode: string;
  currentStock: number;
  reservedStock: number;
  incomingStock: number;
  availableStock: number;
  minimumThreshold: number;
  safetyStock: number;
  averageDailyDemand: number;
  demandSource: 'historical_consumption' | 'demo_assumption';
  supplierName: string;
  isDemoSupplier: boolean;
  supplierLeadTimeDays: number;
  reviewPeriodDays: number;
  packSize: number;
  unitCostInr: number;
  lastRestockedDate: string;
  expectedNextReplenishmentDate: string | null;
  consumptionHistory: ConsumptionEntry[];
  isDemo: boolean;
  datasetNamespace: string;
  linkedShipments: LinkedShipmentSummary[];
  prediction: InventoryPredictionResult;
  recommendation: RestockRecommendationResult;
  updatedAt?: string;
}

export interface PendingReceiptItem extends LinkedShipmentSummary {
  productId: string;
  productName: string;
  sku: string;
  warehouse: string;
  quantityUnit: QuantityUnit;
}

export interface InventoryOverviewData {
  totalProducts: number;
  totalAvailableInventory: number;
  totalAvailableValueInr: number;
  productsAtRisk: number;
  predictedStockouts: number;
  pendingReplenishmentValueInr: number;
  pendingIncomingValueInr: number;
  recommendedOrderValueInr: number;
  riskBreakdown: Record<InventoryRiskCategory, number>;
  stockComparisonChart: Array<{
    sku: string;
    product: string;
    city: string;
    availableStock: number;
    reorderPoint: number;
    safetyStock: number;
    incomingStock: number;
  }>;
  projectedConsumptionChart: Array<{
    day: string;
    projectedAvailable: number;
  }>;
  shortagePredictions: InventoryItemRecord[];
  restockRecommendations: InventoryItemRecord[];
  pendingReceipts: PendingReceiptItem[];
}

export interface AdjustStockPayload {
  adjustmentType: 'consume' | 'restock_manual' | 'reserve' | 'release_reserve' | 'audit_set';
  quantity: number;
  notes?: string;
}
