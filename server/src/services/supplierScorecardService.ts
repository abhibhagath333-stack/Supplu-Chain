import { InventoryItemModel } from '../models/InventoryItem.js';
import { ShipmentModel, type IShipment } from '../models/Shipment.js';
import {
  buildSupplierReliabilityMap,
  calculateShipmentRiskScore,
} from './riskScoringService.js';

export type PerformanceGrade = 'Excellent' | 'Good' | 'Fair' | 'Needs Attention';
export type TrustTier = 'Trusted' | 'Reliable' | 'Watchlist' | 'High Risk';

export interface SupplierPerformanceMetrics {
  totalShipments: number;
  deliveredShipments: number;
  activeShipments: number;
  delayedShipments: number;
  missingShipments: number;
  onTimeDeliveries: number;
  lateDeliveries: number;
  onTimeDeliveryRate: number;
  completionRate: number;
  avgDeliveryVarianceHours: number;
  avgTransitDurationHours: number;
  totalQuantity: number;
  totalValueInr: number;
  totalDistanceKm: number;
  performanceScore: number;
  performanceGrade: PerformanceGrade;
}

export interface SupplierReliabilityMetrics {
  reliabilityScore: number;
  trustTier: TrustTier;
  delayIncidentRate: number;
  missingRate: number;
  highRiskLoadCount: number;
  activeExceptionsCount: number;
  avgRiskScore: number;
  avgLeadTimeDays: number | null;
  trustSummary: string;
}

export interface SupplierScorecardItem {
  supplierName: string;
  isDemoSupplier: boolean;
  categories: string[];
  topCorridors: string[];
  performance: SupplierPerformanceMetrics;
  reliability: SupplierReliabilityMetrics;
  recentShipments: Array<{
    shipmentId: string;
    productName: string;
    origin: string;
    destination: string;
    status: IShipment['status'];
    delayRisk: IShipment['delayRisk'];
    estimatedDelivery: string;
  }>;
}

export interface SupplierScorecardResponse {
  suppliers: SupplierScorecardItem[];
  summary: {
    totalSuppliers: number;
    trustedSuppliers: number;
    watchlistOrRiskSuppliers: number;
    avgPerformanceScore: number;
    avgReliabilityScore: number;
    topPerformer: string | null;
    mostReliable: string | null;
  };
  generatedAt: string;
}

function classifyPerformance(score: number): PerformanceGrade {
  if (score >= 85) return 'Excellent';
  if (score >= 70) return 'Good';
  if (score >= 50) return 'Fair';
  return 'Needs Attention';
}

function classifyTrust(score: number): TrustTier {
  if (score >= 85) return 'Trusted';
  if (score >= 70) return 'Reliable';
  if (score >= 50) return 'Watchlist';
  return 'High Risk';
}

