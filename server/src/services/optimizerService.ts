import type { Server as SocketIOServer } from 'socket.io';
import { ReportModel } from '../models/ReportRecord.js';
import { ShipmentModel, type Coordinates, type IShipment } from '../models/Shipment.js';
import {
  INDIAN_CITY_HUBS,
  calculateRoadDistanceKm,
  toGeoLocationDetail,
  type IndianCityHub,
} from '../seed/indiaCities.js';
import { emitShipmentEvent } from '../sockets/trackingSocket.js';
import { getEnrichedInventoryList, syncInventoryForShipment } from './inventorySyncService.js';
import { buildSupplierReliabilityMap } from './riskScoringService.js';

export interface RouteWaypoint {
  city: string;
  label: string;
  coordinates: Coordinates;
  role: 'start' | 'relay' | 'destination';
}

export interface ShipmentRouteRecommendation {
  shipmentId: string;
  productName: string;
  status: IShipment['status'];
  supplierName: string;
  origin: string;
  destination: string;
  currentDistanceKm: number;
  recommendedDistanceKm: number;
  distanceDeltaKm: number;
  estimatedDirectHours: number;
  estimatedRecommendedHours: number;
  timeSavedMinutes: number;
  routeStrategy: 'Direct Express Corridor' | 'Hub Relay Reroute' | 'Backup Supplier Dispatch';
  corridorRiskScore: number;
  confidencePct: number;
  reason: string;
  waypoints: RouteWaypoint[];
}

export interface WarehouseMonitorActionItem {
  productId: string;
  productName: string;
  sku: string;
  warehouse: string;
  city: string;
  riskStatus: string;
  availableStock: number;
  reorderPoint: number;
  daysRemaining: number | null;
  incomingStock: number;
  recommendedQty: number;
  estimatedCostInr: number;
  recommendedSourceHub: string;
  recommendedSourceCityKey: string;
  distanceKm: number;
  autoActionStatus: 'Ready for Auto-Restock' | 'Replenishment In Pipeline' | 'Monitor Only';
}

export interface SmartOptimizerOverview {
  smartWarehouse: {
    totalSkusMonitored: number;
    skusNeedingAction: number;
    autoRestockEligibleCount: number;
    inPipelineCount: number;
    items: WarehouseMonitorActionItem[];
  };
  routeOptimizer: {
    activeShipmentsAnalyzed: number;
    rerouteCandidatesCount: number;
    totalPotentialTimeSavedMinutes: number;
    recommendations: ShipmentRouteRecommendation[];
  };
  checkpointIntegration: {
    shipmentsTracked: number;
    suppliersEvaluated: number;
    warehousesMonitored: number;
    activeExceptions: number;
    pendingReceiptReports: number;
  };
  generatedAt: string;
}

const AVERAGE_HIGHWAY_SPEED_KMH = 54;

function findNearestHub(coords: Coordinates): IndianCityHub {
  let best = Object.values(INDIAN_CITY_HUBS)[0];
  let bestDist = Infinity;
  for (const hub of Object.values(INDIAN_CITY_HUBS)) {
    const d = calculateRoadDistanceKm(coords, hub);
    if (d < bestDist) {
      bestDist = d;
      best = hub;
    }
  }
  return best;
}

function selectBestRelayHub(
  origin: Coordinates,
  destination: Coordinates,
  avoidCity?: string
): { hub: IndianCityHub; totalKm: number } | null {
  const directKm = calculateRoadDistanceKm(origin, destination);
  let bestHub: IndianCityHub | null = null;
  let bestTotalKm = Infinity;

  for (const hub of Object.values(INDIAN_CITY_HUBS)) {
    if (avoidCity && hub.city.toLowerCase() === avoidCity.toLowerCase()) continue;
    const leg1 = calculateRoadDistanceKm(origin, hub);
    const leg2 = calculateRoadDistanceKm(hub, destination);
    // Exclude trivial endpoints (< 90 km from start or destination)
    if (leg1 < 90 || leg2 < 90) continue;
    const total = leg1 + leg2;
    // Accept relay hub that keeps detour within <= 12% of direct highway distance
    if (total <= directKm * 1.12 && total < bestTotalKm) {
      bestTotalKm = total;
      bestHub = hub;
    }
  }

  return bestHub ? { hub: bestHub, totalKm: bestTotalKm } : null;
}

