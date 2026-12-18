import type {
  IInventoryItem,
  InventoryRiskCategory,
} from '../models/InventoryItem.js';
import type { IShipment, QuantityUnit } from '../models/Shipment.js';

export interface LinkedShipmentSummary {
  shipmentId: string;
  status: IShipment['status'];
  quantity: number;
  estimatedDelivery: string;
  actualDelivery: string | null;
  inventoryReceived: boolean;
  origin: string;
  destination: string;
  delayRisk: IShipment['delayRisk'];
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

export interface EnrichedInventoryItem {
  _id?: unknown;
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
  demandSource: IInventoryItem['demandSource'];
  supplierName: string;
  isDemoSupplier: boolean;
  supplierLeadTimeDays: number;
  reviewPeriodDays: number;
  packSize: number;
  unitCostInr: number;
  lastRestockedDate: string;
  expectedNextReplenishmentDate: string | null;
  consumptionHistory: IInventoryItem['consumptionHistory'];
  isDemo: boolean;
  datasetNamespace: string;
  linkedShipments: LinkedShipmentSummary[];
  prediction: InventoryPredictionResult;
  recommendation: RestockRecommendationResult;
  updatedAt?: string;
}

export interface InventorySliceInput {
  _id?: unknown;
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
  minimumThreshold: number;
  safetyStock: number;
  averageDailyDemand: number;
  demandSource: IInventoryItem['demandSource'];
  supplierName: string;
  isDemoSupplier: boolean;
  supplierLeadTimeDays: number;
  reviewPeriodDays: number;
  packSize: number;
  unitCostInr: number;
  lastRestockedDate: Date | string;
  expectedNextReplenishmentDate: Date | string | null;
  consumptionHistory?: IInventoryItem['consumptionHistory'];
  isDemo: boolean;
  datasetNamespace: string;
  updatedAt?: Date | string;
}

export function estimateDailyDemand(item: InventorySliceInput): {
  effectiveDailyDemand: number;
  demandMethodology: string;
} {
  const history = item.consumptionHistory || [];
  if (history.length >= 3) {
    const recent = history.slice(-14);
    const avg =
      recent.reduce((sum, entry) => sum + Math.max(0, entry.quantityUsed), 0) /
      recent.length;
    const rounded = Number(avg.toFixed(1));
    return {
      effectiveDailyDemand: rounded,
      demandMethodology:
        item.demandSource === 'demo_assumption'
          ? `DEMO ASSUMPTION: Mean of ${recent.length} seeded daily consumption entries (${rounded} ${item.quantityUnit}/day)`
          : `Historical mean across ${recent.length} consumption log entries (${rounded} ${item.quantityUnit}/day)`,
    };
  }

  return {
    effectiveDailyDemand: Number(Math.max(0, item.averageDailyDemand).toFixed(1)),
    demandMethodology:
      item.demandSource === 'demo_assumption'
        ? `DEMO ASSUMPTION: Baseline demand estimate (${item.averageDailyDemand} ${item.quantityUnit}/day)`
        : `Configured baseline daily demand (${item.averageDailyDemand} ${item.quantityUnit}/day)`,
  };
}

export function evaluateInventoryItem(
  item: InventorySliceInput,
  linkedShipmentsRaw: Array<Pick<
    IShipment,
    | 'shipmentId'
    | 'status'
    | 'quantity'
    | 'estimatedDelivery'
    | 'actualDelivery'
    | 'inventoryReceived'
    | 'origin'
    | 'destination'
    | 'delayRisk'
  >>,
  options?: { reviewPeriodDaysOverride?: number; now?: Date }
): EnrichedInventoryItem {
  const now = options?.now ?? new Date();
  const reviewPeriodDays = options?.reviewPeriodDaysOverride ?? item.reviewPeriodDays ?? 14;
  const packSize = Math.max(1, item.packSize || 1);

  const availableStock = Math.max(0, item.currentStock - item.reservedStock);
  const { effectiveDailyDemand, demandMethodology } = estimateDailyDemand(item);

  // Separate incoming stocks by shipment lifecycle state
  let incomingActiveStock = 0;
  let deliveredPendingConfirmationStock = 0;
  let delayedIncomingStock = 0;
  let missingExposureStock = 0;
  let earliestActiveEta: Date | null = null;
  let hasDelayedReplenishment = false;
  let hasMissingReplenishment = false;

  const linkedShipments: LinkedShipmentSummary[] = linkedShipmentsRaw.map((s) => {
    const received = Boolean(s.inventoryReceived);
    const eta = new Date(s.estimatedDelivery);

    if (s.status === 'Delivered') {
      if (!received) {
        deliveredPendingConfirmationStock += s.quantity;
      }
    } else if (s.status === 'Missing') {
      missingExposureStock += s.quantity;
      hasMissingReplenishment = true;
    } else {
      incomingActiveStock += s.quantity;
      if (s.status === 'Delayed') {
        delayedIncomingStock += s.quantity;
        hasDelayedReplenishment = true;
      }
      if (!earliestActiveEta || eta.getTime() < earliestActiveEta.getTime()) {
        earliestActiveEta = eta;
      }
    }

    return {
      shipmentId: s.shipmentId,
      status: s.status,
      quantity: s.quantity,
      estimatedDelivery: new Date(s.estimatedDelivery).toISOString(),
      actualDelivery: s.actualDelivery ? new Date(s.actualDelivery).toISOString() : null,
      inventoryReceived: received,
      origin: s.origin,
      destination: s.destination,
      delayRisk: s.delayRisk,
    };
  });

  // Expected incoming excludes Missing shipments (unreliable) and already-confirmed Delivered (already in currentStock)
  const expectedIncomingStock = incomingActiveStock + deliveredPendingConfirmationStock;
  const incomingStock = incomingActiveStock + deliveredPendingConfirmationStock;

  const daysRemaining =
    effectiveDailyDemand > 0
      ? Number((availableStock / effectiveDailyDemand).toFixed(1))
      : null;

  const leadTimeDemand = Math.round(effectiveDailyDemand * item.supplierLeadTimeDays);
  const reorderPoint = leadTimeDemand + item.safetyStock;

  const horizonDays = item.supplierLeadTimeDays + reviewPeriodDays;
  const forecastDemand = Math.round(effectiveDailyDemand * horizonDays);
  const projectedStock = availableStock + expectedIncomingStock - forecastDemand;
  const projectedStockAtLeadTime = availableStock + expectedIncomingStock - leadTimeDemand;

  // Determine whether an incoming shipment arrives before stock runs out
  const daysUntilEarliestIncoming = earliestActiveEta
    ? Math.max(0, ((earliestActiveEta as Date).getTime() - now.getTime()) / 86400000)
    : null;

  const incomingArrivesAfterStockout =
    daysRemaining !== null &&
    daysUntilEarliestIncoming !== null &&
    daysUntilEarliestIncoming > daysRemaining &&
    deliveredPendingConfirmationStock === 0;

  const estimatedShortageDate =
    daysRemaining !== null && (projectedStock <= item.safetyStock || daysRemaining <= horizonDays)
      ? new Date(now.getTime() + daysRemaining * 86400000).toISOString()
      : null;

  // Deterministic, explainable risk classification rules
  const riskReasons: string[] = [];
  let riskStatus: InventoryRiskCategory = 'Healthy';

  if (availableStock <= 0) {
    riskStatus = 'Stockout Predicted';
    riskReasons.push('Available physical stock is 0 units.');
  } else if (
    effectiveDailyDemand > 0 &&
    daysRemaining !== null &&
    daysRemaining <= item.supplierLeadTimeDays &&
    deliveredPendingConfirmationStock === 0 &&
    (incomingActiveStock === 0 || incomingArrivesAfterStockout)
  ) {
    riskStatus = 'Stockout Predicted';
    riskReasons.push(
      `Only ${daysRemaining} days of stock remain, which is below the ${item.supplierLeadTimeDays}-day supplier lead time without timely replenishment.`
    );
  } else if (projectedStockAtLeadTime < 0) {
    riskStatus = 'Stockout Predicted';
    riskReasons.push(
      `Projected stock over the ${item.supplierLeadTimeDays}-day lead time is ${projectedStockAtLeadTime} ${item.quantityUnit} (net lead-time deficit).`
    );
  } else if (
    availableStock <= item.safetyStock ||
    (daysRemaining !== null && daysRemaining <= Math.max(2, item.supplierLeadTimeDays * 0.6))
  ) {
    riskStatus = 'Critical';
    riskReasons.push(
      `Available stock (${availableStock} ${item.quantityUnit}) is at or below safety stock (${item.safetyStock} ${item.quantityUnit}).`
    );
  } else if (
    availableStock <= reorderPoint ||
    hasDelayedReplenishment ||
    hasMissingReplenishment ||
    projectedStockAtLeadTime < item.safetyStock
  ) {
    riskStatus = 'At Risk';
    if (availableStock <= reorderPoint) {
      riskReasons.push(
        `Available stock (${availableStock}) has crossed the Reorder Point (${reorderPoint}).`
      );
    }
    if (projectedStockAtLeadTime < item.safetyStock) {
      riskReasons.push(
        `Lead-time projected stock (${projectedStockAtLeadTime}) falls below safety stock (${item.safetyStock}).`
      );
    }
  } else if (availableStock <= Math.max(item.minimumThreshold, Math.round(reorderPoint * 1.4))) {
    riskStatus = 'Low Stock';
    riskReasons.push(
      `Available stock (${availableStock}) is approaching the Reorder Point (${reorderPoint}) / minimum threshold (${item.minimumThreshold}).`
    );
  } else {
    riskStatus = 'Healthy';
    riskReasons.push(
      `Available stock (${availableStock} ${item.quantityUnit}) covers ${daysRemaining ?? '∞'} days and exceeds Reorder Point (${reorderPoint}).`
    );
  }

  if (hasMissingReplenishment) {
    riskReasons.push(
      `Replenishment exposure: ${missingExposureStock} ${item.quantityUnit} on a Missing shipment was excluded from reliable incoming stock.`
    );
    if (riskStatus === 'Low Stock') {
      riskStatus = 'At Risk';
    }
  }

  if (hasDelayedReplenishment) {
    riskReasons.push(
      `Delayed replenishment: ${delayedIncomingStock} ${item.quantityUnit} delayed in transit, shifting expected arrival.`
    );
  }

  if (deliveredPendingConfirmationStock > 0) {
    riskReasons.push(
      `${deliveredPendingConfirmationStock} ${item.quantityUnit} delivered and awaiting warehouse receiving confirmation before adding to physical stock.`
    );
  }

  // Restock Recommendation Calculation
  const targetStock = leadTimeDemand + Math.round(effectiveDailyDemand * reviewPeriodDays) + item.safetyStock;
  const rawOrderQty = Math.max(0, targetStock - availableStock - expectedIncomingStock);
  const recommendedReorderQty =
    rawOrderQty > 0 ? Math.ceil(rawOrderQty / packSize) * packSize : 0;
  const needsReorder =
    recommendedReorderQty > 0 &&
    (riskStatus !== 'Healthy' || availableStock <= reorderPoint || projectedStock < item.safetyStock);

  const finalOrderQty = needsReorder ? recommendedReorderQty : 0;
  const estimatedReorderCostInr = Math.round(finalOrderQty * item.unitCostInr);

  let recommendedReorderDate: string | null = null;
  if (needsReorder) {
    if (
      daysRemaining === null ||
      daysRemaining <= item.supplierLeadTimeDays ||
      availableStock <= reorderPoint
    ) {
      recommendedReorderDate = now.toISOString();
    } else {
      const daysBeforeOrder = Math.max(0, daysRemaining - item.supplierLeadTimeDays);
      recommendedReorderDate = new Date(
        now.getTime() + daysBeforeOrder * 86400000
      ).toISOString();
    }
  }

  let recommendedAction = 'Monitor daily consumption — stock levels healthy.';
  if (deliveredPendingConfirmationStock > 0) {
    recommendedAction = `Confirm warehouse receipt for delivered shipment (+${deliveredPendingConfirmationStock} ${item.quantityUnit}).`;
  } else if (hasMissingReplenishment && finalOrderQty > 0) {
    recommendedAction = `Escalate missing shipment & place emergency order of ${finalOrderQty} ${item.quantityUnit} with ${item.supplierName}.`;
  } else if (riskStatus === 'Stockout Predicted' || riskStatus === 'Critical') {
    recommendedAction =
      finalOrderQty > 0
        ? `Immediate restock: order ${finalOrderQty} ${item.quantityUnit} from ${item.supplierName}.`
        : 'Expedite active incoming shipment immediately.';
  } else if (riskStatus === 'At Risk' || riskStatus === 'Low Stock') {
    recommendedAction =
      finalOrderQty > 0
        ? `Schedule restock order of ${finalOrderQty} ${item.quantityUnit} (${item.supplierLeadTimeDays}d lead time).`
        : 'Monitor incoming replenishment closely for ETA slippage.';
  }

  const explanation = needsReorder
    ? `Target Stock = Lead Time Demand (${leadTimeDemand}) + Review Demand (${Math.round(
        effectiveDailyDemand * reviewPeriodDays
      )}) + Safety Stock (${item.safetyStock}) = ${targetStock}. Less Available (${availableStock}) & Expected Incoming (${expectedIncomingStock}) = ${rawOrderQty}, rounded to ${packSize}-unit packs → ${finalOrderQty} ${item.quantityUnit}.`
    : `Available (${availableStock}) + Expected Incoming (${expectedIncomingStock}) covers Target Stock (${targetStock}) over the ${horizonDays}-day window; no new order needed.`;

  const effectiveExpectedDate = earliestActiveEta
    ? (earliestActiveEta as Date).toISOString()
    : item.expectedNextReplenishmentDate
      ? new Date(item.expectedNextReplenishmentDate).toISOString()
      : null;

  return {
    _id: item._id,
    productId: item.productId,
    productName: item.productName,
    sku: item.sku,
    productCategory: item.productCategory,
    quantityUnit: item.quantityUnit,
    warehouse: item.warehouse,
    city: item.city,
    state: item.state,
    country: item.country,
    pinCode: item.pinCode,
    currentStock: item.currentStock,
    reservedStock: item.reservedStock,
    incomingStock,
    availableStock,
    minimumThreshold: item.minimumThreshold,
    safetyStock: item.safetyStock,
    averageDailyDemand: effectiveDailyDemand,
    demandSource: item.demandSource,
    supplierName: item.supplierName,
    isDemoSupplier: item.isDemoSupplier,
    supplierLeadTimeDays: item.supplierLeadTimeDays,
    reviewPeriodDays,
    packSize,
    unitCostInr: item.unitCostInr,
    lastRestockedDate: new Date(item.lastRestockedDate).toISOString(),
    expectedNextReplenishmentDate: effectiveExpectedDate,
    consumptionHistory: item.consumptionHistory || [],
    isDemo: item.isDemo,
    datasetNamespace: item.datasetNamespace,
    linkedShipments,
    prediction: {
      availableStock,
      incomingStock,
      deliveredPendingConfirmationStock,
      expectedIncomingStock,
      delayedIncomingStock,
      missingExposureStock,
      effectiveDailyDemand,
      demandMethodology,
      daysRemaining,
      leadTimeDemand,
      reorderPoint,
      horizonDays,
      forecastDemand,
      projectedStock,
      projectedStockAtLeadTime,
      estimatedShortageDate,
      riskStatus,
      riskReasons,
      hasDelayedReplenishment,
      hasMissingReplenishment,
      hasPendingReceiptConfirmation: deliveredPendingConfirmationStock > 0,
    },
    recommendation: {
      needsReorder,
      targetStock,
      reorderPoint,
      recommendedReorderQty: finalOrderQty,
      estimatedReorderCostInr,
      recommendedReorderDate,
      preferredSupplier: item.supplierName,
      isDemoSupplier: item.isDemoSupplier,
      supplierLeadTimeDays: item.supplierLeadTimeDays,
      reviewPeriodDays,
      packSize,
      recommendedAction,
      explanation,
    },
    updatedAt: item.updatedAt ? new Date(item.updatedAt).toISOString() : undefined,
  };
}
