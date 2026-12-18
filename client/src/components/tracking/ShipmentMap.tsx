import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { STORAGE_KEYS, readLocalStorage, writeLocalStorage } from '@/lib/storage';
import type { Coordinates, RouteWaypoint, Shipment, ShipmentStatus } from '@/types/shipment';

interface ShipmentMapProps {
  shipments: Shipment[];
  selectedShipmentId?: string | null;
  onSelectShipment?: (shipmentId: string) => void;
  simulatedCoordinates?: Record<string, Coordinates>;
  recommendedWaypoints?: RouteWaypoint[] | null;
  showRecommendedRoute?: boolean;
  heightClassName?: string;
}

const STATUS_COLOR: Record<ShipmentStatus, string> = {
  Processing: '#64748B',
  Dispatched: '#6366F1',
  'In Transit': '#2563EB',
  Delayed: '#D97706',
  Delivered: '#059669',
  Missing: '#DC2626',
};

const INDIA_CENTER: L.LatLngExpression = [21.5, 78.9];
const INDIA_INITIAL_ZOOM = 5;

function routeCacheKey(points: Coordinates[]): string {
  return points.map((p) => `${p.lat.toFixed(3)},${p.lng.toFixed(3)}`).join('|');
}

async function fetchRoadGeometry(points: Coordinates[]): Promise<[number, number][] | null> {
  if (points.length < 2) return null;
  const key = routeCacheKey(points);
  const cache = readLocalStorage<Record<string, [number, number][]>>(
    STORAGE_KEYS.CACHE_ROAD_ROUTES,
    {}
  );
  if (cache[key] && cache[key].length >= 2) {
    return cache[key];
  }

  try {
    const coordStr = points.map((p) => `${p.lng},${p.lat}`).join(';');
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 3500);
    const res = await fetch(
      `https://router.project-osrm.org/route/v1/driving/${coordStr}?overview=simplified&geometries=geojson`,
      { signal: controller.signal }
    );
    window.clearTimeout(timeout);
    if (!res.ok) return null;
    const json = (await res.json()) as {
      routes?: Array<{ geometry?: { coordinates?: Array<[number, number]> } }>;
    };
    const rawCoords = json.routes?.[0]?.geometry?.coordinates;
    if (!rawCoords || rawCoords.length < 2) return null;

    // GeoJSON returns [lng, lat]; Leaflet expects [lat, lng]
    const latLngs: [number, number][] = rawCoords.map(([lng, lat]) => [lat, lng]);
    const nextCache = { ...cache, [key]: latLngs };
    // Keep cache bounded to 40 routes
    const keys = Object.keys(nextCache);
    if (keys.length > 40) {
      delete nextCache[keys[0]];
    }
    writeLocalStorage(STORAGE_KEYS.CACHE_ROAD_ROUTES, nextCache);
    return latLngs;
  } catch {
    return null;
  }
}