export function computeRouteRecommendationForShipment(
  shipment: IShipment,
  corridorRiskByLane: Map<string, number>,
  supplierDelayPct: number
): ShipmentRouteRecommendation {
  const originCity = shipment.originLocation?.city || shipment.origin.split(',')[0].trim();
  const destCity = shipment.destinationLocation?.city || shipment.destination.split(',')[0].trim();
  const laneKey = `${originCity} → ${destCity}`;

  const directKm =
    shipment.distanceKm && shipment.distanceKm > 0
      ? shipment.distanceKm
      : calculateRoadDistanceKm(shipment.originCoordinates, shipment.destinationCoordinates);

  const laneIssues = corridorRiskByLane.get(laneKey) || 0;
  const isTroubled =
    shipment.status === 'Delayed' ||
    shipment.status === 'Missing' ||
    shipment.delayRisk === 'High' ||
    laneIssues > 0;

  const currentOriginWaypoint: RouteWaypoint = {
    city: originCity,
    label: shipment.origin,
    coordinates: shipment.originCoordinates,
    role: 'start',
  };
  const destWaypoint: RouteWaypoint = {
    city: destCity,
    label: shipment.destination,
    coordinates: shipment.destinationCoordinates,
    role: 'destination',
  };

  const baseHours = Number((directKm / AVERAGE_HIGHWAY_SPEED_KMH).toFixed(1));
  const relayCandidate = selectBestRelayHub(
    shipment.originCoordinates,
    shipment.destinationCoordinates,
    originCity
  );

  if (isTroubled && relayCandidate) {
    const congestionPenaltyMinutes = shipment.status === 'Missing' ? 180 : 95;
    const recommendedHours = Number(
      (relayCandidate.totalKm / AVERAGE_HIGHWAY_SPEED_KMH).toFixed(1)
    );
    const directWithDelayHours = Number((baseHours + congestionPenaltyMinutes / 60).toFixed(1));
    const timeSavedMinutes = Math.max(
      15,
      Math.round((directWithDelayHours - recommendedHours) * 60)
    );

    return {
      shipmentId: shipment.shipmentId,
      productName: shipment.productName,
      status: shipment.status,
      supplierName: shipment.supplierName,
      origin: shipment.origin,
      destination: shipment.destination,
      currentDistanceKm: directKm,
      recommendedDistanceKm: relayCandidate.totalKm,
      distanceDeltaKm: relayCandidate.totalKm - directKm,
      estimatedDirectHours: directWithDelayHours,
      estimatedRecommendedHours: recommendedHours,
      timeSavedMinutes,
      routeStrategy:
        shipment.status === 'Missing' ? 'Backup Supplier Dispatch' : 'Hub Relay Reroute',
      corridorRiskScore: Math.min(95, 55 + laneIssues * 15 + Math.round(supplierDelayPct * 0.4)),
      confidencePct: 91,
      reason:
        shipment.status === 'Missing'
          ? `Signal lost on direct lane ${laneKey}. Dispatch backup load via ${relayCandidate.hub.city} hub (${relayCandidate.totalKm} km) to bypass corridor disruption.`
          : `Active delay/risk detected on ${laneKey}. Rerouting via ${relayCandidate.hub.city} hub saves ~${timeSavedMinutes} min over congested direct lane.`,
      waypoints: [
        currentOriginWaypoint,
        {
          city: relayCandidate.hub.city,
          label: relayCandidate.hub.label,
          coordinates: { lat: relayCandidate.hub.lat, lng: relayCandidate.hub.lng },
          role: 'relay',
        },
        destWaypoint,
      ],
    };
  }

  return {
    shipmentId: shipment.shipmentId,
    productName: shipment.productName,
    status: shipment.status,
    supplierName: shipment.supplierName,
    origin: shipment.origin,
    destination: shipment.destination,
    currentDistanceKm: directKm,
    recommendedDistanceKm: directKm,
    distanceDeltaKm: 0,
    estimatedDirectHours: baseHours,
    estimatedRecommendedHours: baseHours,
    timeSavedMinutes: 0,
    routeStrategy: 'Direct Express Corridor',
    corridorRiskScore: Math.min(45, 10 + Math.round(supplierDelayPct * 0.35)),
    confidencePct: 95,
    reason: `Direct NH corridor ${laneKey} (${directKm} km, ~${baseHours}h) is already optimal with low delay exposure.`,
    waypoints: [currentOriginWaypoint, destWaypoint],
  };
}

