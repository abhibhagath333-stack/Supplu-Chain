import type { NextFunction, Request, Response } from 'express';
import {
  DELAY_RISK_LEVELS,
  SHIPMENT_PRIORITIES,
  SHIPMENT_STATUSES,
  ShipmentModel,
} from '../models/Shipment.js';
import { STATE_TO_REGION } from '../seed/indiaCities.js';
import { buildSupplierScorecard } from '../services/supplierScorecardService.js';

function extractCityName(label: string, structuredCity?: string): string {
  if (structuredCity && structuredCity.trim()) return structuredCity.trim();
  const part = label.split(',')[0]?.split('—')[0]?.trim();
  return part || label;
}

function extractRegion(label: string, structuredState?: string): string {
  if (structuredState && STATE_TO_REGION[structuredState]) {
    return STATE_TO_REGION[structuredState];
  }
  for (const [stateName, region] of Object.entries(STATE_TO_REGION)) {
    if (label.toLowerCase().includes(stateName.toLowerCase())) {
      return region;
    }
  }
  return 'Other';
}

export async function getOverviewAnalytics(
  _req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const allShipments = await ShipmentModel.findAll({ sortBy: 'updatedAt', sortOrder: 'desc' });

    const totalShipments = allShipments.length;
    const totalQuantity = allShipments.reduce((sum, s) => sum + s.quantity, 0);
    const totalValueInr = allShipments.reduce((sum, s) => sum + (s.estimatedValueInr || 0), 0);
    const totalDistanceKm = allShipments.reduce((sum, s) => sum + (s.distanceKm || 0), 0);

    const statusBreakdown = Object.fromEntries(
      SHIPMENT_STATUSES.map((s) => [s, 0])
    ) as Record<(typeof SHIPMENT_STATUSES)[number], number>;
    const priorityBreakdown = Object.fromEntries(
      SHIPMENT_PRIORITIES.map((p) => [p, 0])
    ) as Record<(typeof SHIPMENT_PRIORITIES)[number], number>;
    const delayRiskBreakdown = Object.fromEntries(
      DELAY_RISK_LEVELS.map((r) => [r, 0])
    ) as Record<(typeof DELAY_RISK_LEVELS)[number], number>;

    const supplierMap = new Map<
      string,
      { supplierName: string; shipments: number; totalQuantity: number; totalValueInr: number }
    >();

    const corridorMap = new Map<
      string,
      {
        corridor: string;
        originCity: string;
        destinationCity: string;
        shipments: number;
        distanceKm: number;
        activeCount: number;
        delayedOrMissingCount: number;
      }
    >();
    const cityMap = new Map<
      string,
      { city: string; outboundCount: number; inboundCount: number; totalCount: number }
    >();
    const regionMap = new Map<string, { region: string; shipments: number; valueInr: number }>();

    let activeAlertsCount = 0;
    const deliveredDocs: typeof allShipments = [];

    for (const s of allShipments) {
      if (s.status in statusBreakdown) statusBreakdown[s.status] += 1;
      if (s.priority in priorityBreakdown) priorityBreakdown[s.priority] += 1;
      if (s.delayRisk in delayRiskBreakdown) delayRiskBreakdown[s.delayRisk] += 1;

      if (s.status === 'Delayed' || s.status === 'Missing' || s.delayRisk === 'High') {
        activeAlertsCount += 1;
      }
      if (s.status === 'Delivered') {
        deliveredDocs.push(s);
      }

      const sup = supplierMap.get(s.supplierName) || {
        supplierName: s.supplierName,
        shipments: 0,
        totalQuantity: 0,
        totalValueInr: 0,
      };
      sup.shipments += 1;
      sup.totalQuantity += s.quantity;
      sup.totalValueInr += s.estimatedValueInr || 0;
      supplierMap.set(s.supplierName, sup);

      const originCity = extractCityName(s.origin, s.originLocation?.city);
      const destCity = extractCityName(s.destination, s.destinationLocation?.city);
      const corridorKey = `${originCity} → ${destCity}`;

      const existingCorridor = corridorMap.get(corridorKey) || {
        corridor: corridorKey,
        originCity,
        destinationCity: destCity,
        shipments: 0,
        distanceKm: s.distanceKm || 0,
        activeCount: 0,
        delayedOrMissingCount: 0,
      };
      existingCorridor.shipments += 1;
      if (s.distanceKm && existingCorridor.distanceKm === 0) {
        existingCorridor.distanceKm = s.distanceKm;
      }
      if (s.status === 'In Transit' || s.status === 'Dispatched') {
        existingCorridor.activeCount += 1;
      }
      if (s.status === 'Delayed' || s.status === 'Missing') {
        existingCorridor.delayedOrMissingCount += 1;
      }
      corridorMap.set(corridorKey, existingCorridor);

      const oEntry = cityMap.get(originCity) || {
        city: originCity,
        outboundCount: 0,
        inboundCount: 0,
        totalCount: 0,
      };
      oEntry.outboundCount += 1;
      oEntry.totalCount += 1;
      cityMap.set(originCity, oEntry);

      const dEntry = cityMap.get(destCity) || {
        city: destCity,
        outboundCount: 0,
        inboundCount: 0,
        totalCount: 0,
      };
      dEntry.inboundCount += 1;
      dEntry.totalCount += 1;
      cityMap.set(destCity, dEntry);

      const region = extractRegion(s.origin, s.originLocation?.state);
      const rEntry = regionMap.get(region) || { region, shipments: 0, valueInr: 0 };
      rEntry.shipments += 1;
      rEntry.valueInr += s.estimatedValueInr || 0;
      regionMap.set(region, rEntry);
    }

    const supplierBreakdown = Array.from(supplierMap.values()).sort(
      (a, b) => b.shipments - a.shipments
    );
    const topCorridors = Array.from(corridorMap.values())
      .sort((a, b) => b.shipments - a.shipments)
      .slice(0, 8);
    const cityActivity = Array.from(cityMap.values())
      .sort((a, b) => b.totalCount - a.totalCount)
      .slice(0, 10);
    const regionalDistribution = Array.from(regionMap.values()).sort(
      (a, b) => b.shipments - a.shipments
    );

    const onTimeDelivered = deliveredDocs.filter((doc) => {
      if (!doc.actualDelivery) return true;
      return new Date(doc.actualDelivery).getTime() <= new Date(doc.estimatedDelivery).getTime();
    }).length;

    const onTimeDeliveryRate =
      deliveredDocs.length > 0
        ? Math.round((onTimeDelivered / deliveredDocs.length) * 100)
        : 100;

    const recentShipments = allShipments.slice(0, 5).map((s) => ({
      _id: s._id,
      shipmentId: s.shipmentId,
      productName: s.productName,
      origin: s.origin,
      destination: s.destination,
      status: s.status,
      priority: s.priority,
      delayRisk: s.delayRisk,
      estimatedValueInr: s.estimatedValueInr,
      distanceKm: s.distanceKm,
      estimatedDelivery: s.estimatedDelivery,
      updatedAt: s.updatedAt,
    }));

    res.status(200).json({
      success: true,
      data: {
        totalShipments,
        totalQuantity,
        totalValueInr,
        totalDistanceKm,
        activeAlertsCount,
        onTimeDeliveryRate,
        statusBreakdown,
        priorityBreakdown,
        delayRiskBreakdown,
        supplierBreakdown,
        topCorridors,
        cityActivity,
        regionalDistribution,
        recentShipments,
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function getSupplierScorecard(
  _req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const scorecard = await buildSupplierScorecard();
    res.status(200).json({
      success: true,
      data: scorecard,
    });
  } catch (error) {
    next(error);
  }
}
