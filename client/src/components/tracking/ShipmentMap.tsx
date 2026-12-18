import { useEffect, useRef } from 'react';
import L from 'leaflet';
import type { Coordinates, Shipment, ShipmentStatus } from '@/types/shipment';

interface ShipmentMapProps {
  shipments: Shipment[];
  selectedShipmentId?: string | null;
  onSelectShipment?: (shipmentId: string) => void;
  simulatedCoordinates?: Record<string, Coordinates>;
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

// Geographic center of India
const INDIA_CENTER: L.LatLngExpression = [21.5, 78.9];
const INDIA_INITIAL_ZOOM = 5;

export function ShipmentMap({
  shipments,
  selectedShipmentId,
  onSelectShipment,
  simulatedCoordinates,
  heightClassName = 'h-[480px]',
}: ShipmentMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);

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

  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();

    // Show ONLY the selected shipment's route from Start Hub to Destination (never all locations)
    const shipment =
      shipments.find((s) => s.shipmentId === selectedShipmentId) ?? shipments[0] ?? null;

    if (!shipment) {
      map.setView(INDIA_CENTER, INDIA_INITIAL_ZOOM, { animate: true });
      return;
    }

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

    // Traveled leg (Start Hub -> Current Position)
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
        opacity: 0.6,
        dashArray: '7 7',
      }).addTo(group);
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

    // Current Shipment Position marker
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
          ${isSimulated ? 'DEMO GPS DATA' : 'VERIFIED GPS'}: ${currentCoord.lat.toFixed(4)}, ${currentCoord.lng.toFixed(4)}
        </div>
      </div>
    `);

    currentMarker.on('click', () => {
      onSelectShipment?.(shipment.shipmentId);
    });

    currentMarker.addTo(group);

    const bounds = L.latLngBounds([originLatLng, currentLatLng, destLatLng]);
    map.fitBounds(bounds, {
      padding: [65, 65],
      maxZoom: 8,
      animate: true,
    });
  }, [shipments, selectedShipmentId, onSelectShipment, simulatedCoordinates]);

  return (
    <div
      ref={containerRef}
      className={`w-full overflow-hidden rounded-xl border border-border bg-slate-100 ${heightClassName}`}
    />
  );
}