export async function buildSmartOptimizerOverview(
  focusShipmentId?: string
): Promise<SmartOptimizerOverview> {
  const [shipments, inventoryItems, pendingReceiptReports] = await Promise.all([
    ShipmentModel.findAll({ sortBy: 'updatedAt', sortOrder: 'desc' }),
    getEnrichedInventoryList(),
    ReportModel.findAll({ reportType: 'awaiting_receipt' }),
  ]);

  const supplierReliability = buildSupplierReliabilityMap(shipments);
  const corridorRiskByLane = new Map<string, number>();

  for (const s of shipments) {
    if (s.status === 'Delayed' || s.status === 'Missing') {
      const o = s.originLocation?.city || s.origin.split(',')[0].trim();
      const d = s.destinationLocation?.city || s.destination.split(',')[0].trim();
      const key = `${o} → ${d}`;
      corridorRiskByLane.set(key, (corridorRiskByLane.get(key) || 0) + 1);
    }
  }

  // Smart Warehouse Monitoring Items
  const warehouseItems: WarehouseMonitorActionItem[] = inventoryItems.map((item) => {
    const destHub =
      Object.values(INDIAN_CITY_HUBS).find(
        (h) => h.city.toLowerCase() === item.city.toLowerCase()
      ) || INDIAN_CITY_HUBS.bengaluru;

    const candidates = Object.values(INDIAN_CITY_HUBS)
      .filter((h) => h.key !== destHub.key)
      .map((h) => ({
        hub: h,
        distanceKm: calculateRoadDistanceKm(h, destHub),
      }))
      .sort((a, b) => a.distanceKm - b.distanceKm);

    const bestSource = candidates[0] || {
      hub: INDIAN_CITY_HUBS.mumbai,
      distanceKm: 500,
    };

    let autoActionStatus: WarehouseMonitorActionItem['autoActionStatus'] = 'Monitor Only';
    if (item.recommendation.needsReorder) {
      autoActionStatus =
        item.incomingStock > 0 ? 'Replenishment In Pipeline' : 'Ready for Auto-Restock';
    }

    return {
      productId: item.productId,
      productName: item.productName,
      sku: item.sku,
      warehouse: item.warehouse,
      city: item.city,
      riskStatus: item.prediction.riskStatus,
      availableStock: item.availableStock,
      reorderPoint: item.prediction.reorderPoint,
      daysRemaining: item.prediction.daysRemaining,
      incomingStock: item.incomingStock,
      recommendedQty: item.recommendation.recommendedReorderQty,
      estimatedCostInr: item.recommendation.estimatedReorderCostInr,
      recommendedSourceHub: bestSource.hub.label,
      recommendedSourceCityKey: bestSource.hub.key,
      distanceKm: bestSource.distanceKm,
      autoActionStatus,
    };
  });

  // Route Optimizer recommendations for active shipments
  const activeShipments = shipments.filter((s) => s.status !== 'Delivered');
  const targetShipments = focusShipmentId
    ? activeShipments.filter(
        (s) => s.shipmentId.toUpperCase() === focusShipmentId.trim().toUpperCase()
      )
    : activeShipments;

  const listToAnalyze =
    targetShipments.length > 0 ? targetShipments : activeShipments.slice(0, 12);

  const recommendations = listToAnalyze.map((s) => {
    const supStats = supplierReliability.get(s.supplierName);
    return computeRouteRecommendationForShipment(
      s,
      corridorRiskByLane,
      supStats?.delayRatePct ?? 0
    );
  });

  recommendations.sort((a, b) => b.timeSavedMinutes - a.timeSavedMinutes);

  const rerouteCandidatesCount = recommendations.filter(
    (r) => r.routeStrategy !== 'Direct Express Corridor'
  ).length;
  const totalPotentialTimeSavedMinutes = recommendations.reduce(
    (sum, r) => sum + r.timeSavedMinutes,
    0
  );

  return {
    smartWarehouse: {
      totalSkusMonitored: warehouseItems.length,
      skusNeedingAction: warehouseItems.filter((w) => w.autoActionStatus !== 'Monitor Only').length,
      autoRestockEligibleCount: warehouseItems.filter(
        (w) => w.autoActionStatus === 'Ready for Auto-Restock'
      ).length,
      inPipelineCount: warehouseItems.filter(
        (w) => w.autoActionStatus === 'Replenishment In Pipeline'
      ).length,
      items: warehouseItems,
    },
    routeOptimizer: {
      activeShipmentsAnalyzed: recommendations.length,
      rerouteCandidatesCount,
      totalPotentialTimeSavedMinutes,
      recommendations,
    },
    checkpointIntegration: {
      shipmentsTracked: shipments.length,
      suppliersEvaluated: supplierReliability.size,
      warehousesMonitored: new Set(inventoryItems.map((i) => i.warehouse)).size,
      activeExceptions: shipments.filter(
        (s) => s.status === 'Delayed' || s.status === 'Missing'
      ).length,
      pendingReceiptReports: pendingReceiptReports.length,
    },
    generatedAt: new Date().toISOString(),
  };
}

