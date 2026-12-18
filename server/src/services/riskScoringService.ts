import type {
  DelayRiskLevel,
  ShipmentPriority,
  ShipmentStatus,
  TrackingHistoryEntry,
} from '../models/Shipment.js';

export type RiskClassification =
  | 'Low Risk'
  | 'Medium Risk'
  | 'High Risk'
  | 'Critical Risk';

export interface RiskFactor {
  factor: string;
  points: number;
  detail: string;
}

export interface RiskAssessment {
  score: number;
  classification: RiskClassification;
  methodology: string;
  factors: RiskFactor[];
}

export interface SupplierReliabilityStats {
  supplierName: string;
  totalShipments: number;
  delayedOrMissingCount: number;
  delayRatePct: number;
}

export interface RiskScopingShipment {
  shipmentId: string;
  supplierName: string;
  status: ShipmentStatus;
  priority: ShipmentPriority;
  delayRisk: DelayRiskLevel;
  estimatedDelivery: Date | string;
  actualDelivery?: Date | string | null;
  trackingHistory?: TrackingHistoryEntry[];
  updatedAt?: Date | string;
}

export function classifyRiskScore(score: number): RiskClassification {
  if (score <= 30) return 'Low Risk';
  if (score <= 60) return 'Medium Risk';
  if (score <= 80) return 'High Risk';
  return 'Critical Risk';
}

export function buildSupplierReliabilityMap(
  shipments: RiskScopingShipment[]
): Map<string, SupplierReliabilityStats> {
  const map = new Map<string, { total: number; troubled: number }>();

  for (const s of shipments) {
    const current = map.get(s.supplierName) || { total: 0, troubled: 0 };
    current.total += 1;
    const hadDelayHistory = (s.trackingHistory || []).some((h) => h.status === 'Delayed');
    if (s.status === 'Delayed' || s.status === 'Missing' || hadDelayHistory) {
      current.troubled += 1;
    }
    map.set(s.supplierName, current);
  }

  const result = new Map<string, SupplierReliabilityStats>();
  for (const [supplierName, stats] of map.entries()) {
    const delayRatePct =
      stats.total > 0 ? Math.round((stats.troubled / stats.total) * 100) : 0;
    result.set(supplierName, {
      supplierName,
      totalShipments: stats.total,
      delayedOrMissingCount: stats.troubled,
      delayRatePct,
    });
  }
  return result;
}

export function getLatestActivityTimestamp(shipment: RiskScopingShipment): Date {
  const history = shipment.trackingHistory || [];
  if (history.length > 0) {
    const latest = history.reduce((acc, item) => {
      const t = new Date(item.timestamp).getTime();
      return t > acc ? t : acc;
    }, 0);
    if (latest > 0) return new Date(latest);
  }
  return shipment.updatedAt ? new Date(shipment.updatedAt) : new Date();
}