export function ShipmentMap({
  shipments,
  selectedShipmentId,
  onSelectShipment,
  simulatedCoordinates,
  recommendedWaypoints,
  showRecommendedRoute = false,
  heightClassName = 'h-[480px]',
}: ShipmentMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const [roadLine, setRoadLine] = useState<[number, number][] | null>(null);
  const [optimalRoadLine, setOptimalRoadLine] = useState<[number, number][] | null>(null);

  const selectedShipment =
    shipments.find((s) => s.shipmentId === selectedShipmentId) ?? shipments[0] ?? null;

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: INDIA_CENTER,
      zoom: INDIA_INITIAL_ZOOM,
      minZoom: 4,
      maxBounds: [
        [5.0, 65.0],
        [37.5, 99.0],
      ],
      zoomControl: true,
      scrollWheelZoom: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 18,
    }).addTo(map);

    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = group;

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  // Fetch road geometry for the selected delivery only
  useEffect(() => {
    let active = true;
    setRoadLine(null);
    if (!selectedShipment) return;

    void fetchRoadGeometry([
      selectedShipment.originCoordinates,
      selectedShipment.destinationCoordinates,
    ]).then((coords) => {
      if (active && coords) setRoadLine(coords);
    });

    return () => {
      active = false;
    };
  }, [
    selectedShipment?.shipmentId,
    selectedShipment?.originCoordinates.lat,
    selectedShipment?.originCoordinates.lng,
    selectedShipment?.destinationCoordinates.lat,
    selectedShipment?.destinationCoordinates.lng,
  ]);

  // Fetch road geometry for recommended optimal route when toggled on
  useEffect(() => {
    let active = true;
    setOptimalRoadLine(null);
    if (!showRecommendedRoute || !recommendedWaypoints || recommendedWaypoints.length < 2) {
      return;
    }

    void fetchRoadGeometry(recommendedWaypoints.map((w) => w.coordinates)).then((coords) => {
      if (active && coords) setOptimalRoadLine(coords);
    });

    return () => {
      active = false;
    };
  }, [showRecommendedRoute, recommendedWaypoints]);

  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();

    if (!selectedShipment) {
      map.setView(INDIA_CENTER, INDIA_INITIAL_ZOOM, { animate: true });
      return;
    }

    const shipment = selectedShipment;
    const color = STATUS_COLOR[shipment.status];
    const simCoord = simulatedCoordinates?.[shipment.shipmentId];
    const currentCoord = simCoord || shipment.currentCoordinates;
    const isSimulated = Boolean(simCoord) || shipment.isSimulatedGps !== false;

    const originLatLng: L.LatLngExpression = [
      shipment.originCoordinates.lat,
      shipment.originCoordinates.lng,
    ];
    const currentLatLng: L.LatLngExpression = [currentCoord.lat, currentCoord.lng];
    const destLatLng: L.LatLngExpression = [
      shipment.destinationCoordinates.lat,
      shipment.destinationCoordinates.lng,
    ];

    // Background road corridor outline (if road route fetched)
    if (roadLine && roadLine.length >= 2) {
      L.polyline(roadLine, {
        color: '#94A3B8',
        weight: 3,
        opacity: 0.45,
        dashArray: '4 6',
      }).addTo(group);
    }

    // Active traveled leg (Start Hub -> Current Position)
    L.polyline([originLatLng, currentLatLng], {
      color,
      weight: 4.5,
      opacity: 0.95,
    }).addTo(group);

    // Remaining leg (Current Position -> Destination)
    if (shipment.status !== 'Delivered') {
      L.polyline([currentLatLng, destLatLng], {
        color,
        weight: 3.5,
        opacity: 0.65,
        dashArray: '7 7',
      }).addTo(group);
    }

    // Recommended Efficient Route overlay (from Optimizer)
    const boundsPoints: L.LatLngExpression[] = [originLatLng, currentLatLng, destLatLng];
    if (showRecommendedRoute && recommendedWaypoints && recommendedWaypoints.length >= 2) {
      const optPoints: L.LatLngExpression[] =
        optimalRoadLine && optimalRoadLine.length >= 2
          ? optimalRoadLine
          : recommendedWaypoints.map((w) => [w.coordinates.lat, w.coordinates.lng]);

      L.polyline(optPoints, {
        color: '#10B981',
        weight: 4,
        opacity: 0.88,
        dashArray: '10 6',
      }).addTo(group);

      recommendedWaypoints
        .filter((w) => w.role === 'relay')
        .forEach((relay) => {
          const relayLatLng: L.LatLngExpression = [
            relay.coordinates.lat,
            relay.coordinates.lng,
          ];
          boundsPoints.push(relayLatLng);
          L.marker(relayLatLng, {
            icon: L.divIcon({
              className: '',
              html: `
                <div style="display:flex;align-items:center;gap:4px;transform:translate(-8px,-8px);">
                  <span style="
                    width:14px;height:14px;border-radius:9999px;
                    background:#10B981;border:2.5px solid #FFFFFF;
                    box-shadow:0 2px 6px rgba(16,185,129,0.45);display:block;
                  "></span>
                  <span style="
                    background:#065F46;color:#FFFFFF;font-size:10px;font-weight:700;
                    padding:2px 6px;border-radius:6px;white-space:nowrap;
                  ">OPTIMAL RELAY: ${relay.city}</span>
                </div>
              `,
              iconSize: [140, 22],
              iconAnchor: [7, 7],
            }),
          })
            .bindTooltip(`Recommended Relay Hub: ${relay.label}`, { direction: 'top' })
            .addTo(group);
        });
    }

    // Start Hub pin
    const startIcon = L.divIcon({
      className: '',
      html: `
        <div style="display:flex;align-items:center;gap:4px;transform:translate(-10px,-10px);">
          <span style="
            width:16px;height:16px;border-radius:9999px;
            background:#0F172A;border:3px solid #FFFFFF;
            box-shadow:0 2px 6px rgba(15,23,42,0.45);display:block;
          "></span>
          <span style="
            background:#0F172A;color:#FFFFFF;font-size:10px;font-weight:700;
            padding:2px 6px;border-radius:6px;white-space:nowrap;
            box-shadow:0 2px 6px rgba(15,23,42,0.25);
          ">START</span>
        </div>
      `,
      iconSize: [70, 22],
      iconAnchor: [8, 8],
    });

    L.marker(originLatLng, { icon: startIcon })
      .bindTooltip(`Start Hub: ${shipment.origin}`, { direction: 'top', offset: [0, -8] })
      .addTo(group);

    // Destination Hub pin
    const destIcon = L.divIcon({
      className: '',
      html: `
        <div style="display:flex;align-items:center;gap:4px;transform:translate(-10px,-10px);">
          <span style="
            width:16px;height:16px;border-radius:9999px;
            background:#059669;border:3px solid #FFFFFF;
            box-shadow:0 2px 6px rgba(5,150,105,0.45);display:block;
          "></span>
          <span style="
            background:#059669;color:#FFFFFF;font-size:10px;font-weight:700;
            padding:2px 6px;border-radius:6px;white-space:nowrap;
            box-shadow:0 2px 6px rgba(5,150,105,0.25);
          ">DEST</span>
        </div>
      `,
      iconSize: [64, 22],
      iconAnchor: [8, 8],
    });

    L.marker(destLatLng, { icon: destIcon })
      .bindTooltip(`Destination: ${shipment.destination}`, { direction: 'top', offset: [0, -8] })
      .addTo(group);

    // Current Selected Delivery Position marker
    const iconHtml = `
      <div class="chainsight-marker-pulse" style="width:28px;height:28px;">
        ${
          shipment.status === 'In Transit' || shipment.status === 'Missing'
            ? `<span class="chainsight-marker-ring" style="background:${color}33;border:1.5px solid ${color};"></span>`
            : ''
        }
        <span style="
          position:relative;
          width:16px;
          height:16px;
          border-radius:9999px;
          background:${color};
          border:2.5px solid ${isSimulated ? '#F59E0B' : '#FFFFFF'};
          box-shadow:0 2px 8px rgba(11,22,44,0.35);
          display:block;
        "></span>
      </div>
    `;

    const currentMarker = L.marker(currentLatLng, {
      icon: L.divIcon({
        className: '',
        html: iconHtml,
        iconSize: [28, 28],
        iconAnchor: [14, 14],
      }),
    });

    currentMarker.bindPopup(`
      <div style="min-width:230px;font-family:Inter,sans-serif;">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">
          <strong style="font-size:12px;color:#0f172a;font-family:JetBrains Mono,monospace;">${shipment.shipmentId}</strong>
          <span style="font-size:11px;font-weight:600;color:${color};">${shipment.status}</span>
        </div>
        <div style="font-size:12px;color:#334155;font-weight:500;margin-bottom:2px;">
          ${shipment.productName}
        </div>
        <div style="font-size:11px;color:#64748b;margin-bottom:4px;">
          ${shipment.origin} &rarr; ${shipment.destination}
        </div>
        ${
          shipment.distanceKm
            ? `<div style="font-size:11px;color:#334155;margin-bottom:4px;">Route Distance: <strong>${shipment.distanceKm} km</strong></div>`
            : ''
        }
        <div style="font-size:10px;font-weight:700;color:${isSimulated ? '#b45309' : '#047857'};border-top:1px solid #e2e8f0;padding-top:4px;">
          LIVE TELEMETRY: ${currentCoord.lat.toFixed(4)}, ${currentCoord.lng.toFixed(4)}
        </div>
      </div>
    `);

    currentMarker.on('click', () => {
      onSelectShipment?.(shipment.shipmentId);
    });

    currentMarker.addTo(group);

    const bounds = L.latLngBounds(boundsPoints);
    map.fitBounds(bounds, {
      padding: [65, 65],
      maxZoom: 8,
      animate: true,
    });
  }, [
    selectedShipment,
    onSelectShipment,
    simulatedCoordinates,
    roadLine,
    optimalRoadLine,
    showRecommendedRoute,
    recommendedWaypoints,
  ]);

  return (
    <div
      ref={containerRef}
      className={`w-full overflow-hidden rounded-xl border border-border bg-slate-100 ${heightClassName}`}
    />
  );
}