export async function executeAutoReplenishment(
  io?: SocketIOServer,
  targetProductIds?: string[]
): Promise<{
  createdShipments: IShipment[];
  skippedCount: number;
  reportId: string;
}> {
  const overview = await buildSmartOptimizerOverview();
  const eligible = overview.smartWarehouse.items.filter((item) => {
    if (item.autoActionStatus !== 'Ready for Auto-Restock') return false;
    if (targetProductIds && targetProductIds.length > 0) {
      return targetProductIds.map((p) => p.toUpperCase()).includes(item.productId);
    }
    return true;
  });

  const inventoryList = await getEnrichedInventoryList();
  const byProductId = new Map(inventoryList.map((i) => [i.productId, i]));

  const createdShipments: IShipment[] = [];

  for (const item of eligible) {
    const inv = byProductId.get(item.productId);
    if (!inv) continue;

    const destHub =
      Object.values(INDIAN_CITY_HUBS).find(
        (h) => h.city.toLowerCase() === inv.city.toLowerCase()
      ) || findNearestHub({ lat: 12.9716, lng: 77.5946 });
    const originHub =
      INDIAN_CITY_HUBS[item.recommendedSourceCityKey] || INDIAN_CITY_HUBS.mumbai;

    const qty = Math.max(inv.packSize, item.recommendedQty || inv.packSize * 4);
    const shipmentId = `DM-IN-${Math.floor(3100 + Math.random() * 6800)}`;
    const now = new Date();
    const eta = new Date(now.getTime() + inv.supplierLeadTimeDays * 86400000);
    const distanceKm = calculateRoadDistanceKm(originHub, destHub);
    const estimatedValueInr = Math.round(qty * inv.unitCostInr);

    const created = await ShipmentModel.create({
      shipmentId,
      productName: inv.productName,
      productCategory: inv.productCategory,
      quantity: qty,
      quantityUnit: inv.quantityUnit,
      estimatedValueInr,
      distanceKm,
      origin: originHub.label,
      destination: `${inv.city}, ${inv.state} (${inv.pinCode})`,
      originCoordinates: { lat: originHub.lat, lng: originHub.lng },
      destinationCoordinates: { lat: destHub.lat, lng: destHub.lng },
      currentCoordinates: { lat: originHub.lat, lng: originHub.lng },
      originLocation: toGeoLocationDetail(originHub),
      destinationLocation: toGeoLocationDetail(destHub),
      currentLocation: toGeoLocationDetail(originHub),
      supplierName: inv.supplierName,
      isDemoSupplier: inv.isDemoSupplier,
      isDemo: false,
      datasetNamespace: 'user',
      isSimulatedGps: true,
      dispatchDate: now,
      estimatedDelivery: eta,
      actualDelivery: null,
      status: 'Dispatched',
      priority:
        inv.prediction.riskStatus === 'Stockout Predicted' ||
        inv.prediction.riskStatus === 'Critical'
          ? 'Critical'
          : 'High',
      delayRisk: 'Low',
      shipmentType: 'replenishment',
      targetInventoryProductId: inv.productId,
      targetWarehouse: inv.warehouse,
      inventoryReceived: false,
      trackingHistory: [
        {
          status: 'Processing',
          location: originHub.label,
          coordinates: { lat: originHub.lat, lng: originHub.lng },
          timestamp: now,
          notes: `Smart Warehouse Optimizer triggered automatic replenishment for ${inv.productId} (${inv.prediction.riskStatus}).`,
        },
        {
          status: 'Dispatched',
          location: originHub.label,
          coordinates: { lat: originHub.lat, lng: originHub.lng },
          timestamp: now,
          notes: `Optimal source hub ${originHub.city} selected (${distanceKm} km) — dispatched ${qty} ${inv.quantityUnit}.`,
        },
      ],
    });

    createdShipments.push(created);
    emitShipmentEvent(io, 'shipment:created', created);
    await syncInventoryForShipment(created, io, 'shipment_sync');
  }

  const reportId = `RPT-OPT-${Date.now()}`;
  if (createdShipments.length > 0) {
    await ReportModel.upsert({
      reportId,
      reportType: 'warehouse_alert',
      title: `Smart Warehouse Auto-Replenishment (${createdShipments.length} order${
        createdShipments.length > 1 ? 's' : ''
      })`,
      summary: `Automatically dispatched ${createdShipments
        .map((s) => `${s.shipmentId} (${s.targetInventoryProductId})`)
        .join(', ')} using shortest-distance Indian hubs.`,
      status: 'Recorded',
      shipmentId: createdShipments[0].shipmentId,
      productId: createdShipments[0].targetInventoryProductId ?? null,
      warehouse: createdShipments[0].targetWarehouse ?? null,
      supplierName: createdShipments[0].supplierName,
      quantity: createdShipments.reduce((sum, s) => sum + s.quantity, 0),
      quantityUnit: createdShipments[0].quantityUnit,
      estimatedValueInr: createdShipments.reduce((sum, s) => sum + s.estimatedValueInr, 0),
      payload: {
        shipments: createdShipments.map((s) => ({
          shipmentId: s.shipmentId,
          productId: s.targetInventoryProductId,
          warehouse: s.targetWarehouse,
          origin: s.origin,
          destination: s.destination,
          quantity: s.quantity,
          distanceKm: s.distanceKm,
          shipmentLink: `/shipments/${s.shipmentId}`,
        })),
      },
    });
  }

  return {
    createdShipments,
    skippedCount: overview.smartWarehouse.items.length - eligible.length,
    reportId,
  };
}