export function calculateShipmentRiskScore(
  shipment: RiskScopingShipment,
  supplierMap: Map<string, SupplierReliabilityStats>,
  now: Date = new Date()
): RiskAssessment {
  const factors: RiskFactor[] = [];

  if (shipment.status === 'Delivered') {
    const eta = new Date(shipment.estimatedDelivery).getTime();
    const actual = shipment.actualDelivery
      ? new Date(shipment.actualDelivery).getTime()
      : eta;
    const arrivedLate = actual > eta;
    const score = arrivedLate ? 15 : 0;
    factors.push({
      factor: 'Delivery Completed',
      points: score,
      detail: arrivedLate
        ? 'Shipment delivered after estimated delivery time; transit risk closed.'
        : 'Shipment delivered on or ahead of schedule; zero active transit risk.',
    });
    return {
      score,
      classification: classifyRiskScore(score),
      methodology: 'Transparent Rule-Based Scoring (No ML Model)',
      factors,
    };
  }

  // 1. Current shipment status points
  const statusPointsMap: Record<Exclude<ShipmentStatus, 'Delivered'>, number> = {
    Processing: 6,
    Dispatched: 10,
    'In Transit': 12,
    Delayed: 38,
    Missing: 55,
  };
  const statusPts = statusPointsMap[shipment.status];
  factors.push({
    factor: 'Current Shipment Status',
    points: statusPts,
    detail: `Status is "${shipment.status}".`,
  });

  // 2. Expected delivery date proximity / overdue penalty
  const etaMs = new Date(shipment.estimatedDelivery).getTime();
  const hoursUntilEta = (etaMs - now.getTime()) / 3600000;
  let etaPts = 0;
  let etaDetail = 'Estimated delivery window has sufficient buffer.';

  if (hoursUntilEta < -2) {
    etaPts = 30;
    etaDetail = `Overdue by ${Math.abs(hoursUntilEta).toFixed(1)} hours past estimated delivery.`;
  } else if (hoursUntilEta < 0) {
    etaPts = 22;
    etaDetail = `Overdue by ${Math.round(Math.abs(hoursUntilEta) * 60)} minutes past estimated delivery.`;
  } else if (hoursUntilEta <= 2) {
    etaPts = 12;
    etaDetail = `Delivery deadline approaching within ${hoursUntilEta.toFixed(1)} hours.`;
  } else if (hoursUntilEta <= 6) {
    etaPts = 5;
    etaDetail = `Delivery scheduled within ${hoursUntilEta.toFixed(1)} hours.`;
  }
  factors.push({
    factor: 'Delivery Window & Overdue Check',
    points: etaPts,
    detail: etaDetail,
  });

  // 3. Historical delay events in trackingHistory + declared delayRisk flag
  const delayEventsCount = (shipment.trackingHistory || []).filter(
    (h) => h.status === 'Delayed'
  ).length;
  const historyPts = Math.min(18, delayEventsCount * 9);
  const declaredRiskPts =
    shipment.delayRisk === 'High' ? 10 : shipment.delayRisk === 'Medium' ? 5 : 0;
  const totalHistoryPts = historyPts + declaredRiskPts;

  factors.push({
    factor: 'Historical Delay Indicators',
    points: totalHistoryPts,
    detail:
      delayEventsCount > 0
        ? `${delayEventsCount} delay event(s) recorded in tracking history; manifest risk flag is ${shipment.delayRisk}.`
        : `No historical delay events recorded; manifest risk flag is ${shipment.delayRisk}.`,
  });

  // 4. Supplier historical delay rate (from real DB records)
  const supplierStats = supplierMap.get(shipment.supplierName);
  let supplierPts = 0;
  let supplierDetail = `No prior historical records for ${shipment.supplierName}.`;
  if (supplierStats) {
    if (supplierStats.delayRatePct >= 40) {
      supplierPts = 14;
    } else if (supplierStats.delayRatePct >= 20) {
      supplierPts = 8;
    } else {
      supplierPts = 2;
    }
    supplierDetail = `${supplierStats.delayedOrMissingCount} of ${supplierStats.totalShipments} tracked shipments from ${shipment.supplierName} had delays/missing status (${supplierStats.delayRatePct}%).`;
  }
  factors.push({
    factor: 'Supplier Historical Reliability',
    points: supplierPts,
    detail: supplierDetail,
  });

  // 5. Telemetry / checkpoint inactivity factor
  const lastPing = getLatestActivityTimestamp(shipment);
  const inactiveHours = Math.max(0, (now.getTime() - lastPing.getTime()) / 3600000);
  let inactivityPts = 0;
  let inactivityDetail = `Latest checkpoint recorded ${Math.round(inactiveHours * 60)} min ago.`;
  if (shipment.status !== 'Processing' && inactiveHours >= 4) {
    inactivityPts = 14;
    inactivityDetail = `Unusually long inactivity: ${inactiveHours.toFixed(1)} hours since last checkpoint.`;
  } else if (shipment.status !== 'Processing' && inactiveHours >= 2) {
    inactivityPts = 8;
    inactivityDetail = `Elevated inactivity: ${inactiveHours.toFixed(1)} hours since last checkpoint.`;
  }
  factors.push({
    factor: 'Checkpoint Activity Freshness',
    points: inactivityPts,
    detail: inactivityDetail,
  });

  const rawScore = factors.reduce((sum, f) => sum + f.points, 0);
  const score = Math.max(0, Math.min(100, rawScore));

  return {
    score,
    classification: classifyRiskScore(score),
    methodology: 'Transparent Rule-Based Scoring (No ML Model)',
    factors,
  };
}
