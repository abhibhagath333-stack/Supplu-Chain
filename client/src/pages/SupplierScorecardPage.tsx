import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Clock,
  ExternalLink,
  Handshake,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Truck,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ApiError, fetchSupplierScorecard } from '@/lib/api';
import { STORAGE_KEYS, readLocalStorage, writeLocalStorage } from '@/lib/storage';
import { formatDateTime, formatInr, formatKm, formatNumber } from '@/lib/utils';
import { useAppState } from '@/context/AppStateContext';
import type {
  SupplierScorecardItem,
  SupplierScorecardResponse,
  TrustTier,
} from '@/types/shipment';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorBanner } from '@/components/shared/StatePanels';
import { DelayRiskBadge, ShipmentStatusBadge } from '@/components/shared/StatusBadge';

type SupplierSortKey = 'reliability' | 'performance' | 'onTimeRate' | 'totalShipments';

interface PersistedSupplierFilters {
  search: string;
  trustFilter: 'All' | TrustTier;
  sortBy: SupplierSortKey;
  selectedSupplierName: string | null;
}

const TRUST_BADGE_STYLES: Record<TrustTier, string> = {
  Trusted: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  Reliable: 'border-blue-200 bg-blue-50 text-blue-700',
  Watchlist: 'border-amber-200 bg-amber-50 text-amber-800',
  'High Risk': 'border-red-200 bg-red-50 text-red-700',
};

const PERF_BAR_COLOR = (score: number) => {
  if (score >= 85) return 'bg-emerald-500';
  if (score >= 70) return 'bg-blue-600';
  if (score >= 50) return 'bg-amber-500';
  return 'bg-red-600';
};