export async function buildSupplierScorecard(): Promise<SupplierScorecardResponse> {
  const [shipments, inventoryItems] = await Promise.all([
    ShipmentModel.findAll({ sortBy: 'updatedAt', sortOrder: 'desc' }),
    InventoryItemModel.findAll(),
  ]);

  const supplierReliabilityMap = buildSupplierReliabilityMap(shipments);
  const leadTimeBySupplier = new Map<string, number[]>();

  for (const item of inventoryItems) {
    const arr = leadTimeBySupplier.get(item.supplierName) || [];
    arr.push(item.supplierLeadTimeDays);
    leadTimeBySupplier.set(item.supplierName, arr);
  }

  const grouped = new Map<string, IShipment[]>();
  for (const s of shipments) {
    const list = grouped.get(s.supplierName) || [];
    list.push(s);
    grouped.set(s.supplierName, list);
  }

  // Also include suppliers present only in inventory if any
  for (const item of inventoryItems) {
    if (!grouped.has(item.supplierName)) {
      grouped.set(item.supplierName, []);
    }
  }

  const now = new Date();
  const suppliers: SupplierScorecardItem[] = [];

  for (const [supplierName, list] of grouped.entries()) {
    const totalShipments = list.length;
    const delivered = list.filter((s) => s.status === 'Delivered');
    const active = list.filter((s) =>
      ['Processing', 'Dispatched', 'In Transit'].includes(s.status)
    );
    const delayed = list.filter((s) => s.status === 'Delayed');
    const missing = list.filter((s) => s.status === 'Missing');

    let onTimeDeliveries = 0;
    let lateDeliveries = 0;
    let varianceSumHours = 0;
    let transitSumHours = 0;

    for (const d of delivered) {
      const eta = new Date(d.estimatedDelivery).getTime();
      const actual = d.actualDelivery ? new Date(d.actualDelivery).getTime() : eta;
      const diffHours = (actual - eta) / 3600000;
      varianceSumHours += diffHours;

      const dispatchMs = new Date(d.dispatchDate).getTime();
      transitSumHours += Math.max(0, (actual - dispatchMs) / 3600000);

      if (actual <= eta) onTimeDeliveries += 1;
      else lateDeliveries += 1;
    }

    const stats = supplierReliabilityMap.get(supplierName);
    const delayIncidentRate = stats ? stats.delayRatePct : 0;
    const missingRate =
      totalShipments > 0 ? Math.round((missing.length / totalShipments) * 100) : 0;

    const overdueActiveCount = active.filter(
      (s) => new Date(s.estimatedDelivery).getTime() < now.getTime()
    ).length;

    const onTimeDeliveryRate =
      delivered.length > 0
        ? Math.round((onTimeDeliveries / delivered.length) * 100)
        : Math.max(0, 100 - delayIncidentRate);

    const completionRate =
      totalShipments > 0 ? Math.round((delivered.length / totalShipments) * 100) : 0;

    const avgDeliveryVarianceHours =
      delivered.length > 0 ? Number((varianceSumHours / delivered.length).toFixed(1)) : 0;

    let avgTransitDurationHours = 0;
    if (delivered.length > 0) {
      avgTransitDurationHours = Number((transitSumHours / delivered.length).toFixed(1));
    } else if (list.length > 0) {
      const plannedSum = list.reduce((sum, s) => {
        const diff =
          (new Date(s.estimatedDelivery).getTime() - new Date(s.dispatchDate).getTime()) /
          3600000;
        return sum + Math.max(0, diff);
      }, 0);
      avgTransitDurationHours = Number((plannedSum / list.length).toFixed(1));
    }

    const totalQuantity = list.reduce((sum, s) => sum + s.quantity, 0);
    const totalValueInr = list.reduce((sum, s) => sum + (s.estimatedValueInr || 0), 0);
    const totalDistanceKm = list.reduce((sum, s) => sum + (s.distanceKm || 0), 0);

    // Performance score: measures how each supplier delivers
    const activeOnScheduleRate =
      totalShipments > 0
        ? Math.round(
            ((totalShipments - delayed.length - missing.length - overdueActiveCount) /
              totalShipments) *
              100
          )
        : 100;
    const rawPerformanceScore = Math.round(
      onTimeDeliveryRate * 0.45 +
        activeOnScheduleRate * 0.4 +
        Math.min(100, completionRate + 40) * 0.15
    );
    const performanceScore = Math.max(0, Math.min(100, rawPerformanceScore));

    // Reliability score: know which suppliers to trust
    const riskAssessments = list.map((s) =>
      calculateShipmentRiskScore(s, supplierReliabilityMap, now)
    );
    const avgRiskScore =
      riskAssessments.length > 0
        ? Math.round(
            riskAssessments.reduce((sum, r) => sum + r.score, 0) / riskAssessments.length
          )
        : 0;
    const highRiskLoadCount = list.filter(
      (s, idx) =>
        s.status !== 'Delivered' &&
        (s.delayRisk === 'High' || (riskAssessments[idx]?.score ?? 0) >= 61)
    ).length;

    const activeExceptionsCount = list.filter(
      (s) =>
        s.status !== 'Delivered' &&
        (s.status === 'Missing' ||
          s.status === 'Delayed' ||
          new Date(s.estimatedDelivery).getTime() < now.getTime())
    ).length;

    const reliabilityPenalty =
      delayIncidentRate * 0.55 +
      missingRate * 1.1 +
      (totalShipments > 0 ? (highRiskLoadCount / totalShipments) * 25 : 0) +
      overdueActiveCount * 6;
    const reliabilityScore = Math.max(0, Math.min(100, Math.round(100 - reliabilityPenalty)));
    const trustTier = classifyTrust(reliabilityScore);

    let trustSummary = 'Consistent schedule adherence across active routes.';
    if (missing.length > 0) {
      trustSummary = `${missing.length} missing shipment(s) and ${delayIncidentRate}% delay incident rate — audit carrier chain of custody.`;
    } else if (delayed.length > 0 || delayIncidentRate >= 25) {
      trustSummary = `${delayed.length} active delay(s) (${delayIncidentRate}% historical incident rate) — review SLA buffer before priority dispatch.`;
    } else if (delivered.length > 0 && onTimeDeliveryRate === 100) {
      trustSummary = `100% on-time delivery across ${delivered.length} completed shipment(s) with zero missing loads.`;
    } else if (totalShipments === 0) {
      trustSummary = 'Registered inventory supplier with no active freight shipments yet.';
    }

    const categories = Array.from(new Set(list.map((s) => s.productCategory))).slice(0, 4);
    const corridorCounts = new Map<string, number>();
    for (const s of list) {
      const originCity = s.originLocation?.city || s.origin.split(',')[0].trim();
      const destCity = s.destinationLocation?.city || s.destination.split(',')[0].trim();
      const key = `${originCity} → ${destCity}`;
      corridorCounts.set(key, (corridorCounts.get(key) || 0) + 1);
    }
    const topCorridors = Array.from(corridorCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([c]) => c);

    const leadTimes = leadTimeBySupplier.get(supplierName);
    const avgLeadTimeDays =
      leadTimes && leadTimes.length > 0
        ? Number((leadTimes.reduce((a, b) => a + b, 0) / leadTimes.length).toFixed(1))
        : null;

    suppliers.push({
      supplierName,
      isDemoSupplier: list[0]?.isDemoSupplier ?? true,
      categories,
      topCorridors,
      performance: {
        totalShipments,
        deliveredShipments: delivered.length,
        activeShipments: active.length,
        delayedShipments: delayed.length,
        missingShipments: missing.length,
        onTimeDeliveries,
        lateDeliveries,
        onTimeDeliveryRate,
        completionRate,
        avgDeliveryVarianceHours,
        avgTransitDurationHours,
        totalQuantity,
        totalValueInr,
        totalDistanceKm,
        performanceScore,
        performanceGrade: classifyPerformance(performanceScore),
      },
      reliability: {
        reliabilityScore,
        trustTier,
        delayIncidentRate,
        missingRate,
        highRiskLoadCount,
        activeExceptionsCount,
        avgRiskScore,
        avgLeadTimeDays,
        trustSummary,
      },
      recentShipments: list.slice(0, 4).map((s) => ({
        shipmentId: s.shipmentId,
        productName: s.productName,
        origin: s.origin,
        destination: s.destination,
        status: s.status,
        delayRisk: s.delayRisk,
        estimatedDelivery: new Date(s.estimatedDelivery).toISOString(),
      })),
    });
  }

  suppliers.sort((a, b) => b.reliability.reliabilityScore - a.reliability.reliabilityScore);

  const count = suppliers.length;
  const trustedSuppliers = suppliers.filter(
    (s) => s.reliability.trustTier === 'Trusted' || s.reliability.trustTier === 'Reliable'
  ).length;
  const watchlistOrRiskSuppliers = count - trustedSuppliers;
  const avgPerformanceScore =
    count > 0
      ? Math.round(suppliers.reduce((sum, s) => sum + s.performance.performanceScore, 0) / count)
      : 0;
  const avgReliabilityScore =
    count > 0
      ? Math.round(suppliers.reduce((sum, s) => sum + s.reliability.reliabilityScore, 0) / count)
      : 0;

  const byPerf = [...suppliers].sort(
    (a, b) => b.performance.performanceScore - a.performance.performanceScore
  );

  return {
    suppliers,
    summary: {
      totalSuppliers: count,
      trustedSuppliers,
      watchlistOrRiskSuppliers,
      avgPerformanceScore,
      avgReliabilityScore,
      topPerformer: byPerf[0]?.supplierName ?? null,
      mostReliable: suppliers[0]?.supplierName ?? null,
    },
    generatedAt: now.toISOString(),
  };
}
