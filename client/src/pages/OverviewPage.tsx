import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertOctagon,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Globe,
  Handshake,
  MapPin,
  Package,
  Play,
  Radio,
  RefreshCw,
  Route,
  Square,
  Truck,
  Warehouse,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ApiError, fetchAlerts, fetchOverviewAnalytics, fetchSupplierScorecard } from '@/lib/api';
import { STORAGE_KEYS, readLocalStorage, writeLocalStorage } from '@/lib/storage';
import {
  formatDateTime,
  formatInr,
  formatKm,
  formatNumber,
  formatRelativeTime,
} from '@/lib/utils';
import { useAppState } from '@/context/AppStateContext';
import type {
  OverviewAnalytics,
  ShipmentStatus,
  SupplierScorecardResponse,
  SupplyAlert,
} from '@/types/shipment';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorBanner } from '@/components/shared/StatePanels';
import {
  AlertSeverityBadge,
  DelayRiskBadge,
  ShipmentStatusBadge,
} from '@/components/shared/StatusBadge';

const STATUS_COLORS: Record<ShipmentStatus, string> = {
  Processing: '#64748B',
  Dispatched: '#6366F1',
  'In Transit': '#2563EB',
  Delayed: '#D97706',
  Delivered: '#059669',
  Missing: '#DC2626',
};

