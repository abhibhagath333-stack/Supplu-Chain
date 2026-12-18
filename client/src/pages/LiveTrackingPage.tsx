import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  Database,
  ExternalLink,
  MapPin,
  Navigation,
  Play,
  Radio,
  RefreshCw,
  Route,
  Square,
} from 'lucide-react';
import {
  ApiError,
  applyRouteOptimization,
  fetchOptimizerOverview,
  fetchShipments,
} from '@/lib/api';
import { STORAGE_KEYS, readLocalStorage, writeLocalStorage } from '@/lib/storage';
import { formatDateTime, formatInr, formatKm, formatRelativeTime } from '@/lib/utils';
import { useAppState } from '@/context/AppStateContext';
import { useToast } from '@/context/ToastContext';
import {
  SHIPMENT_STATUSES,
  type Coordinates,
  type Shipment,
  type ShipmentRouteRecommendation,
  type ShipmentStatus,
} from '@/types/shipment';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorBanner } from '@/components/shared/StatePanels';
import { DelayRiskBadge, ShipmentStatusBadge } from '@/components/shared/StatusBadge';
import { ShipmentMap } from '@/components/tracking/ShipmentMap';
import { TrackingTimeline } from '@/components/tracking/TrackingTimeline';

interface PersistedTrackingState {
  selectedId: string | null;
  statusFilter: 'All' | ShipmentStatus;
  hubFilter: string;
  showOptimalRoute: boolean;
}

function getCityFromOrigin(origin: string, city?: string): string {
  if (city && city.trim()) return city.trim();
  return origin.split(',')[0]?.split('—')[0]?.trim() || origin;
}

function haversineKm(a: Coordinates, b: Coordinates): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  return Math.round(2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h)) * 1.18);
}

