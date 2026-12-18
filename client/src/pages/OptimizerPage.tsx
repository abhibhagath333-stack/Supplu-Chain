import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  GitBranch,
  Handshake,
  MapPin,
  Radar,
  RefreshCw,
  Route,
  Sparkles,
  Truck,
  Warehouse,
  Zap,
} from 'lucide-react';
import {
  ApiError,
  applyRouteOptimization,
  fetchOptimizerOverview,
  triggerAutoReplenish,
} from '@/lib/api';
import { STORAGE_KEYS, readLocalStorage, writeLocalStorage } from '@/lib/storage';
import { formatInr, formatKm, formatNumber } from '@/lib/utils';
import { useAppState } from '@/context/AppStateContext';
import { useToast } from '@/context/ToastContext';
import type {
  ShipmentRouteRecommendation,
  SmartOptimizerOverview,
  WarehouseMonitorActionItem,
} from '@/types/shipment';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { EmptyState, ErrorBanner } from '@/components/shared/StatePanels';
import { InventoryRiskBadge, ShipmentStatusBadge } from '@/components/shared/StatusBadge';
import type { InventoryRiskCategory } from '@/types/inventory';

interface PersistedOptimizerFilters {
  activeTab: 'warehouse' | 'routes' | 'integrate';
}