export async function applyRecommendedRoute(
  shipmentIdInput: string,
  io?: SocketIOServer
): Promise<{
  shipment: IShipment;
  recommendation: ShipmentRouteRecommendation;
  reportId: string;
}> {
  const overview = await buildSmartOptimizerOverview(shipmentIdInput);
  const recommendation = overview.routeOptimizer.recommendations.find(
    (r) => r.shipmentId === shipmentIdInput.trim().toUpperCase()
  );
  const shipment = await ShipmentModel.findByIdentifier({
    shipmentId: shipmentIdInput.trim().toUpperCase(),
  });

  if (!shipment || !recommendation) {
    throw new Error(`No active route optimization candidate found for "${shipmentIdInput}".`);
  }

  const relay = recommendation.waypoints.find((w) => w.role === 'relay');
  const nextNote = relay
    ? `Optimizer applied ${recommendation.routeStrategy} via ${relay.city} (${recommendation.recommendedDistanceKm} km, saves ~${recommendation.timeSavedMinutes} min).`
    : `Optimizer verified ${recommendation.routeStrategy} (${recommendation.recommendedDistanceKm} km).`;

  const nextHistory = [
    ...shipment.trackingHistory,
    {
      status: shipment.status,
      location: relay ? relay.label : shipment.origin,
      coordinates: shipment.currentCoordinates,
      timestamp: new Date(),
      notes: nextNote,
    },
  ];

  const updated = await ShipmentModel.updateById(shipment._id, {
    distanceKm: recommendation.recommendedDistanceKm,
    delayRisk: recommendation.routeStrategy === 'Direct Express Corridor' ? shipment.delayRisk : 'Medium',
    trackingHistory: nextHistory,
  });

  if (!updated) {
    throw new Error(`Failed to update route for ${shipmentIdInput}.`);
  }

  emitShipmentEvent(io, 'shipment:updated', updated);

  const reportId = `RPT-RTE-${updated.shipmentId}-${Date.now().toString().slice(-5)}`;
  await ReportModel.upsert({
    reportId,
    reportType: 'route_optimization',
    title: `Route Optimization Applied — ${updated.shipmentId}`,
    summary: nextNote,
    status: 'Recorded',
    shipmentId: updated.shipmentId,
    productId: updated.targetInventoryProductId ?? null,
    warehouse: updated.targetWarehouse ?? null,
    supplierName: updated.supplierName,
    quantity: updated.quantity,
    quantityUnit: updated.quantityUnit,
    estimatedValueInr: updated.estimatedValueInr,
    payload: {
      shipmentLink: `/shipments/${updated.shipmentId}`,
      routeStrategy: recommendation.routeStrategy,
      waypoints: recommendation.waypoints,
      timeSavedMinutes: recommendation.timeSavedMinutes,
      recommendedDistanceKm: recommendation.recommendedDistanceKm,
    },
  });

  return { shipment: updated, recommendation, reportId };
}