export function SupplierScorecardPage() {
  const { lastMutationVersion } = useAppState();

  const savedFilters = useMemo(
    () =>
      readLocalStorage<PersistedSupplierFilters>(STORAGE_KEYS.SUPPLIERS_FILTERS, {
        search: '',
        trustFilter: 'All',
        sortBy: 'reliability',
        selectedSupplierName: null,
      }),
    []
  );

  const cachedScorecard = useMemo(
    () => readLocalStorage<SupplierScorecardResponse | null>(STORAGE_KEYS.CACHE_SUPPLIERS, null),
    []
  );

  const [data, setData] = useState<SupplierScorecardResponse | null>(cachedScorecard);
  const [loading, setLoading] = useState(cachedScorecard === null);
  const [error, setError] = useState<{ message: string; code?: string } | null>(null);

  const [search, setSearch] = useState(savedFilters.search);
  const [trustFilter, setTrustFilter] = useState<'All' | TrustTier>(savedFilters.trustFilter);
  const [sortBy, setSortBy] = useState<SupplierSortKey>(savedFilters.sortBy);
  const [selectedSupplierName, setSelectedSupplierName] = useState<string | null>(
    savedFilters.selectedSupplierName
  );

  useEffect(() => {
    writeLocalStorage<PersistedSupplierFilters>(STORAGE_KEYS.SUPPLIERS_FILTERS, {
      search,
      trustFilter,
      sortBy,
      selectedSupplierName,
    });
  }, [search, trustFilter, sortBy, selectedSupplierName]);

  const loadScorecard = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      setError(null);
      try {
        const res = await fetchSupplierScorecard();
        setData(res);
        writeLocalStorage(STORAGE_KEYS.CACHE_SUPPLIERS, res);
        setSelectedSupplierName((prev) => prev || res.suppliers[0]?.supplierName || null);
      } catch (err) {
        if (!cachedScorecard) {
          if (err instanceof ApiError) {
            setError({ message: err.message, code: err.code });
          } else {
            setError({ message: 'Unable to load supplier scorecard from backend.' });
          }
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [cachedScorecard]
  );

  useEffect(() => {
    void loadScorecard(data !== null && lastMutationVersion > 0);
  }, [loadScorecard, lastMutationVersion]);

  const filteredSuppliers = useMemo(() => {
    if (!data) return [];
    const q = search.trim().toLowerCase();
    return data.suppliers
      .filter((s) => {
        if (trustFilter !== 'All' && s.reliability.trustTier !== trustFilter) return false;
        if (!q) return true;
        return (
          s.supplierName.toLowerCase().includes(q) ||
          s.categories.some((c) => c.toLowerCase().includes(q)) ||
          s.topCorridors.some((c) => c.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => {
        switch (sortBy) {
          case 'performance':
            return b.performance.performanceScore - a.performance.performanceScore;
          case 'onTimeRate':
            return b.performance.onTimeDeliveryRate - a.performance.onTimeDeliveryRate;
          case 'totalShipments':
            return b.performance.totalShipments - a.performance.totalShipments;
          case 'reliability':
          default:
            return b.reliability.reliabilityScore - a.reliability.reliabilityScore;
        }
      });
  }, [data, search, trustFilter, sortBy]);

  const selectedSupplier: SupplierScorecardItem | null = useMemo(() => {
    return (
      filteredSuppliers.find((s) => s.supplierName === selectedSupplierName) ??
      filteredSuppliers[0] ??
      null
    );
  }, [filteredSuppliers, selectedSupplierName]);

  const chartData = useMemo(() => {
    if (!data) return [];
    return data.suppliers.map((s) => ({
      name: s.supplierName.split(' ').slice(0, 2).join(' '),
      Performance: s.performance.performanceScore,
      Reliability: s.reliability.reliabilityScore,
      OnTimeRate: s.performance.onTimeDeliveryRate,
    }));
  }, [data]);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Skeleton className="h-32 w-full rounded-xl" />
          <Skeleton className="h-32 w-full rounded-xl" />
        </div>
        <Skeleton className="h-72 w-full rounded-xl" />
        <Skeleton className="h-96 w-full rounded-xl" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <ErrorBanner
        title="Supplier Scorecard Unavailable"
        message={error?.message || 'Unable to compute supplier performance and reliability.'}
        code={error?.code}
        onRetry={() => void loadScorecard(false)}
      />
    );
  }

  return (
    <div className="space-y-6">
      {/* Header Strip */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-bold tracking-tight text-slate-900">
            The Supplier Scorecard
          </h2>
          <p className="text-xs text-muted-foreground">
            Analyse supplier performance and reliability across {data.summary.totalSuppliers}{' '}
            registered suppliers (live SQLite3 telemetry).
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void loadScorecard(false)}>
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh Scorecard
        </Button>
      </div>

      {/* Two Core Pillars from Requirements: Performance & Reliability */}
      <section className="grid grid-cols-1 gap-5 md:grid-cols-2">
        {/* Pillar 1: Performance */}
        <Card className="border-t-2 border-t-blue-600">
          <CardContent className="p-5">
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
                    <BarChart3 className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-slate-900">Performance</h3>
                    <p className="text-xs text-muted-foreground">
                      Measure how each supplier delivers.
                    </p>
                  </div>
                </div>
              </div>
              <div className="text-right">
                <span className="text-2xl font-bold text-blue-700">
                  {data.summary.avgPerformanceScore}
                  <span className="text-xs font-medium text-muted-foreground">/100</span>
                </span>
                <p className="text-[11px] text-muted-foreground">Avg Delivery Score</p>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-3 gap-3 border-t border-border/80 pt-3 text-xs">
              <div>
                <p className="text-muted-foreground">Top Performer</p>
                <p className="mt-0.5 truncate font-semibold text-slate-900">
                  {data.summary.topPerformer || '—'}
                </p>
              </div>
              <div>
                <p className="text-muted-foreground">Suppliers Tracked</p>
                <p className="mt-0.5 font-semibold text-slate-900">
                  {data.summary.totalSuppliers} active
                </p>
              </div>
              <div>
                <p className="text-muted-foreground">Metrics Covered</p>
                <p className="mt-0.5 font-semibold text-slate-900">On-Time · ETA · Volume</p>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Pillar 2: Reliability */}
        <Card className="border-t-2 border-t-red-600">
          <CardContent className="p-5">
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-red-50 text-red-600">
                    <Handshake className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-slate-900">Reliability</h3>
                    <p className="text-xs text-muted-foreground">
                      Know which suppliers to trust.
                    </p>
                  </div>
                </div>
              </div>
              <div className="text-right">
                <span className="text-2xl font-bold text-emerald-700">
                  {data.summary.avgReliabilityScore}
                  <span className="text-xs font-medium text-muted-foreground">/100</span>
                </span>
                <p className="text-[11px] text-muted-foreground">Avg Trust Score</p>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-3 gap-3 border-t border-border/80 pt-3 text-xs">
              <div>
                <p className="text-muted-foreground">Most Trusted</p>
                <p className="mt-0.5 truncate font-semibold text-slate-900">
                  {data.summary.mostReliable || '—'}
                </p>
              </div>
              <div>
                <p className="text-muted-foreground">Trusted / Reliable</p>
                <p className="mt-0.5 font-semibold text-emerald-700">
                  {data.summary.trustedSuppliers} of {data.summary.totalSuppliers}
                </p>
              </div>
              <div>
                <p className="text-muted-foreground">Watchlist / Risk</p>
                <p className="mt-0.5 font-semibold text-amber-700">
                  {data.summary.watchlistOrRiskSuppliers} supplier(s)
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      </section>

      {/* Comparison Chart */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle>Supplier Performance vs. Reliability Comparison</CardTitle>
          <CardDescription>
            Side-by-side comparison of delivery execution (Performance), trust score (Reliability),
            and On-Time Delivery %
          </CardDescription>
        </CardHeader>
        <CardContent>
          {chartData.length === 0 ? (
            <EmptyState
              icon={Truck}
              title="No supplier telemetry"
              description="Register shipments to evaluate supplier performance and reliability."
            />
          ) : (
            <div className="h-[270px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} barGap={6}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                  <XAxis
                    dataKey="name"
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    domain={[0, 100]}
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
                    dataKey="Performance"
                    name="Performance Score"
                    fill="#2563EB"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={28}
                  />
                  <Bar
                    dataKey="Reliability"
                    name="Reliability Score"
                    fill="#059669"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={28}
                  />
                  <Bar
                    dataKey="OnTimeRate"
                    name="On-Time Delivery %"
                    fill="#6366F1"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={28}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Filter Toolbar */}
      <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-3.5 shadow-card lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          {(['All', 'Trusted', 'Reliable', 'Watchlist', 'High Risk'] as const).map((tier) => (
            <button
              key={tier}
              type="button"
              onClick={() => setTrustFilter(tier)}
              className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                trustFilter === tier
                  ? 'bg-navy-900 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70'
              }`}
            >
              {tier}
            </button>
          ))}
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative sm:w-64">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search supplier or corridor..."
              className="h-9 pl-8 text-xs"
            />
          </div>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SupplierSortKey)}
            aria-label="Sort suppliers"
            className="h-9 rounded-md border border-input bg-white px-3 text-xs font-medium text-slate-700"
          >
            <option value="reliability">Sort: Reliability (Trust)</option>
            <option value="performance">Sort: Performance Score</option>
            <option value="onTimeRate">Sort: On-Time Delivery %</option>
            <option value="totalShipments">Sort: Total Shipments</option>
          </select>
        </div>
      </div>

      {/* Main Split: Supplier List + Selected Supplier Performance & Reliability Detail */}
      {filteredSuppliers.length === 0 ? (
        <EmptyState
          icon={Handshake}
          title="No suppliers match your filters"
          description="Clear search or trust tier filter to view all suppliers."
          actionLabel="Show All Suppliers"
          onAction={() => {
            setSearch('');
            setTrustFilter('All');
          }}
        />
      ) : (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
          {/* Left: Supplier Scorecard Cards */}
          <div className="xl:col-span-7 space-y-3.5">
            {filteredSuppliers.map((sup) => {
              const isSelected = selectedSupplier?.supplierName === sup.supplierName;
              return (
                <button
                  key={sup.supplierName}
                  type="button"
                  onClick={() => setSelectedSupplierName(sup.supplierName)}
                  className={`w-full rounded-xl border p-4 text-left transition-all ${
                    isSelected
                      ? 'border-primary bg-blue-50/40 shadow-sm ring-1 ring-primary/20'
                      : 'border-border bg-card hover:border-slate-300 hover:bg-slate-50/60'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-bold text-slate-900">{sup.supplierName}</h3>
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                            TRUST_BADGE_STYLES[sup.reliability.trustTier]
                          }`}
                        >
                          {sup.reliability.trustTier === 'Trusted' ||
                          sup.reliability.trustTier === 'Reliable' ? (
                            <ShieldCheck className="h-3 w-3" />
                          ) : (
                            <ShieldAlert className="h-3 w-3" />
                          )}
                          {sup.reliability.trustTier}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {sup.performance.totalShipments} shipment(s) &bull;{' '}
                        {formatInr(sup.performance.totalValueInr)} cargo &bull;{' '}
                        {formatKm(sup.performance.totalDistanceKm)}
                      </p>
                    </div>

                    <div className="flex items-center gap-4 shrink-0">
                      <div className="text-right">
                        <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                          Performance
                        </span>
                        <p className="text-base font-bold text-blue-700">
                          {sup.performance.performanceScore}/100
                        </p>
                      </div>
                      <div className="text-right">
                        <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                          Reliability
                        </span>
                        <p className="text-base font-bold text-emerald-700">
                          {sup.reliability.reliabilityScore}/100
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Progress Bars */}
                  <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <div className="mb-1 flex items-center justify-between text-[11px]">
                        <span className="text-slate-600">On-Time Delivery</span>
                        <span className="font-semibold text-slate-900">
                          {sup.performance.onTimeDeliveryRate}%
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          className={`h-full rounded-full ${PERF_BAR_COLOR(
                            sup.performance.onTimeDeliveryRate
                          )}`}
                          style={{ width: `${sup.performance.onTimeDeliveryRate}%` }}
                        />
                      </div>
                    </div>

                    <div>
                      <div className="mb-1 flex items-center justify-between text-[11px]">
                        <span className="text-slate-600">Trust &amp; Reliability</span>
                        <span className="font-semibold text-slate-900">
                          {sup.reliability.reliabilityScore}%
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          className={`h-full rounded-full ${PERF_BAR_COLOR(
                            sup.reliability.reliabilityScore
                          )}`}
                          style={{ width: `${sup.reliability.reliabilityScore}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  <p className="mt-2.5 text-xs text-slate-600">{sup.reliability.trustSummary}</p>
                </button>
              );
            })}
          </div>

          {/* Right: Detailed Supplier Performance & Reliability Panel */}
          <div className="xl:col-span-5 space-y-5">
            {selectedSupplier && (
              <Card className="sticky top-20">
                <CardHeader className="border-b border-border/80 pb-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <CardTitle className="text-base">{selectedSupplier.supplierName}</CardTitle>
                      <CardDescription className="mt-1">
                        {selectedSupplier.categories.join(' · ') || 'Paper Supply Partner'}
                      </CardDescription>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold ${
                        TRUST_BADGE_STYLES[selectedSupplier.reliability.trustTier]
                      }`}
                    >
                      {selectedSupplier.reliability.trustTier}
                    </span>
                  </div>
                </CardHeader>

                <CardContent className="space-y-5 pt-4">
                  {/* Performance Breakdown */}
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <h4 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-blue-700">
                        <BarChart3 className="h-3.5 w-3.5" />
                        Performance — How They Deliver
                      </h4>
                      <span className="text-xs font-semibold text-slate-700">
                        {selectedSupplier.performance.performanceGrade} (
                        {selectedSupplier.performance.performanceScore}/100)
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5 text-xs">
                      <div className="rounded-lg border border-border bg-slate-50/70 p-2.5">
                        <span className="text-muted-foreground">On-Time Rate</span>
                        <p className="mt-0.5 text-sm font-bold text-slate-900">
                          {selectedSupplier.performance.onTimeDeliveryRate}%
                        </p>
                      </div>
                      <div className="rounded-lg border border-border bg-slate-50/70 p-2.5">
                        <span className="text-muted-foreground">Delivered / Total</span>
                        <p className="mt-0.5 text-sm font-bold text-slate-900">
                          {selectedSupplier.performance.deliveredShipments} /{' '}
                          {selectedSupplier.performance.totalShipments}
                        </p>
                      </div>
                      <div className="rounded-lg border border-border bg-slate-50/70 p-2.5">
                        <span className="text-muted-foreground">Avg ETA Variance</span>
                        <p className="mt-0.5 text-sm font-bold text-slate-900">
                          {selectedSupplier.performance.avgDeliveryVarianceHours <= 0
                            ? `${Math.abs(selectedSupplier.performance.avgDeliveryVarianceHours)}h early`
                            : `+${selectedSupplier.performance.avgDeliveryVarianceHours}h late`}
                        </p>
                      </div>
                      <div className="rounded-lg border border-border bg-slate-50/70 p-2.5">
                        <span className="text-muted-foreground">Total Quantity</span>
                        <p className="mt-0.5 text-sm font-bold text-slate-900">
                          {formatNumber(selectedSupplier.performance.totalQuantity)} units
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Reliability Breakdown */}
                  <div className="space-y-2.5 border-t border-border/80 pt-4">
                    <div className="flex items-center justify-between">
                      <h4 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-700">
                        <Handshake className="h-3.5 w-3.5" />
                        Reliability — Trust Assessment
                      </h4>
                      <span className="text-xs font-semibold text-slate-700">
                        {selectedSupplier.reliability.reliabilityScore}/100
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5 text-xs">
                      <div className="rounded-lg border border-border bg-slate-50/70 p-2.5">
                        <span className="text-muted-foreground">Delay Incident Rate</span>
                        <p className="mt-0.5 flex items-center gap-1 text-sm font-bold text-slate-900">
                          <Clock className="h-3.5 w-3.5 text-amber-600" />
                          {selectedSupplier.reliability.delayIncidentRate}%
                        </p>
                      </div>
                      <div className="rounded-lg border border-border bg-slate-50/70 p-2.5">
                        <span className="text-muted-foreground">Missing Rate</span>
                        <p className="mt-0.5 flex items-center gap-1 text-sm font-bold text-slate-900">
                          <AlertTriangle className="h-3.5 w-3.5 text-red-600" />
                          {selectedSupplier.reliability.missingRate}%
                        </p>
                      </div>
                      <div className="rounded-lg border border-border bg-slate-50/70 p-2.5">
                        <span className="text-muted-foreground">Active Exceptions</span>
                        <p className="mt-0.5 text-sm font-bold text-slate-900">
                          {selectedSupplier.reliability.activeExceptionsCount}
                        </p>
                      </div>
                      <div className="rounded-lg border border-border bg-slate-50/70 p-2.5">
                        <span className="text-muted-foreground">Avg Risk Score</span>
                        <p className="mt-0.5 text-sm font-bold text-slate-900">
                          {selectedSupplier.reliability.avgRiskScore}/100
                        </p>
                      </div>
                    </div>

                    <div className="rounded-lg border border-border/80 bg-slate-50 p-3 text-xs text-slate-700">
                      <div className="flex items-start gap-2">
                        <CheckCircle2 className="mt-0.5 h-4 w-4 text-primary shrink-0" />
                        <span>{selectedSupplier.reliability.trustSummary}</span>
                      </div>
                    </div>
                  </div>

                  {/* Recent Shipments for this Supplier */}
                  <div className="space-y-2 border-t border-border/80 pt-4">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      Recent Supplier Shipments
                    </h4>
                    <div className="space-y-2">
                      {selectedSupplier.recentShipments.map((s) => (
                        <Link
                          key={s.shipmentId}
                          to={`/shipments/${s.shipmentId}`}
                          className="flex items-center justify-between gap-2 rounded-lg border border-border/80 bg-white px-3 py-2 text-xs transition hover:border-primary hover:bg-blue-50/30"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="font-mono font-bold text-primary">
                                {s.shipmentId}
                              </span>
                              <ShipmentStatusBadge status={s.status} />
                              <DelayRiskBadge risk={s.delayRisk} />
                            </div>
                            <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                              {s.origin} &rarr; {s.destination}
                            </p>
                            <p className="text-[10px] text-slate-500">
                              ETA {formatDateTime(s.estimatedDelivery)}
                            </p>
                          </div>
                          <ExternalLink className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                        </Link>
                      ))}
                    </div>
                  </div>
                </CardContent>
              </Card>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