export function OptimizerPage() {
  const { lastMutationVersion, notifyDataChanged } = useAppState();
  const { toast } = useToast();
  const navigate = useNavigate();

  const savedFilters = useMemo(
    () =>
      readLocalStorage<PersistedOptimizerFilters>(STORAGE_KEYS.OPTIMIZER_FILTERS, {
        activeTab: 'warehouse',
      }),
    []
  );

  const cachedData = useMemo(
    () => readLocalStorage<SmartOptimizerOverview | null>(STORAGE_KEYS.CACHE_OPTIMIZER, null),
    []
  );

  const [data, setData] = useState<SmartOptimizerOverview | null>(cachedData);
  const [activeTab, setActiveTab] = useState<'warehouse' | 'routes' | 'integrate'>(
    savedFilters.activeTab
  );
  const [loading, setLoading] = useState(cachedData === null);
  const [error, setError] = useState<{ message: string; code?: string } | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  useEffect(() => {
    writeLocalStorage<PersistedOptimizerFilters>(STORAGE_KEYS.OPTIMIZER_FILTERS, { activeTab });
  }, [activeTab]);

  const loadOptimizer = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      setError(null);
      try {
        const res = await fetchOptimizerOverview();
        setData(res);
        writeLocalStorage(STORAGE_KEYS.CACHE_OPTIMIZER, res);
      } catch (err) {
        if (!cachedData) {
          if (err instanceof ApiError) {
            setError({ message: err.message, code: err.code });
          } else {
            setError({ message: 'Unable to load Smart Warehouse & Route Optimizer.' });
          }
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [cachedData]
  );

  useEffect(() => {
    void loadOptimizer(data !== null && lastMutationVersion > 0);
  }, [loadOptimizer, lastMutationVersion]);

  const handleAutoReplenish = async (productIds?: string[], key = 'all') => {
    setBusyKey(key);
    try {
      const res = await triggerAutoReplenish(productIds);
      if (res.createdShipments.length > 0) {
        toast({
          variant: 'success',
          title: `Auto-Replenish Dispatched (${res.createdShipments.length})`,
          description: `Created ${res.createdShipments.map((s) => s.shipmentId).join(', ')} using optimal hubs and saved report ${res.reportId}.`,
        });
      } else {
        toast({
          variant: 'info',
          title: 'All critical SKUs covered',
          description: 'Eligible low-stock SKUs already have incoming shipments in transit.',
        });
      }
      notifyDataChanged();
    } catch (err) {
      toast({
        variant: 'error',
        title: 'Auto-replenish failed',
        description: err instanceof Error ? err.message : 'Unable to dispatch auto-replenishment.',
      });
    } finally {
      setBusyKey(null);
    }
  };

  const handleApplyRoute = async (rec: ShipmentRouteRecommendation) => {
    setBusyKey(rec.shipmentId);
    try {
      const res = await applyRouteOptimization(rec.shipmentId);
      toast({
        variant: 'success',
        title: `Route Applied (${res.shipment.shipmentId})`,
        description: `${res.recommendation.routeStrategy} saved to SQLite3 and logged in Reports.`,
      });
      notifyDataChanged();
    } catch (err) {
      toast({
        variant: 'error',
        title: 'Route update failed',
        description: err instanceof Error ? err.message : 'Unable to apply route optimization.',
      });
    } finally {
      setBusyKey(null);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-32 w-full rounded-xl" />
          ))}
        </div>
        <Skeleton className="h-96 w-full rounded-xl" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <ErrorBanner
        title="Smart Optimizer Unavailable"
        message={error?.message || 'Unable to compute warehouse and route optimizations.'}
        code={error?.code}
        onRetry={() => void loadOptimizer(false)}
      />
    );
  }

  const actionableWarehouseItems: WarehouseMonitorActionItem[] =
    data.smartWarehouse.items.filter((i) => i.autoActionStatus !== 'Monitor Only');

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-bold tracking-tight text-slate-900">
            Smart Warehouse &amp; Supply Chain Optimizer
          </h2>
          <p className="text-xs text-muted-foreground">
            Automate inventory monitoring and recommend efficient delivery and distribution routes.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            disabled={busyKey === 'all' || data.smartWarehouse.autoRestockEligibleCount === 0}
            onClick={() => void handleAutoReplenish(undefined, 'all')}
          >
            <Zap className="h-3.5 w-3.5" />
            {busyKey === 'all'
              ? 'Dispatching...'
              : `Auto-Replenish Critical (${data.smartWarehouse.autoRestockEligibleCount})`}
          </Button>
          <Button variant="outline" size="sm" onClick={() => void loadOptimizer(false)}>
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </Button>
        </div>
      </div>

      {/* Checkpoint 4 Three Pillars */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Card
          className="cursor-pointer border-t-2 border-t-blue-600 transition hover:shadow-md"
          onClick={() => setActiveTab('warehouse')}
        >
          <CardContent className="p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
                  <Warehouse className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Smart Warehouse</h3>
                  <p className="text-xs text-muted-foreground">
                    Inventory monitored automatically.
                  </p>
                </div>
              </div>
              <span className="text-xl font-bold text-blue-700">
                {data.smartWarehouse.skusNeedingAction}
              </span>
            </div>
            <p className="mt-3 text-[11px] text-slate-600">
              {data.smartWarehouse.autoRestockEligibleCount} ready for auto-restock &bull;{' '}
              {data.smartWarehouse.inPipelineCount} already incoming
            </p>
          </CardContent>
        </Card>

        <Card
          className="cursor-pointer border-t-2 border-t-red-600 transition hover:shadow-md"
          onClick={() => setActiveTab('routes')}
        >
          <CardContent className="p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-red-50 text-red-600">
                  <Route className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Optimizer</h3>
                  <p className="text-xs text-muted-foreground">Efficient delivery routes.</p>
                </div>
              </div>
              <span className="text-xl font-bold text-red-700">
                {data.routeOptimizer.rerouteCandidatesCount}
              </span>
            </div>
            <p className="mt-3 text-[11px] text-slate-600">
              {data.routeOptimizer.activeShipmentsAnalyzed} active routes analyzed &bull; ~
              {data.routeOptimizer.totalPotentialTimeSavedMinutes} min potential savings
            </p>
          </CardContent>
        </Card>

        <Card
          className="cursor-pointer border-t-2 border-t-amber-500 transition hover:shadow-md"
          onClick={() => setActiveTab('integrate')}
        >
          <CardContent className="p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-50 text-amber-700">
                  <GitBranch className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Integrate</h3>
                  <p className="text-xs text-muted-foreground">
                    All four checkpoints as one system.
                  </p>
                </div>
              </div>
              <span className="text-xl font-bold text-emerald-700">4 / 4</span>
            </div>
            <p className="mt-3 text-[11px] text-slate-600">
              {data.checkpointIntegration.shipmentsTracked} shipments &bull;{' '}
              {data.checkpointIntegration.suppliersEvaluated} suppliers &bull;{' '}
              {data.checkpointIntegration.pendingReceiptReports} pending receipt reports
            </p>
          </CardContent>
        </Card>
      </section>

      <Tabs
        value={activeTab}
        onValueChange={(v) => setActiveTab(v as 'warehouse' | 'routes' | 'integrate')}
      >
        <TabsList>
          <TabsTrigger value="warehouse">
            Smart Warehouse ({actionableWarehouseItems.length})
          </TabsTrigger>
          <TabsTrigger value="routes">
            Delivery Route Optimizer ({data.routeOptimizer.recommendations.length})
          </TabsTrigger>
          <TabsTrigger value="integrate">Unified System Integration</TabsTrigger>
        </TabsList>

        {/* Tab 1: Smart Warehouse */}
        <TabsContent value="warehouse" className="space-y-4">
          {actionableWarehouseItems.length === 0 ? (
            <EmptyState
              icon={CheckCircle2}
              title="All warehouse stock levels are healthy"
              description="Automatic inventory monitoring found zero SKUs below Reorder Point."
            />
          ) : (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {actionableWarehouseItems.map((item) => (
                <Card key={item.productId} className="overflow-hidden">
                  <CardContent className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-bold text-slate-900">
                            {item.productId}
                          </span>
                          <InventoryRiskBadge status={item.riskStatus as InventoryRiskCategory} />
                        </div>
                        <p className="mt-1 text-xs font-semibold text-slate-900">
                          {item.productName}
                        </p>
                        <p className="text-[11px] text-muted-foreground">{item.warehouse}</p>
                      </div>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold border ${
                          item.autoActionStatus === 'Ready for Auto-Restock'
                            ? 'border-blue-200 bg-blue-50 text-blue-700'
                            : 'border-emerald-200 bg-emerald-50 text-emerald-700'
                        }`}
                      >
                        {item.autoActionStatus}
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-2 rounded-lg border border-border/80 bg-slate-50/70 p-2.5 text-xs">
                      <div>
                        <span className="text-[11px] text-muted-foreground">Available / ROP</span>
                        <p className="font-semibold text-slate-900">
                          {formatNumber(item.availableStock)} / {formatNumber(item.reorderPoint)}
                        </p>
                      </div>
                      <div>
                        <span className="text-[11px] text-muted-foreground">Runout</span>
                        <p className="font-semibold text-slate-900">
                          {item.daysRemaining !== null ? `${item.daysRemaining}d` : '—'}
                        </p>
                      </div>
                      <div>
                        <span className="text-[11px] text-muted-foreground">Optimal Source</span>
                        <p className="truncate font-semibold text-slate-900">
                          {item.recommendedSourceHub.split(',')[0]} ({formatKm(item.distanceKm)})
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1">
                      <div className="text-xs text-slate-700">
                        Recommended:{' '}
                        <strong>+{formatNumber(item.recommendedQty)} units</strong> (
                        {formatInr(item.estimatedCostInr)})
                      </div>
                      {item.autoActionStatus === 'Ready for Auto-Restock' ? (
                        <Button
                          size="sm"
                          disabled={busyKey === item.productId}
                          onClick={() =>
                            void handleAutoReplenish([item.productId], item.productId)
                          }
                        >
                          <Sparkles className="h-3.5 w-3.5" />
                          {busyKey === item.productId ? 'Dispatching...' : 'Auto-Dispatch'}
                        </Button>
                      ) : (
                        <Button size="sm" variant="outline" asChild>
                          <Link to="/inventory-predictor">In Pipeline</Link>
                        </Button>
                      )}
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>

        {/* Tab 2: Route Optimizer */}
        <TabsContent value="routes" className="space-y-4">
          {data.routeOptimizer.recommendations.length === 0 ? (
            <EmptyState
              icon={Route}
              title="No active delivery routes to optimize"
              description="Create or dispatch a shipment to evaluate efficient route alternatives."
            />
          ) : (
            <div className="space-y-3.5">
              {data.routeOptimizer.recommendations.map((rec) => {
                const isReroute = rec.routeStrategy !== 'Direct Express Corridor';
                return (
                  <Card
                    key={rec.shipmentId}
                    className={isReroute ? 'border-amber-200 bg-amber-50/25' : ''}
                  >
                    <CardContent className="p-4 space-y-3">
                      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <Link
                              to={`/shipments/${rec.shipmentId}`}
                              className="font-mono text-xs font-bold text-primary hover:underline"
                            >
                              {rec.shipmentId}
                            </Link>
                            <ShipmentStatusBadge status={rec.status} />
                            <span
                              className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                                isReroute
                                  ? 'border-amber-300 bg-amber-50 text-amber-800'
                                  : 'border-emerald-200 bg-emerald-50 text-emerald-700'
                              }`}
                            >
                              {rec.routeStrategy}
                            </span>
                            {rec.timeSavedMinutes > 0 && (
                              <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                                Saves ~{rec.timeSavedMinutes} min
                              </span>
                            )}
                          </div>
                          <p className="text-xs font-semibold text-slate-900">
                            {rec.productName} &bull; {rec.supplierName}
                          </p>
                          <p className="text-xs text-slate-600">{rec.reason}</p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              navigate(`/live-tracking?focus=${rec.shipmentId}&showOptimal=1`)
                            }
                          >
                            <MapPin className="h-3.5 w-3.5 text-primary" />
                            Track on Map
                          </Button>
                          {isReroute && (
                            <Button
                              size="sm"
                              disabled={busyKey === rec.shipmentId}
                              onClick={() => void handleApplyRoute(rec)}
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              {busyKey === rec.shipmentId ? 'Applying...' : 'Apply Route'}
                            </Button>
                          )}
                        </div>
                      </div>

                      {/* Route Waypoints */}
                      <div className="flex flex-wrap items-center gap-2 border-t border-border/80 pt-2.5 text-xs">
                        {rec.waypoints.map((wp, idx) => (
                          <div key={`${wp.city}-${idx}`} className="flex items-center gap-2">
                            <span
                              className={`rounded-md px-2 py-0.5 font-medium ${
                                wp.role === 'relay'
                                  ? 'bg-emerald-100 text-emerald-800 font-semibold'
                                  : wp.role === 'destination'
                                    ? 'bg-slate-100 text-slate-900'
                                    : 'bg-navy-900 text-white'
                              }`}
                            >
                              {wp.role === 'relay' ? `Relay: ${wp.city}` : wp.city}
                            </span>
                            {idx < rec.waypoints.length - 1 && (
                              <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
                            )}
                          </div>
                        ))}
                        <span className="ml-auto text-[11px] text-muted-foreground">
                          {formatKm(rec.recommendedDistanceKm)} &bull; ~
                          {rec.estimatedRecommendedHours}h est. transit
                        </span>
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </TabsContent>

        {/* Tab 3: Unified Checkpoint Integration */}
        <TabsContent value="integrate">
          <Card>
            <CardHeader>
              <CardTitle>Connected 4-Checkpoint Supply Chain System</CardTitle>
              <CardDescription>
                Every module reads and writes to the same SQLite3 database + Socket.IO real-time
                bus
              </CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
              <Link
                to="/live-tracking"
                className="rounded-xl border border-border bg-slate-50/70 p-4 transition hover:border-primary hover:bg-white"
              >
                <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <Radar className="h-4 w-4 text-primary" />
                  1. Live Tracking
                </div>
                <p className="mt-1.5 text-xs text-muted-foreground">
                  {data.checkpointIntegration.shipmentsTracked} deliveries tracked with live
                  selected-route map telemetry.
                </p>
              </Link>

              <Link
                to="/suppliers"
                className="rounded-xl border border-border bg-slate-50/70 p-4 transition hover:border-primary hover:bg-white"
              >
                <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <Handshake className="h-4 w-4 text-emerald-600" />
                  2. Supplier Scorecard
                </div>
                <p className="mt-1.5 text-xs text-muted-foreground">
                  {data.checkpointIntegration.suppliersEvaluated} suppliers scored on delivery
                  Performance and Reliability.
                </p>
              </Link>

              <Link
                to="/inventory-predictor"
                className="rounded-xl border border-border bg-slate-50/70 p-4 transition hover:border-primary hover:bg-white"
              >
                <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <Truck className="h-4 w-4 text-amber-600" />
                  3. Smart Warehouse
                </div>
                <p className="mt-1.5 text-xs text-muted-foreground">
                  {data.checkpointIntegration.warehousesMonitored} warehouses auto-monitored for
                  shortages &amp; ROP triggers.
                </p>
              </Link>

              <Link
                to="/reports"
                className="rounded-xl border border-border bg-slate-50/70 p-4 transition hover:border-primary hover:bg-white"
              >
                <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <ClipboardCheck className="h-4 w-4 text-blue-600" />
                  4. Reports &amp; Receipts
                </div>
                <p className="mt-1.5 text-xs text-muted-foreground">
                  {data.checkpointIntegration.pendingReceiptReports} pending warehouse receipt
                  report(s) stored in Reports.
                </p>
              </Link>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