export function LiveTrackingPage() {
  const {
    lastMutationVersion,
    latestSocketEvent,
    liveFeed,
    socketConnected,
    simulationState,
    simulationBusy,
    triggerSimulateLiveUpdates,
    haltSimulateLiveUpdates,
    notifyDataChanged,
  } = useAppState();
  const { toast } = useToast();
  const [searchParams] = useSearchParams();
  const focusParam = searchParams.get('focus');
  const showOptimalParam = searchParams.get('showOptimal') === '1';

  const savedState = useMemo(
    () =>
      readLocalStorage<PersistedTrackingState>(STORAGE_KEYS.TRACKING, {
        selectedId: null,
        statusFilter: 'All',
        hubFilter: 'All',
        showOptimalRoute: true,
      }),
    []
  );

  const cachedShipments = useMemo(
    () => readLocalStorage<Shipment[]>(STORAGE_KEYS.CACHE_SHIPMENTS, []),
    []
  );

  const [shipments, setShipments] = useState<Shipment[]>(cachedShipments);
  const [loading, setLoading] = useState(cachedShipments.length === 0);
  const [error, setError] = useState<{ message: string; code?: string } | null>(null);

  const [statusFilter, setStatusFilter] = useState<'All' | ShipmentStatus>(savedState.statusFilter);
  const [hubFilter, setHubFilter] = useState<string>(savedState.hubFilter || 'All');
  const [selectedId, setSelectedId] = useState<string | null>(
    focusParam || savedState.selectedId
  );
  const [showOptimalRoute, setShowOptimalRoute] = useState<boolean>(
    showOptimalParam || savedState.showOptimalRoute
  );
  const [routeRec, setRouteRec] = useState<ShipmentRouteRecommendation | null>(null);
  const [applyingRoute, setApplyingRoute] = useState(false);

  useEffect(() => {
    writeLocalStorage<PersistedTrackingState>(STORAGE_KEYS.TRACKING, {
      selectedId,
      statusFilter,
      hubFilter,
      showOptimalRoute,
    });
  }, [selectedId, statusFilter, hubFilter, showOptimalRoute]);

  const loadFleet = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      setError(null);
      try {
        const res = await fetchShipments({ limit: 100 });
        setShipments(res.shipments);
        writeLocalStorage(STORAGE_KEYS.CACHE_SHIPMENTS, res.shipments);
        setSelectedId((prev) => prev || focusParam || res.shipments[0]?.shipmentId || null);
      } catch (err) {
        if (cachedShipments.length === 0) {
          if (err instanceof ApiError) {
            setError({ message: err.message, code: err.code });
          } else {
            setError({ message: 'Unable to load fleet coordinates from backend.' });
          }
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [focusParam, cachedShipments.length]
  );

  useEffect(() => {
    void loadFleet(shipments.length > 0 && lastMutationVersion > 0);
  }, [loadFleet, lastMutationVersion]);

  useEffect(() => {
    if (!latestSocketEvent) return;
    const payloadShipment = latestSocketEvent.shipment as Shipment;
    if (!payloadShipment?.shipmentId) return;

    if (latestSocketEvent.eventType === 'shipment:deleted') {
      setShipments((prev) => {
        const next = prev.filter((s) => s.shipmentId !== payloadShipment.shipmentId);
        writeLocalStorage(STORAGE_KEYS.CACHE_SHIPMENTS, next);
        return next;
      });
      return;
    }

    setShipments((prev) => {
      const idx = prev.findIndex((s) => s.shipmentId === payloadShipment.shipmentId);
      const next =
        idx === -1
          ? [payloadShipment, ...prev]
          : prev.map((item, i) => (i === idx ? payloadShipment : item));
      writeLocalStorage(STORAGE_KEYS.CACHE_SHIPMENTS, next);
      return next;
    });

    if (latestSocketEvent.source === 'simulator' && payloadShipment.shipmentId) {
      setSelectedId(payloadShipment.shipmentId);
    }
  }, [latestSocketEvent]);

  useEffect(() => {
    if (focusParam) {
      setSelectedId(focusParam);
    }
  }, [focusParam]);

  useEffect(() => {
    if (simulationState.running && simulationState.shipmentId) {
      setSelectedId(simulationState.shipmentId);
    }
  }, [simulationState.running, simulationState.shipmentId]);

  const startHubs = useMemo(() => {
    const cities = new Set<string>();
    for (const s of shipments) {
      cities.add(getCityFromOrigin(s.origin, s.originLocation?.city));
    }
    return Array.from(cities).sort();
  }, [shipments]);

  const visibleShipments = useMemo(() => {
    return shipments.filter((s) => {
      if (statusFilter !== 'All' && s.status !== statusFilter) return false;
      if (hubFilter !== 'All') {
        const city = getCityFromOrigin(s.origin, s.originLocation?.city);
        if (city !== hubFilter) return false;
      }
      return true;
    });
  }, [shipments, statusFilter, hubFilter]);

  const selectedShipment = useMemo(() => {
    return (
      visibleShipments.find((s) => s.shipmentId === selectedId) ?? visibleShipments[0] ?? null
    );
  }, [visibleShipments, selectedId]);

  // Fetch route optimization recommendation for the selected delivery
  useEffect(() => {
    if (!selectedShipment || selectedShipment.status === 'Delivered') {
      setRouteRec(null);
      return;
    }
    let active = true;
    void fetchOptimizerOverview(selectedShipment.shipmentId)
      .then((res) => {
        if (!active) return;
        const match = res.routeOptimizer.recommendations.find(
          (r) => r.shipmentId === selectedShipment.shipmentId
        );
        setRouteRec(match ?? null);
      })
      .catch(() => {
        if (active) setRouteRec(null);
      });
    return () => {
      active = false;
    };
  }, [selectedShipment?.shipmentId, selectedShipment?.status, lastMutationVersion]);

  const routeProgress = useMemo(() => {
    if (!selectedShipment) return { pct: 0, remainingKm: 0, coveredKm: 0 };
    if (selectedShipment.status === 'Delivered') {
      const total = selectedShipment.distanceKm || 0;
      return { pct: 100, remainingKm: 0, coveredKm: total };
    }
    const covered = haversineKm(
      selectedShipment.originCoordinates,
      selectedShipment.currentCoordinates
    );
    const remaining = haversineKm(
      selectedShipment.currentCoordinates,
      selectedShipment.destinationCoordinates
    );
    const total = Math.max(1, covered + remaining);
    const pct = Math.min(98, Math.max(0, Math.round((covered / total) * 100)));
    return { pct, remainingKm: remaining, coveredKm: covered };
  }, [selectedShipment]);

  const isSelectedSimulated =
    Boolean(simulationState.running) &&
    selectedShipment?.shipmentId === simulationState.shipmentId;

  const handleApplyOptimalRoute = async () => {
    if (!selectedShipment) return;
    setApplyingRoute(true);
    try {
      const res = await applyRouteOptimization(selectedShipment.shipmentId);
      toast({
        variant: 'success',
        title: `Route updated (${res.shipment.shipmentId})`,
        description: `${res.recommendation.routeStrategy} applied and logged to Reports.`,
      });
      notifyDataChanged();
    } catch (err) {
      toast({
        variant: 'error',
        title: 'Route update failed',
        description: err instanceof Error ? err.message : 'Unable to apply optimal route.',
      });
    } finally {
      setApplyingRoute(false);
    }
  };

  if (loading) {
    return (
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <Card className="lg:col-span-4">
          <CardContent className="p-4 space-y-3">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-20 w-full" />
            ))}
          </CardContent>
        </Card>
        <div className="lg:col-span-8 space-y-4">
          <Skeleton className="h-[460px] w-full rounded-xl" />
          <Skeleton className="h-36 w-full rounded-xl" />
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <ErrorBanner
        title="Live Fleet Coordinates Unavailable"
        message={error.message}
        code={error.code}
        onRetry={() => void loadFleet(false)}
      />
    );
  }

  const eligibleSimTarget =
    selectedShipment &&
    ['Processing', 'Dispatched', 'In Transit'].includes(selectedShipment.status)
      ? selectedShipment.shipmentId
      : undefined;

  return (
    <div className="space-y-5">
      {/* Control Strip: Status + Start Hub Filter + Live Tracking Simulator */}
      <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-3.5 shadow-card lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          {(['All', ...SHIPMENT_STATUSES] as const).map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => setStatusFilter(status)}
              className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                statusFilter === status
                  ? 'bg-navy-900 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70'
              }`}
            >
              {status}
            </button>
          ))}

          <select
            value={hubFilter}
            onChange={(e) => setHubFilter(e.target.value)}
            aria-label="Filter by start hub"
            className="h-8 rounded-lg border border-border bg-slate-50 px-2.5 text-xs font-medium text-slate-700 focus:border-primary focus:bg-white focus:outline-none"
          >
            <option value="All">All Start Hubs</option>
            {startHubs.map((city) => (
              <option key={city} value={city}>
                Start Hub: {city}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setShowOptimalRoute((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition ${
              showOptimalRoute
                ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                : 'border-border bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            <Route className="h-3.5 w-3.5" />
            {showOptimalRoute ? 'Optimal Route: Shown' : 'Show Optimal Route'}
          </button>

          {simulationState.running ? (
            <Button
              size="sm"
              variant="destructive"
              disabled={simulationBusy}
              onClick={() => void haltSimulateLiveUpdates()}
            >
              <Square className="h-3.5 w-3.5" />
              Stop Live Track ({simulationState.shipmentId})
            </Button>
          ) : (
            <Button
              size="sm"
              disabled={simulationBusy || !eligibleSimTarget}
              onClick={() => void triggerSimulateLiveUpdates(eligibleSimTarget)}
              title="Stream real-time GPS checkpoints for the selected delivery"
            >
              <Play className="h-3.5 w-3.5" />
              Track Selected Live
            </Button>
          )}

          <Button size="sm" variant="outline" onClick={() => void loadFleet(false)}>
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </Button>
        </div>
      </div>

      {/* Selected Delivery Summary + Real-time Progress Bar */}
      {selectedShipment && (
        <div className="rounded-xl border border-blue-200/80 bg-blue-50/50 p-3.5 text-xs text-slate-800 space-y-2.5">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 font-mono font-bold text-primary">
                <Database className="h-3.5 w-3.5" />
                {selectedShipment.shipmentId}
              </span>
              <span className="font-semibold text-slate-900">{selectedShipment.origin}</span>
              <ArrowRight className="h-3.5 w-3.5 text-primary shrink-0" />
              <span className="font-semibold text-emerald-700">{selectedShipment.destination}</span>
            </div>
            <span className="text-[11px] text-slate-600">
              {routeProgress.pct}% complete &bull;{' '}
              {selectedShipment.status === 'Delivered'
                ? 'Arrived at destination'
                : `${formatKm(routeProgress.remainingKm)} remaining`}{' '}
              &bull; <strong>{socketConnected ? 'Real-Time Sync Active' : 'Local Cache'}</strong>
            </span>
          </div>

          <div className="h-2 w-full overflow-hidden rounded-full bg-white border border-blue-100">
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                selectedShipment.status === 'Missing'
                  ? 'bg-red-600'
                  : selectedShipment.status === 'Delayed'
                    ? 'bg-amber-500'
                    : selectedShipment.status === 'Delivered'
                      ? 'bg-emerald-600'
                      : 'bg-blue-600'
              }`}
              style={{ width: `${Math.max(4, routeProgress.pct)}%` }}
            />
          </div>
        </div>
      )}

      {visibleShipments.length === 0 ? (
        <EmptyState
          icon={Radio}
          title="No deliveries match this filter"
          description="Select another status or start hub filter to view a route on the map."
          actionLabel="Reset Filters"
          onAction={() => {
            setStatusFilter('All');
            setHubFilter('All');
          }}
        />
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Left Column: Select Delivery + Live Event Stream */}
          <div className="lg:col-span-4 space-y-5">
            <Card className="flex flex-col max-h-[420px]">
              <CardHeader className="pb-3 border-b border-border/80">
                <CardTitle className="flex items-center justify-between text-sm">
                  <span>Select Delivery ({visibleShipments.length})</span>
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-primary">
                    <Radio className="h-3.5 w-3.5" />
                    Single Route Map
                  </span>
                </CardTitle>
              </CardHeader>
              <CardContent className="flex-1 overflow-y-auto p-3 space-y-2.5">
                {visibleShipments.map((s) => {
                  const isSelected = selectedShipment?.shipmentId === s.shipmentId;
                  const isSimRow =
                    simulationState.running && s.shipmentId === simulationState.shipmentId;
                  return (
                    <button
                      key={s._id}
                      type="button"
                      onClick={() => setSelectedId(s.shipmentId)}
                      className={`w-full rounded-xl border p-3 text-left transition-all ${
                        isSelected
                          ? 'border-primary bg-blue-50/50 shadow-sm'
                          : 'border-border/80 bg-white hover:border-slate-300 hover:bg-slate-50/60'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-bold text-slate-900">
                          {s.shipmentId}
                        </span>
                        <ShipmentStatusBadge status={s.status} />
                      </div>
                      <p className="mt-1 truncate text-xs font-medium text-slate-800">
                        {s.productName}
                      </p>
                      <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                        {s.origin} &rarr; {s.destination}
                      </p>
                      <div className="mt-2 flex items-center justify-between text-[10px]">
                        <span className="text-muted-foreground">
                          {s.distanceKm ? formatKm(s.distanceKm) : s.supplierName}
                        </span>
                        <span className="font-semibold text-amber-700">
                          {isSimRow ? 'LIVE TRACKING' : s.supplierName}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </CardContent>
            </Card>

            {/* Live Socket.IO Stream Log */}
            <Card>
              <CardHeader className="pb-2.5">
                <CardTitle className="flex items-center gap-2 text-sm">
                  <Activity className="h-4 w-4 text-primary" />
                  Live Updates Feed
                </CardTitle>
                <CardDescription>
                  Real-time position &amp; status events saved to SQLite3
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2 max-h-[240px] overflow-y-auto">
                {liveFeed.length === 0 ? (
                  <p className="py-4 text-center text-xs text-muted-foreground">
                    Click &ldquo;Track Selected Live&rdquo; above to watch live route updates.
                  </p>
                ) : (
                  liveFeed.map((item) => (
                    <div
                      key={item.eventId}
                      className="rounded-lg border border-border/80 bg-slate-50/70 px-3 py-2 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[11px] font-bold text-primary">
                          {item.eventType}
                        </span>
                        <span className="text-[10px] text-muted-foreground">
                          {formatRelativeTime(item.timestamp)}
                        </span>
                      </div>
                      <p className="mt-0.5 text-slate-700">{item.message}</p>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>

          {/* Right Column: Selected Delivery Real-Time Map + Optimizer Suggestion + Timeline */}
          <div className="lg:col-span-8 space-y-5">
            <ShipmentMap
              shipments={visibleShipments}
              selectedShipmentId={selectedShipment?.shipmentId}
              onSelectShipment={(id) => setSelectedId(id)}
              recommendedWaypoints={routeRec?.waypoints ?? null}
              showRecommendedRoute={showOptimalRoute}
              heightClassName="h-[420px] lg:h-[440px]"
            />

            {/* Route Optimizer Recommendation for Selected Delivery */}
            {routeRec && (
              <Card
                className={
                  routeRec.routeStrategy === 'Direct Express Corridor'
                    ? 'border-emerald-200 bg-emerald-50/40'
                    : 'border-amber-200 bg-amber-50/50'
                }
              >
                <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-1 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1 font-bold text-slate-900">
                        <Route className="h-3.5 w-3.5 text-emerald-700" />
                        Recommended Route: {routeRec.routeStrategy}
                      </span>
                      {routeRec.timeSavedMinutes > 0 && (
                        <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                          Saves ~{routeRec.timeSavedMinutes} min
                        </span>
                      )}
                    </div>
                    <p className="text-slate-700">{routeRec.reason}</p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {routeRec.routeStrategy !== 'Direct Express Corridor' ? (
                      <Button
                        size="sm"
                        disabled={applyingRoute}
                        onClick={() => void handleApplyOptimalRoute()}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {applyingRoute ? 'Applying...' : 'Apply Optimal Route'}
                      </Button>
                    ) : (
                      <Button size="sm" variant="outline" asChild>
                        <Link to="/optimizer">View All Routes</Link>
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            )}

            {selectedShipment && (
              <>
                <Card>
                  <CardContent className="p-4 space-y-3">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-sm font-bold text-slate-900">
                            {selectedShipment.shipmentId}
                          </span>
                          <ShipmentStatusBadge status={selectedShipment.status} />
                          <DelayRiskBadge risk={selectedShipment.delayRisk} />
                          {isSelectedSimulated && (
                            <span className="rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                              LIVE SIMULATION ACTIVE
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-xs font-medium text-slate-700">
                          {selectedShipment.productName} &bull; {selectedShipment.supplierName}{' '}
                          {selectedShipment.estimatedValueInr
                            ? `• ${formatInr(selectedShipment.estimatedValueInr)}`
                            : ''}
                          {selectedShipment.distanceKm
                            ? ` • ${formatKm(selectedShipment.distanceKm)}`
                            : ''}
                        </p>
                      </div>

                      <Button size="sm" variant="outline" asChild>
                        <Link to={`/shipments/${selectedShipment.shipmentId}`}>
                          Full Details
                          <ExternalLink className="h-3.5 w-3.5" />
                        </Link>
                      </Button>
                    </div>

                    <div className="grid grid-cols-1 gap-3 border-t border-border/80 pt-3 text-xs sm:grid-cols-3">
                      <div className="flex items-start gap-2">
                        <MapPin className="mt-0.5 h-3.5 w-3.5 text-slate-700 shrink-0" />
                        <div>
                          <span className="text-muted-foreground">Start Hub Coordinates</span>
                          <p className="font-mono text-[11px] font-medium text-slate-800">
                            {selectedShipment.originCoordinates.lat.toFixed(4)},{' '}
                            {selectedShipment.originCoordinates.lng.toFixed(4)}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-start gap-2">
                        <Radio
                          className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                            isSelectedSimulated ? 'text-amber-600' : 'text-primary'
                          }`}
                        />
                        <div>
                          <span className="text-muted-foreground">
                            Current {isSelectedSimulated ? '(Live Telemetry)' : '(SQLite3)'}
                          </span>
                          <p className="font-mono text-[11px] font-semibold text-slate-900">
                            {selectedShipment.currentCoordinates.lat.toFixed(4)},{' '}
                            {selectedShipment.currentCoordinates.lng.toFixed(4)}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-start gap-2">
                        <Navigation className="mt-0.5 h-3.5 w-3.5 text-emerald-600 shrink-0" />
                        <div>
                          <span className="text-muted-foreground">Estimated Delivery</span>
                          <p className="font-medium text-slate-800">
                            {formatDateTime(selectedShipment.estimatedDelivery)}
                          </p>
                        </div>
                      </div>
                    </div>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader className="pb-3">
                    <CardTitle className="text-sm">
                      Tracking Timeline — {selectedShipment.shipmentId}
                    </CardTitle>
                    <CardDescription>
                      Milestone progression synced from SQLite3 tracking history
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <TrackingTimeline shipment={selectedShipment} />
                  </CardContent>
                </Card>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