export function OverviewPage() {
  const {
    lastMutationVersion,
    simulationState,
    simulationBusy,
    triggerSimulateLiveUpdates,
    haltSimulateLiveUpdates,
  } = useAppState();
  const navigate = useNavigate();

  const cachedOverview = useMemo(
    () => readLocalStorage<OverviewAnalytics | null>(STORAGE_KEYS.CACHE_OVERVIEW, null),
    []
  );
  const cachedSuppliers = useMemo(
    () => readLocalStorage<SupplierScorecardResponse | null>(STORAGE_KEYS.CACHE_SUPPLIERS, null),
    []
  );
  const cachedAlerts = useMemo(
    () =>
      readLocalStorage<{ alerts: SupplyAlert[] }>(STORAGE_KEYS.CACHE_ALERTS, { alerts: [] }).alerts,
    []
  );

  const [analytics, setAnalytics] = useState<OverviewAnalytics | null>(cachedOverview);
  const [supplierScorecard, setSupplierScorecard] = useState<SupplierScorecardResponse | null>(
    cachedSuppliers
  );
  const [alerts, setAlerts] = useState<SupplyAlert[]>(cachedAlerts);
  const [loading, setLoading] = useState(cachedOverview === null);
  const [error, setError] = useState<{ message: string; code?: string } | null>(null);

  const loadData = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      setError(null);
      try {
        const [overviewData, alertsRes, scorecardData] = await Promise.all([
          fetchOverviewAnalytics(),
          fetchAlerts(),
          fetchSupplierScorecard(),
        ]);
        setAnalytics(overviewData);
        setAlerts(alertsRes.alerts);
        setSupplierScorecard(scorecardData);
        writeLocalStorage(STORAGE_KEYS.CACHE_OVERVIEW, overviewData);
        writeLocalStorage(STORAGE_KEYS.CACHE_SUPPLIERS, scorecardData);
      } catch (err) {
        if (!cachedOverview) {
          if (err instanceof ApiError) {
            setError({ message: err.message, code: err.code });
          } else {
            setError({ message: 'Failed to load overview analytics from backend.' });
          }
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [cachedOverview]
  );

  useEffect(() => {
    void loadData(analytics !== null);
  }, [loadData, lastMutationVersion]);

  const distributionData = useMemo(() => {
    if (!analytics) return [];
    return (Object.entries(analytics.statusBreakdown) as Array<[ShipmentStatus, number]>)
      .map(([name, value]) => ({
        name,
        value,
        color: STATUS_COLORS[name],
      }))
      .filter((item) => item.value > 0);
  }, [analytics]);

  const regionalData = useMemo(() => {
    if (!analytics) return [];
    return (analytics.regionalDistribution || []).map((item) => ({
      region: item.region,
      shipments: item.shipments,
      valueLakhs: Number((item.valueInr / 100000).toFixed(1)),
    }));
  }, [analytics]);

  const criticalAlerts = useMemo(() => {
    return alerts
      .filter((a) => a.severity === 'Critical')
      .concat(alerts.filter((a) => a.severity !== 'Critical'));
  }, [alerts]);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {Array.from({ length: 5 }).map((_, i) => (
            <Card key={i}>
              <CardContent className="p-5 space-y-3">
                <Skeleton className="h-3.5 w-24" />
                <Skeleton className="h-8 w-16" />
                <Skeleton className="h-3 w-28" />
              </CardContent>
            </Card>
          ))}
        </div>
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
          <Card className="xl:col-span-5">
            <CardContent className="p-6">
              <Skeleton className="h-[280px] w-full" />
            </CardContent>
          </Card>
          <Card className="xl:col-span-7">
            <CardContent className="p-6">
              <Skeleton className="h-[280px] w-full" />
            </CardContent>
          </Card>
        </div>
      </div>
    );
  }

  if (error || !analytics) {
    return (
      <div className="space-y-4">
        <ErrorBanner
          title="Overview Data Unavailable"
          message={error?.message || 'Unable to retrieve backend analytics.'}
          code={error?.code}
          onRetry={() => void loadData(false)}
        />
      </div>
    );
  }

  const kpis = [
    {
      label: 'Total Indian Shipments',
      value: analytics.totalShipments,
      subtext: `${formatInr(analytics.totalValueInr)} cargo · ${formatKm(analytics.totalDistanceKm)}`,
      icon: Package,
      iconBg: 'bg-slate-100 text-slate-700',
      borderAccent: 'border-t-slate-400',
    },
    {
      label: 'Delivered Shipments',
      value: analytics.statusBreakdown.Delivered,
      subtext: `${analytics.onTimeDeliveryRate}% on-time SLA rate`,
      icon: CheckCircle2,
      iconBg: 'bg-emerald-50 text-emerald-600',
      borderAccent: 'border-t-emerald-500',
    },
    {
      label: 'In-Transit Shipments',
      value: analytics.statusBreakdown['In Transit'],
      subtext: `${analytics.statusBreakdown.Dispatched} dispatched · ${analytics.statusBreakdown.Processing} processing`,
      icon: Truck,
      iconBg: 'bg-blue-50 text-blue-600',
      borderAccent: 'border-t-blue-600',
    },
    {
      label: 'Delayed Shipments',
      value: analytics.statusBreakdown.Delayed,
      subtext: `${analytics.delayRiskBreakdown.High} high-risk loads`,
      icon: Clock,
      iconBg: 'bg-amber-50 text-amber-600',
      borderAccent: 'border-t-amber-500',
    },
    {
      label: 'Missing Shipments',
      value: analytics.statusBreakdown.Missing,
      subtext: `${analytics.activeAlertsCount} active alerts open`,
      icon: AlertOctagon,
      iconBg: 'bg-red-50 text-red-600',
      borderAccent: 'border-t-red-600',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Top Action & India Network Strip */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-[11px] font-bold tracking-wider text-blue-800">
            <Globe className="h-3.5 w-3.5" />
            UNIFIED SUPPLY CHAIN CONTROL
          </span>
          <span className="text-xs text-muted-foreground">
            Live SQLite3 + Local Storage (IST · INR · km)
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Button variant="outline" size="sm" asChild>
            <Link to="/optimizer">
              <Route className="h-3.5 w-3.5 text-primary" />
              Route Optimizer
            </Link>
          </Button>
          <Button variant="outline" size="sm" asChild>
            <Link to="/reports">
              <ClipboardCheck className="h-3.5 w-3.5 text-emerald-600" />
              Reports
            </Link>
          </Button>
          {simulationState.running ? (
            <Button
              size="sm"
              variant="destructive"
              disabled={simulationBusy}
              onClick={() => void haltSimulateLiveUpdates()}
            >
              <Square className="h-3.5 w-3.5" />
              Stop Simulation ({simulationState.shipmentId})
            </Button>
          ) : (
            <Button
              size="sm"
              disabled={simulationBusy}
              onClick={() => void triggerSimulateLiveUpdates()}
            >
              <Play className="h-3.5 w-3.5" />
              Simulate Live Updates
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={() => void loadData(false)}>
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </Button>
        </div>
      </div>

      {/* KPI Metrics Row */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <Card key={kpi.label} className={`border-t-2 ${kpi.borderAccent}`}>
              <CardContent className="p-5">
                <div className="flex items-start justify-between">
                  <div>
                    <p className="text-xs font-medium text-muted-foreground">{kpi.label}</p>
                    <p className="mt-2 text-3xl font-bold tracking-tight text-slate-900">
                      {kpi.value}
                    </p>
                  </div>
                  <div className={`rounded-lg p-2.5 ${kpi.iconBg}`}>
                    <Icon className="h-4 w-4" />
                  </div>
                </div>
                <p className="mt-2 text-[11px] text-muted-foreground">{kpi.subtext}</p>
              </CardContent>
            </Card>
          );
        })}
      </section>

      {/* Charts Row: Shipment Status Distribution + Regional Indian Distribution */}
      <section className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <Card className="xl:col-span-5">
          <CardHeader className="pb-2">
            <CardTitle>Shipment Status Distribution</CardTitle>
            <CardDescription>
              Live SQLite3 breakdown across {analytics.totalShipments} Indian shipments
            </CardDescription>
          </CardHeader>
          <CardContent>
            {distributionData.length === 0 ? (
              <EmptyState
                icon={Package}
                title="No shipments in database"
                description="Register or seed shipments to visualize status distribution."
              />
            ) : (
              <div className="h-[290px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={distributionData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="46%"
                      innerRadius={62}
                      outerRadius={92}
                      paddingAngle={3}
                    >
                      {distributionData.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        borderRadius: '10px',
                        border: '1px solid #E2E8F0',
                        fontSize: '12px',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="xl:col-span-7">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <div>
              <CardTitle>Regional Shipment Distribution (India)</CardTitle>
              <CardDescription className="mt-1">
                Shipments &amp; cargo value (₹ Lakhs) by Indian logistics zone &bull;{' '}
                <strong className="text-emerald-700">{analytics.onTimeDeliveryRate}%</strong>{' '}
                on-time delivery rate
              </CardDescription>
            </div>
            <Button variant="outline" size="sm" asChild>
              <Link to="/live-tracking" className="gap-1.5">
                <Radio className="h-3.5 w-3.5 text-primary" />
                India Map
              </Link>
            </Button>
          </CardHeader>
          <CardContent>
            {regionalData.length === 0 ? (
              <EmptyState
                icon={Truck}
                title="No regional telemetry yet"
                description="Add shipments to analyze regional Indian distribution."
              />
            ) : (
              <div className="h-[290px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={regionalData} barGap={6}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                    <XAxis
                      dataKey="region"
                      tick={{ fontSize: 11, fill: '#64748B' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fontSize: 11, fill: '#64748B' }}
                      axisLine={false}
                      tickLine={false}
                      width={36}
                    />
                    <Tooltip
                      cursor={{ fill: 'rgba(226, 232, 240, 0.35)' }}
                      contentStyle={{
                        borderRadius: '10px',
                        border: '1px solid #E2E8F0',
                        fontSize: '12px',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }} />
                    <Bar
                      dataKey="shipments"
                      name="Shipments"
                      fill="#2563EB"
                      radius={[4, 4, 0, 0]}
                      maxBarSize={36}
                    />
                    <Bar
                      dataKey="valueLakhs"
                      name="Cargo Value (₹ Lakhs)"
                      fill="#059669"
                      radius={[4, 4, 0, 0]}
                      maxBarSize={36}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>
      </section>

      {/* Corridors & City Activity Row */}
      <section className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Active Indian Distribution Corridors */}
        <Card className="xl:col-span-6">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2">
              <Route className="h-4 w-4 text-primary" />
              Active Indian Distribution Corridors
            </CardTitle>
            <CardDescription>
              High-traffic intercity paper freight lanes (distances in km)
            </CardDescription>
          </CardHeader>
          <CardContent>
            {!analytics.topCorridors || analytics.topCorridors.length === 0 ? (
              <EmptyState
                icon={Route}
                title="No corridors recorded"
                description="Register shipments to track intercity corridors."
              />
            ) : (
              <div className="divide-y divide-border/80">
                {analytics.topCorridors.map((c) => (
                  <div
                    key={c.corridor}
                    className="flex items-center justify-between gap-3 py-2.5 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900 truncate">{c.corridor}</p>
                      <p className="text-[11px] text-muted-foreground">
                        {formatKm(c.distanceKm)} &bull; {c.shipments} shipment(s)
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {c.activeCount > 0 && (
                        <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-700 border border-blue-200">
                          {c.activeCount} active
                        </span>
                      )}
                      {c.delayedOrMissingCount > 0 && (
                        <span className="rounded-full bg-red-50 px-2 py-0.5 text-[10px] font-semibold text-red-700 border border-red-200">
                          {c.delayedOrMissingCount} issue
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Shipment Activity by Indian City */}
        <Card className="xl:col-span-6">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2">
              <MapPin className="h-4 w-4 text-primary" />
              Shipment Activity by Indian City
            </CardTitle>
            <CardDescription>
              Outbound dispatches vs inbound deliveries across regional hubs
            </CardDescription>
          </CardHeader>
          <CardContent>
            {!analytics.cityActivity || analytics.cityActivity.length === 0 ? (
              <EmptyState
                icon={MapPin}
                title="No city activity recorded"
                description="Register shipments to inspect hub-level activity."
              />
            ) : (
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {analytics.cityActivity.slice(0, 8).map((city) => (
                  <div
                    key={city.city}
                    className="flex items-center justify-between rounded-lg border border-border/80 bg-slate-50/70 px-3 py-2.5 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-slate-900">{city.city}</p>
                      <p className="text-[11px] text-muted-foreground">
                        Out: {city.outboundCount} &bull; In: {city.inboundCount}
                      </p>
                    </div>
                    <span className="rounded-md bg-white px-2 py-1 font-mono text-xs font-bold text-slate-800 border border-border">
                      {formatNumber(city.totalCount)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </section>

      {/* Bottom Grid: Recent Activity + Critical Exception Alerts */}
      <section className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <Card className="xl:col-span-7">
          <CardHeader className="flex flex-row items-center justify-between pb-3">
            <div>
              <CardTitle>Recent Shipment Activity</CardTitle>
              <CardDescription className="mt-1">
                Latest updated manifests from SQLite3 (IST timestamps)
              </CardDescription>
            </div>
            <Button variant="outline" size="sm" asChild>
              <Link to="/shipments">
                Manage All
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </Button>
          </CardHeader>
          <CardContent>
            {analytics.recentShipments.length === 0 ? (
              <EmptyState
                icon={Truck}
                title="No recent activity"
                description="No shipments have been recorded yet."
              />
            ) : (
              <div className="divide-y divide-border/80">
                {analytics.recentShipments.map((s) => (
                  <div
                    key={s.shipmentId}
                    onClick={() => navigate(`/shipments/${s.shipmentId}`)}
                    className="flex cursor-pointer flex-col gap-2 rounded-lg px-2 py-3.5 transition-colors hover:bg-slate-50/80 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold text-slate-900">
                          {s.shipmentId}
                        </span>
                        <ShipmentStatusBadge status={s.status} />
                        <DelayRiskBadge risk={s.delayRisk} />
                      </div>
                      <p className="truncate text-xs font-medium text-slate-800">{s.productName}</p>
                      <p className="truncate text-[11px] text-muted-foreground">
                        {s.origin} &rarr; {s.destination}
                      </p>
                    </div>
                    <div className="text-left sm:text-right shrink-0">
                      <p className="text-xs font-medium text-slate-800">
                        {s.estimatedValueInr ? formatInr(s.estimatedValueInr) : ''}
                        {s.estimatedValueInr && s.distanceKm ? ' · ' : ''}
                        {s.distanceKm ? formatKm(s.distanceKm) : ''}
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        ETA {formatDateTime(s.estimatedDelivery)}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="xl:col-span-5">
          <CardHeader className="flex flex-row items-center justify-between pb-3">
            <div>
              <CardTitle className="flex items-center gap-2">
                Critical Exception Alerts
                <span className="rounded-full border border-red-200 bg-red-50 px-2 py-0.5 text-xs font-semibold text-red-700">
                  {criticalAlerts.length}
                </span>
              </CardTitle>
              <CardDescription className="mt-1">
                Delayed, missing &amp; high-risk Indian shipments
              </CardDescription>
            </div>
            <Button variant="ghost" size="sm" asChild>
              <Link to="/exceptions" className="text-primary">
                View all
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </Button>
          </CardHeader>
          <CardContent className="space-y-3">
            {criticalAlerts.length === 0 ? (
              <EmptyState
                icon={CheckCircle2}
                title="No critical exceptions"
                description="All active Indian corridors are operating within normal thresholds."
              />
            ) : (
              criticalAlerts.slice(0, 4).map((alert) => (
                <div
                  key={alert.alertId}
                  onClick={() => navigate(`/shipments/${alert.shipmentId}`)}
                  className="group cursor-pointer rounded-xl border border-border/90 bg-slate-50/60 p-3.5 transition-all hover:border-slate-300 hover:bg-white hover:shadow-sm"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <AlertTriangle
                        className={`h-4 w-4 shrink-0 ${
                          alert.severity === 'Critical' ? 'text-red-600' : 'text-amber-500'
                        }`}
                      />
                      <span className="font-mono text-xs font-bold text-slate-900">
                        {alert.shipmentId}
                      </span>
                      <ShipmentStatusBadge status={alert.status} />
                    </div>
                    <AlertSeverityBadge severity={alert.severity} />
                  </div>
                  <p className="mt-1.5 text-xs font-medium text-slate-800 group-hover:text-primary">
                    {alert.reason}
                  </p>
                  <div className="mt-2 flex items-center justify-between text-[11px] text-muted-foreground">
                    <span className="truncate">{alert.location}</span>
                    <span className="shrink-0">{formatRelativeTime(alert.lastUpdated)}</span>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </section>

      {/* Supplier Performance & Reliability Preview */}
      {supplierScorecard && supplierScorecard.suppliers.length > 0 && (
        <section>
          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-3">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <Handshake className="h-4 w-4 text-primary" />
                  Supplier Scorecard — Performance &amp; Reliability
                </CardTitle>
                <CardDescription className="mt-1">
                  Measure how each supplier delivers &bull; Know which suppliers to trust
                </CardDescription>
              </div>
              <div className="flex items-center gap-2">
                <Button variant="outline" size="sm" asChild>
                  <Link to="/inventory-predictor">
                    <Warehouse className="h-3.5 w-3.5 text-amber-600" />
                    Smart Warehouse
                  </Link>
                </Button>
                <Button variant="outline" size="sm" asChild>
                  <Link to="/suppliers">
                    Open Scorecard
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {supplierScorecard.suppliers.slice(0, 6).map((sup) => (
                  <div
                    key={sup.supplierName}
                    onClick={() => navigate('/suppliers')}
                    className="cursor-pointer rounded-xl border border-border/80 bg-slate-50/60 p-3.5 transition hover:border-primary/50 hover:bg-white"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-xs font-bold text-slate-900">
                        {sup.supplierName}
                      </p>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold border ${
                          sup.reliability.trustTier === 'Trusted'
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                            : sup.reliability.trustTier === 'Reliable'
                              ? 'border-blue-200 bg-blue-50 text-blue-700'
                              : 'border-amber-200 bg-amber-50 text-amber-800'
                        }`}
                      >
                        {sup.reliability.trustTier}
                      </span>
                    </div>
                    <div className="mt-2.5 grid grid-cols-2 gap-2 text-[11px]">
                      <div>
                        <span className="text-muted-foreground">Performance</span>
                        <p className="font-bold text-blue-700">
                          {sup.performance.performanceScore}/100 ({sup.performance.onTimeDeliveryRate}% on-time)
                        </p>
                      </div>
                      <div>
                        <span className="text-muted-foreground">Reliability</span>
                        <p className="font-bold text-emerald-700">
                          {sup.reliability.reliabilityScore}/100 ({sup.performance.totalShipments} loads)
                        </p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </section>
      )}
    </div>
  );
}
