import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertOctagon,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Boxes,
  CheckCircle2,
  ClipboardCheck,
  IndianRupee,
  PackageCheck,
  RefreshCw,
  Search,
  SlidersHorizontal,
  TrendingDown,
  Truck,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ApiError,
  adjustInventoryStock,
  confirmReplenishmentReceipt,
  createReplenishmentOrder,
  fetchInventoryList,
  fetchInventoryOverview,
} from '@/lib/api';
import { formatDateTime, formatInr, formatIstDate, formatNumber } from '@/lib/utils';
import { STORAGE_KEYS, readLocalStorage, writeLocalStorage } from '@/lib/storage';
import { useAppState } from '@/context/AppStateContext';
import { useToast } from '@/context/ToastContext';
import {
  INVENTORY_RISK_CATEGORIES,
  type AdjustStockPayload,
  type InventoryItemRecord,
  type InventoryOverviewData,
  type InventoryRiskCategory,
} from '@/types/inventory';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { EmptyState, ErrorBanner } from '@/components/shared/StatePanels';
import { InventoryRiskBadge, ShipmentStatusBadge } from '@/components/shared/StatusBadge';

type SortField =
  | 'daysRemaining'
  | 'productName'
  | 'availableStock'
  | 'averageDailyDemand'
  | 'reorderPoint'
  | 'riskStatus';

interface PersistedInventoryFilters {
  reviewPeriodDays: number;
  search: string;
  riskFilter: 'All' | InventoryRiskCategory;
  warehouseFilter: string;
  sortBy: SortField;
  sortOrder: 'asc' | 'desc';
  activeTab: 'table' | 'predictions' | 'recommendations';
}

export function InventoryPredictorPage() {
  const { lastMutationVersion, notifyDataChanged } = useAppState();
  const { toast } = useToast();

  const savedFilters = useMemo(
    () =>
      readLocalStorage<PersistedInventoryFilters>(STORAGE_KEYS.INVENTORY_FILTERS, {
        reviewPeriodDays: 14,
        search: '',
        riskFilter: 'All',
        warehouseFilter: 'All',
        sortBy: 'daysRemaining',
        sortOrder: 'asc',
        activeTab: 'table',
      }),
    []
  );

  const cachedOverview = useMemo(
    () => readLocalStorage<InventoryOverviewData | null>(STORAGE_KEYS.CACHE_INVENTORY_OVERVIEW, null),
    []
  );
  const cachedList = useMemo(
    () =>
      readLocalStorage<{ items: InventoryItemRecord[]; warehouses: string[] }>(
        STORAGE_KEYS.CACHE_INVENTORY_LIST,
        { items: [], warehouses: [] }
      ),
    []
  );

  const [reviewPeriodDays, setReviewPeriodDays] = useState(savedFilters.reviewPeriodDays);
  const [overview, setOverview] = useState<InventoryOverviewData | null>(cachedOverview);
  const [items, setItems] = useState<InventoryItemRecord[]>(cachedList.items);
  const [warehouses, setWarehouses] = useState<string[]>(cachedList.warehouses);

  const [search, setSearch] = useState(savedFilters.search);
  const [riskFilter, setRiskFilter] = useState<'All' | InventoryRiskCategory>(savedFilters.riskFilter);
  const [warehouseFilter, setWarehouseFilter] = useState(savedFilters.warehouseFilter);
  const [sortBy, setSortBy] = useState<SortField>(savedFilters.sortBy);
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>(savedFilters.sortOrder);
  const [activeTab, setActiveTab] = useState<'table' | 'predictions' | 'recommendations'>(
    savedFilters.activeTab
  );

  const [loading, setLoading] = useState(cachedOverview === null);
  const [error, setError] = useState<{ message: string; code?: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    writeLocalStorage<PersistedInventoryFilters>(STORAGE_KEYS.INVENTORY_FILTERS, {
      reviewPeriodDays,
      search,
      riskFilter,
      warehouseFilter,
      sortBy,
      sortOrder,
      activeTab,
    });
  }, [reviewPeriodDays, search, riskFilter, warehouseFilter, sortBy, sortOrder, activeTab]);

  // Inspect / Adjust Stock modals
  const [selectedItem, setSelectedItem] = useState<InventoryItemRecord | null>(null);
  const [adjustTarget, setAdjustTarget] = useState<InventoryItemRecord | null>(null);
  const [adjustType, setAdjustType] = useState<AdjustStockPayload['adjustmentType']>('consume');
  const [adjustQty, setAdjustQty] = useState('50');
  const [adjustNotes, setAdjustNotes] = useState('');
  const [adjustBusy, setAdjustBusy] = useState(false);

  const loadData = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      setError(null);
      try {
        const [ov, listRes] = await Promise.all([
          fetchInventoryOverview(reviewPeriodDays),
          fetchInventoryList({
            search,
            riskStatus: riskFilter,
            warehouse: warehouseFilter,
            reviewPeriodDays,
            sortBy,
            sortOrder,
            limit: 50,
          }),
        ]);
        setOverview(ov);
        setItems(listRes.items);
        setWarehouses(listRes.meta.warehouses || []);
        writeLocalStorage(STORAGE_KEYS.CACHE_INVENTORY_OVERVIEW, ov);
        if (!search && riskFilter === 'All' && warehouseFilter === 'All') {
          writeLocalStorage(STORAGE_KEYS.CACHE_INVENTORY_LIST, {
            items: listRes.items,
            warehouses: listRes.meta.warehouses || [],
          });
        }
      } catch (err) {
        if (!cachedOverview) {
          if (err instanceof ApiError) {
            setError({ message: err.message, code: err.code });
          } else {
            setError({ message: 'Unable to load inventory predictions from backend.' });
          }
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [reviewPeriodDays, search, riskFilter, warehouseFilter, sortBy, sortOrder, cachedOverview]
  );

  useEffect(() => {
    void loadData(overview !== null && lastMutationVersion > 0);
  }, [loadData, lastMutationVersion]);

  const handleSort = (field: SortField) => {
    if (sortBy === field) {
      setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(field);
      setSortOrder('asc');
    }
  };

  const renderSortIcon = (field: SortField) => {
    if (sortBy !== field) return <ArrowUpDown className="h-3 w-3 text-slate-400" />;
    return sortOrder === 'asc' ? (
      <ArrowUp className="h-3 w-3 text-primary" />
    ) : (
      <ArrowDown className="h-3 w-3 text-primary" />
    );
  };

  const handleConfirmReceipt = async (shipmentId: string) => {
    setBusyId(shipmentId);
    try {
      const res = await confirmReplenishmentReceipt(shipmentId, 'Warehouse Receiving Lead');
      toast({
        variant: 'success',
        title: `Receipt confirmed (${shipmentId})`,
        description: `Added +${formatNumber(res.shipment.quantity)} ${res.inventory.quantityUnit} to ${res.inventory.warehouse}.`,
      });
      notifyDataChanged();
    } catch (err) {
      toast({
        variant: 'error',
        title: 'Receipt confirmation failed',
        description: err instanceof Error ? err.message : 'Could not confirm receipt.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleOrderRestock = async (item: InventoryItemRecord) => {
    setBusyId(item.productId);
    try {
      const res = await createReplenishmentOrder({
        productId: item.productId,
        orderedQuantity: item.recommendation.recommendedReorderQty || item.packSize * 4,
      });
      toast({
        variant: 'success',
        title: `Replenishment ${res.shipment.shipmentId} dispatched`,
        description: `Ordered ${formatNumber(res.shipment.quantity)} ${item.quantityUnit} for ${item.warehouse}.`,
      });
      notifyDataChanged();
    } catch (err) {
      toast({
        variant: 'error',
        title: 'Restock order failed',
        description: err instanceof Error ? err.message : 'Unable to create replenishment shipment.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleAdjustSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustTarget) return;
    setAdjustBusy(true);
    try {
      const updated = await adjustInventoryStock(adjustTarget.productId, {
        adjustmentType: adjustType,
        quantity: Number(adjustQty) || 0,
        notes: adjustNotes.trim() || undefined,
      });
      toast({
        variant: 'success',
        title: `Stock updated (${updated.productId})`,
        description: `Available stock is now ${formatNumber(updated.availableStock)} ${updated.quantityUnit} (${updated.prediction.riskStatus}).`,
      });
      setAdjustTarget(null);
      setAdjustNotes('');
      notifyDataChanged();
    } catch (err) {
      toast({
        variant: 'error',
        title: 'Adjustment rejected',
        description: err instanceof Error ? err.message : 'Invalid stock adjustment.',
      });
    } finally {
      setAdjustBusy(false);
    }
  };

  const visiblePredictions = useMemo(() => overview?.shortagePredictions || [], [overview]);
  const visibleRecommendations = useMemo(() => overview?.restockRecommendations || [], [overview]);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-28 w-full rounded-xl" />
          ))}
        </div>
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
          <Skeleton className="h-72 xl:col-span-7 rounded-xl" />
          <Skeleton className="h-72 xl:col-span-5 rounded-xl" />
        </div>
        <Skeleton className="h-80 w-full rounded-xl" />
      </div>
    );
  }

  if (error || !overview) {
    return (
      <ErrorBanner
        title="Inventory Predictor Unavailable"
        message={error?.message || 'Unable to load inventory forecasts from backend.'}
        code={error?.code}
        onRetry={() => void loadData(false)}
      />
    );
  }

  const kpis = [
    {
      label: 'Total Products',
      value: overview.totalProducts,
      subtext: 'Tracked SKUs across Indian depots',
      icon: Boxes,
      border: 'border-t-slate-500',
      iconClass: 'bg-slate-100 text-slate-700',
    },
    {
      label: 'Total Available Inventory',
      value: formatNumber(overview.totalAvailableInventory),
      subtext: `${formatInr(overview.totalAvailableValueInr)} physical value`,
      icon: PackageCheck,
      border: 'border-t-emerald-500',
      iconClass: 'bg-emerald-50 text-emerald-600',
    },
    {
      label: 'Products at Risk',
      value: overview.productsAtRisk,
      subtext: `${overview.riskBreakdown['At Risk']} at risk · ${overview.riskBreakdown.Critical} critical`,
      icon: AlertTriangle,
      border: 'border-t-amber-500',
      iconClass: 'bg-amber-50 text-amber-600',
    },
    {
      label: 'Predicted Stockouts',
      value: overview.predictedStockouts,
      subtext: 'Depletion before supplier lead time',
      icon: AlertOctagon,
      border: 'border-t-red-600',
      iconClass: 'bg-red-50 text-red-600',
    },
    {
      label: 'Pending Replenishment Value',
      value: formatInr(overview.pendingReplenishmentValueInr),
      subtext: `${overview.restockRecommendations.length} SKUs need reorder`,
      icon: IndianRupee,
      border: 'border-t-blue-600',
      iconClass: 'bg-blue-50 text-blue-600',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Top Controls & Forecast Transparency Strip */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-[11px] font-semibold text-amber-900">
            DEMO ASSUMPTIONS · Transparent Rule-Based Forecasting
          </span>
          <span className="text-xs text-muted-foreground">
            Available Stock = Current − Reserved (Incoming tracked separately until receipt)
          </span>
        </div>

        <div className="flex items-center gap-2.5">
          <label className="text-xs font-medium text-slate-700 whitespace-nowrap">
            Review Period:
          </label>
          <select
            value={reviewPeriodDays}
            onChange={(e) => setReviewPeriodDays(Number(e.target.value))}
            className="h-8 rounded-md border border-input bg-white px-2.5 text-xs font-medium"
          >
            <option value={7}>7 days</option>
            <option value={14}>14 days</option>
            <option value={21}>21 days</option>
            <option value={30}>30 days</option>
          </select>
          <Button variant="outline" size="sm" onClick={() => void loadData(false)}>
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </Button>
        </div>
      </div>

      {/* Top KPI Cards */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <Card key={kpi.label} className={`border-t-2 ${kpi.border}`}>
              <CardContent className="p-5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-muted-foreground">{kpi.label}</p>
                    <p className="mt-2 truncate text-2xl font-bold tracking-tight text-slate-900">
                      {kpi.value}
                    </p>
                  </div>
                  <div className={`rounded-lg p-2.5 shrink-0 ${kpi.iconClass}`}>
                    <Icon className="h-4 w-4" />
                  </div>
                </div>
                <p className="mt-2 text-[11px] text-muted-foreground">{kpi.subtext}</p>
              </CardContent>
            </Card>
          );
        })}
      </section>

      {/* Pending Warehouse Receiving Confirmations */}
      {overview.pendingReceipts.length > 0 && (
        <Card className="border-blue-200 bg-blue-50/50">
          <CardContent className="p-4 space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold text-blue-900">
              <ClipboardCheck className="h-4 w-4 text-primary" />
              Delivered Replenishment Shipments Awaiting Warehouse Receipt Confirmation
            </div>
            <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
              {overview.pendingReceipts.map((rec) => (
                <div
                  key={rec.shipmentId}
                  className="flex flex-col gap-2 rounded-lg border border-blue-200 bg-white p-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="text-xs">
                    <div className="flex items-center gap-2">
                      <Link
                        to={`/shipments/${rec.shipmentId}`}
                        className="font-mono font-bold text-primary hover:underline"
                      >
                        {rec.shipmentId}
                      </Link>
                      <ShipmentStatusBadge status={rec.status} />
                    </div>
                    <p className="mt-1 font-medium text-slate-800">
                      {rec.productName} (+{formatNumber(rec.quantity)} {rec.quantityUnit})
                    </p>
                    <p className="text-[11px] text-muted-foreground">{rec.warehouse}</p>
                  </div>
                  <Button
                    size="sm"
                    disabled={busyId === rec.shipmentId}
                    onClick={() => void handleConfirmReceipt(rec.shipmentId)}
                  >
                    {busyId === rec.shipmentId ? 'Confirming...' : 'Confirm Receipt'}
                  </Button>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Charts Row */}
      <section className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <Card className="xl:col-span-7">
          <CardHeader className="pb-2">
            <CardTitle>Available Stock vs Reorder Point &amp; Incoming</CardTitle>
            <CardDescription>
              Physical available stock compared with Reorder Point (ROP) and active incoming pipeline
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="h-[280px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={overview.stockComparisonChart} barGap={4}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                  <XAxis
                    dataKey="city"
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    axisLine={false}
                    tickLine={false}
                    width={46}
                  />
                  <Tooltip
                    contentStyle={{
                      borderRadius: '10px',
                      border: '1px solid #E2E8F0',
                      fontSize: '12px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }} />
                  <Bar
                    dataKey="availableStock"
                    name="Available Stock"
                    fill="#2563EB"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={24}
                  />
                  <Bar
                    dataKey="reorderPoint"
                    name="Reorder Point"
                    fill="#D97706"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={24}
                  />
                  <Bar
                    dataKey="incomingStock"
                    name="Incoming Stock"
                    fill="#059669"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={24}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        <Card className="xl:col-span-5">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2">
              <TrendingDown className="h-4 w-4 text-primary" />
              Projected Network Stock Consumption
            </CardTitle>
            <CardDescription>
              Aggregate physical stock depletion curve over the next 7 days (without new receipts)
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="h-[280px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={overview.projectedConsumptionChart}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                  <XAxis
                    dataKey="day"
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#64748B' }}
                    axisLine={false}
                    tickLine={false}
                    width={52}
                  />
                  <Tooltip
                    contentStyle={{
                      borderRadius: '10px',
                      border: '1px solid #E2E8F0',
                      fontSize: '12px',
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="projectedAvailable"
                    name="Projected Available Units"
                    stroke="#2563EB"
                    fill="#DBEAFE"
                    strokeWidth={2}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>
      </section>

      {/* Main Operational Tabs: Inventory Table, Prediction Panel, Restock Recommendations */}
      <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as typeof activeTab)}>
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <TabsList className="flex-wrap h-auto">
            <TabsTrigger value="table">Inventory Table ({items.length})</TabsTrigger>
            <TabsTrigger value="predictions">
              Shortage Predictions ({visiblePredictions.length})
            </TabsTrigger>
            <TabsTrigger value="recommendations">
              Restock Recommendations ({visibleRecommendations.length})
            </TabsTrigger>
          </TabsList>

          {activeTab === 'table' && (
            <div className="flex flex-wrap items-center gap-2.5">
              <select
                value={riskFilter}
                onChange={(e) => setRiskFilter(e.target.value as 'All' | InventoryRiskCategory)}
                className="h-9 rounded-lg border border-input bg-white px-3 text-xs font-medium text-slate-700"
              >
                <option value="All">All Risk Levels</option>
                {INVENTORY_RISK_CATEGORIES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>

              <select
                value={warehouseFilter}
                onChange={(e) => setWarehouseFilter(e.target.value)}
                className="h-9 rounded-lg border border-input bg-white px-3 text-xs font-medium text-slate-700"
              >
                <option value="All">All Warehouses</option>
                {warehouses.map((w) => (
                  <option key={w} value={w}>
                    {w}
                  </option>
                ))}
              </select>

              <div className="relative w-full sm:w-60">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search SKU, product, city..."
                  className="pl-8 bg-white"
                />
              </div>
            </div>
          )}
        </div>

        {/* TAB 1: INVENTORY TABLE */}
        <TabsContent value="table">
          <Card>
            <CardContent className="p-0">
              {items.length === 0 ? (
                <div className="p-6">
                  <EmptyState
                    icon={Boxes}
                    title="No inventory records found"
                    description="Adjust your search or risk filters to inspect inventory records."
                  />
                </div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>
                        <button
                          type="button"
                          onClick={() => handleSort('productName')}
                          className="inline-flex items-center gap-1 hover:text-slate-900"
                        >
                          Product {renderSortIcon('productName')}
                        </button>
                      </TableHead>
                      <TableHead>Warehouse</TableHead>
                      <TableHead>
                        <button
                          type="button"
                          onClick={() => handleSort('availableStock')}
                          className="inline-flex items-center gap-1 hover:text-slate-900"
                        >
                          Available Stock {renderSortIcon('availableStock')}
                        </button>
                      </TableHead>
                      <TableHead>Incoming Stock</TableHead>
                      <TableHead>
                        <button
                          type="button"
                          onClick={() => handleSort('averageDailyDemand')}
                          className="inline-flex items-center gap-1 hover:text-slate-900"
                        >
                          Avg Daily Demand {renderSortIcon('averageDailyDemand')}
                        </button>
                      </TableHead>
                      <TableHead>
                        <button
                          type="button"
                          onClick={() => handleSort('daysRemaining')}
                          className="inline-flex items-center gap-1 hover:text-slate-900"
                        >
                          Days Remaining {renderSortIcon('daysRemaining')}
                        </button>
                      </TableHead>
                      <TableHead>
                        <button
                          type="button"
                          onClick={() => handleSort('reorderPoint')}
                          className="inline-flex items-center gap-1 hover:text-slate-900"
                        >
                          Reorder Point {renderSortIcon('reorderPoint')}
                        </button>
                      </TableHead>
                      <TableHead>
                        <button
                          type="button"
                          onClick={() => handleSort('riskStatus')}
                          className="inline-flex items-center gap-1 hover:text-slate-900"
                        >
                          Risk Status {renderSortIcon('riskStatus')}
                        </button>
                      </TableHead>
                      <TableHead>Recommended Action</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {items.map((item) => (
                      <TableRow
                        key={item.productId}
                        className="cursor-pointer"
                        onClick={() => setSelectedItem(item)}
                      >
                        <TableCell className="max-w-[230px]">
                          <div className="font-mono text-[11px] font-bold text-primary">
                            {item.sku}
                          </div>
                          <div className="truncate text-xs font-medium text-slate-900">
                            {item.productName}
                          </div>
                          <div className="text-[11px] text-muted-foreground">
                            {formatInr(item.unitCostInr)} / {item.quantityUnit}
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="text-xs font-medium text-slate-800">{item.warehouse}</div>
                          <div className="text-[11px] text-muted-foreground">
                            {item.city}, {item.state}
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="font-mono text-xs font-bold text-slate-900">
                            {formatNumber(item.availableStock)} {item.quantityUnit}
                          </div>
                          <div className="text-[10px] text-muted-foreground">
                            Curr {formatNumber(item.currentStock)} − Res {formatNumber(item.reservedStock)}
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="font-mono text-xs font-medium text-slate-800">
                            {formatNumber(item.incomingStock)} {item.quantityUnit}
                          </div>
                          {item.prediction.hasMissingReplenishment && (
                            <span className="text-[10px] font-semibold text-red-600">
                              Missing shipment exposure!
                            </span>
                          )}
                          {item.prediction.hasDelayedReplenishment && (
                            <span className="text-[10px] font-semibold text-amber-600">
                              Delayed in transit
                            </span>
                          )}
                        </TableCell>
                        <TableCell className="font-mono text-xs text-slate-700">
                          {item.averageDailyDemand} / day
                        </TableCell>
                        <TableCell>
                          <span
                            className={`font-mono text-xs font-bold ${
                              (item.prediction.daysRemaining ?? 99) <= item.supplierLeadTimeDays
                                ? 'text-red-600'
                                : 'text-slate-800'
                            }`}
                          >
                            {item.prediction.daysRemaining !== null
                              ? `${item.prediction.daysRemaining}d`
                              : '∞'}
                          </span>
                        </TableCell>
                        <TableCell className="font-mono text-xs text-slate-700">
                          {formatNumber(item.prediction.reorderPoint)}
                        </TableCell>
                        <TableCell>
                          <InventoryRiskBadge status={item.prediction.riskStatus} />
                        </TableCell>
                        <TableCell
                          className="max-w-[230px]"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <p className="text-[11px] text-slate-700 line-clamp-2">
                            {item.recommendation.recommendedAction}
                          </p>
                          <div className="mt-1.5 flex items-center gap-1.5">
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 px-2 text-[11px]"
                              onClick={() => {
                                setAdjustTarget(item);
                                setAdjustType('consume');
                                setAdjustQty('50');
                              }}
                            >
                              <SlidersHorizontal className="h-3 w-3" />
                              Adjust
                            </Button>
                            {item.recommendation.needsReorder && (
                              <Button
                                size="sm"
                                className="h-7 px-2 text-[11px]"
                                disabled={busyId === item.productId}
                                onClick={() => void handleOrderRestock(item)}
                              >
                                <Truck className="h-3 w-3" />
                                Restock
                              </Button>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 2: PREDICTION PANEL */}
        <TabsContent value="predictions" className="space-y-4">
          {visiblePredictions.length === 0 ? (
            <EmptyState
              icon={CheckCircle2}
              title="All SKUs are Healthy"
              description="No products are predicted to experience shortages across the current review window."
            />
          ) : (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {visiblePredictions.map((item) => (
                <Card
                  key={item.productId}
                  className={
                    item.prediction.riskStatus === 'Stockout Predicted' ||
                    item.prediction.riskStatus === 'Critical'
                      ? 'border-l-4 border-l-red-600'
                      : 'border-l-4 border-l-amber-500'
                  }
                >
                  <CardContent className="p-5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-mono text-xs font-bold text-primary">
                          {item.productId} &bull; {item.sku}
                        </span>
                        <h3 className="text-sm font-semibold text-slate-900">{item.productName}</h3>
                        <p className="text-xs text-muted-foreground">
                          {item.warehouse} ({item.city}, {item.state})
                        </p>
                      </div>
                      <InventoryRiskBadge status={item.prediction.riskStatus} />
                    </div>

                    <div className="grid grid-cols-2 gap-2.5 rounded-lg border border-border bg-slate-50/70 p-3 text-xs sm:grid-cols-4">
                      <div>
                        <span className="text-muted-foreground">Available</span>
                        <p className="font-mono font-bold text-slate-900">
                          {formatNumber(item.availableStock)} {item.quantityUnit}
                        </p>
                      </div>
                      <div>
                        <span className="text-muted-foreground">Projected ({item.prediction.horizonDays}d)</span>
                        <p
                          className={`font-mono font-bold ${
                            item.prediction.projectedStock < 0 ? 'text-red-600' : 'text-slate-900'
                          }`}
                        >
                          {formatNumber(item.prediction.projectedStock)} {item.quantityUnit}
                        </p>
                      </div>
                      <div>
                        <span className="text-muted-foreground">Forecast Demand</span>
                        <p className="font-mono font-semibold text-slate-800">
                          {formatNumber(item.prediction.forecastDemand)} {item.quantityUnit}
                        </p>
                      </div>
                      <div>
                        <span className="text-muted-foreground">Est. Shortage Date</span>
                        <p className="font-semibold text-red-700">
                          {item.prediction.estimatedShortageDate
                            ? formatIstDate(item.prediction.estimatedShortageDate)
                            : 'Beyond horizon'}
                        </p>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <p className="text-[11px] font-semibold text-slate-700">
                        Shortage Reasons &amp; Forecast Basis:
                      </p>
                      <ul className="list-disc pl-4 space-y-0.5 text-xs text-slate-600">
                        {item.prediction.riskReasons.map((reason, idx) => (
                          <li key={idx}>{reason}</li>
                        ))}
                      </ul>
                      <p className="text-[10px] font-medium text-amber-800 pt-1">
                        {item.prediction.demandMethodology}
                      </p>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>

        {/* TAB 3: RESTOCK RECOMMENDATIONS */}
        <TabsContent value="recommendations" className="space-y-4">
          {visibleRecommendations.length === 0 ? (
            <EmptyState
              icon={CheckCircle2}
              title="No restock orders required"
              description="Available plus expected incoming stock covers target stock for all SKUs."
            />
          ) : (
            <div className="space-y-4">
              {visibleRecommendations.map((item) => (
                <Card key={item.productId}>
                  <CardContent className="p-5">
                    <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                      <div className="space-y-2.5 max-w-3xl">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-bold text-primary">
                            {item.sku}
                          </span>
                          <InventoryRiskBadge status={item.prediction.riskStatus} />
                          <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                            {item.warehouse}
                          </span>
                        </div>

                        <h3 className="text-sm font-semibold text-slate-900">{item.productName}</h3>

                        <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-5">
                          <div>
                            <span className="text-muted-foreground">Recommended Qty</span>
                            <p className="font-mono font-bold text-slate-900">
                              {formatNumber(item.recommendation.recommendedReorderQty)}{' '}
                              {item.quantityUnit}
                            </p>
                          </div>
                          <div>
                            <span className="text-muted-foreground">Est. Cost (INR)</span>
                            <p className="font-mono font-bold text-emerald-700">
                              {formatInr(item.recommendation.estimatedReorderCostInr)}
                            </p>
                          </div>
                          <div>
                            <span className="text-muted-foreground">Preferred Supplier</span>
                            <p className="font-medium text-slate-800">
                              {item.recommendation.preferredSupplier}{' '}
                              <span className="text-[10px] text-muted-foreground">(Demo)</span>
                            </p>
                          </div>
                          <div>
                            <span className="text-muted-foreground">Lead Time</span>
                            <p className="font-mono font-medium text-slate-800">
                              {item.recommendation.supplierLeadTimeDays} days
                            </p>
                          </div>
                          <div>
                            <span className="text-muted-foreground">Order By (IST)</span>
                            <p className="font-semibold text-amber-700">
                              {formatIstDate(item.recommendation.recommendedReorderDate)}
                            </p>
                          </div>
                        </div>

                        <div className="rounded-lg border border-blue-200/80 bg-blue-50/40 px-3 py-2 text-xs text-slate-700">
                          <strong className="text-blue-900">Calculation: </strong>
                          {item.recommendation.explanation}
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-2 shrink-0">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setSelectedItem(item)}
                        >
                          Inspect SKU
                        </Button>
                        <Button
                          size="sm"
                          disabled={busyId === item.productId}
                          onClick={() => void handleOrderRestock(item)}
                        >
                          <Truck className="h-3.5 w-3.5" />
                          {busyId === item.productId ? 'Dispatching...' : 'Order Restock'}
                        </Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>
      </Tabs>

      {/* Adjust Stock Modal */}
      <Dialog
        open={Boolean(adjustTarget)}
        onOpenChange={(open) => !open && setAdjustTarget(null)}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Adjust Stock — {adjustTarget?.sku}</DialogTitle>
            <DialogDescription>
              {adjustTarget?.productName} ({adjustTarget?.warehouse})
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleAdjustSubmit} className="space-y-4 pt-2">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-700">Adjustment Type</label>
              <select
                value={adjustType}
                onChange={(e) =>
                  setAdjustType(e.target.value as AdjustStockPayload['adjustmentType'])
                }
                className="h-9 w-full rounded-md border border-input bg-white px-3 text-sm"
              >
                <option value="consume">Log Consumption / Sales Outbound</option>
                <option value="reserve">Reserve Stock for Order</option>
                <option value="release_reserve">Release Reserved Stock</option>
                <option value="restock_manual">Manual Physical Restock</option>
                <option value="audit_set">Physical Audit Set</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-700">
                Quantity ({adjustTarget?.quantityUnit})
              </label>
              <Input
                type="number"
                min={0}
                value={adjustQty}
                onChange={(e) => setAdjustQty(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-700">Notes</label>
              <Input
                value={adjustNotes}
                onChange={(e) => setAdjustNotes(e.target.value)}
                placeholder="Reason for stock adjustment..."
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setAdjustTarget(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={adjustBusy}>
                {adjustBusy ? 'Applying...' : 'Apply Adjustment'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* SKU Inspection Modal */}
      <Dialog
        open={Boolean(selectedItem)}
        onOpenChange={(open) => !open && setSelectedItem(null)}
      >
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
          {selectedItem && (
            <>
              <DialogHeader>
                <div className="flex flex-wrap items-center gap-2">
                  <DialogTitle className="font-mono">{selectedItem.productId}</DialogTitle>
                  <InventoryRiskBadge status={selectedItem.prediction.riskStatus} />
                </div>
                <DialogDescription>
                  {selectedItem.productName} &bull; {selectedItem.warehouse}
                </DialogDescription>
              </DialogHeader>

              <div className="grid grid-cols-2 gap-3 rounded-lg border border-border bg-slate-50/70 p-3.5 text-xs sm:grid-cols-3">
                <div>
                  <span className="text-muted-foreground">Current / Reserved</span>
                  <p className="font-mono font-bold text-slate-900">
                    {formatNumber(selectedItem.currentStock)} /{' '}
                    {formatNumber(selectedItem.reservedStock)} {selectedItem.quantityUnit}
                  </p>
                </div>
                <div>
                  <span className="text-muted-foreground">Available Stock</span>
                  <p className="font-mono font-bold text-blue-700">
                    {formatNumber(selectedItem.availableStock)} {selectedItem.quantityUnit}
                  </p>
                </div>
                <div>
                  <span className="text-muted-foreground">Lead Time / Safety</span>
                  <p className="font-mono font-semibold text-slate-800">
                    {selectedItem.supplierLeadTimeDays}d / {formatNumber(selectedItem.safetyStock)}
                  </p>
                </div>
                <div>
                  <span className="text-muted-foreground">Last Restocked</span>
                  <p className="font-medium text-slate-800">
                    {formatDateTime(selectedItem.lastRestockedDate)}
                  </p>
                </div>
                <div>
                  <span className="text-muted-foreground">Next Expected Replenishment</span>
                  <p className="font-medium text-slate-800">
                    {formatDateTime(selectedItem.expectedNextReplenishmentDate)}
                  </p>
                </div>
                <div>
                  <span className="text-muted-foreground">Supplier (Demo)</span>
                  <p className="font-medium text-slate-800">{selectedItem.supplierName}</p>
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-semibold text-slate-900">
                  Linked Replenishment Shipments ({selectedItem.linkedShipments.length})
                </p>
                {selectedItem.linkedShipments.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    No replenishment shipments currently linked to this SKU.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {selectedItem.linkedShipments.map((s) => (
                      <div
                        key={s.shipmentId}
                        className="flex items-center justify-between rounded-lg border border-border px-3 py-2 text-xs"
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <Link
                              to={`/shipments/${s.shipmentId}`}
                              onClick={() => setSelectedItem(null)}
                              className="font-mono font-bold text-primary hover:underline"
                            >
                              {s.shipmentId}
                            </Link>
                            <ShipmentStatusBadge status={s.status} />
                          </div>
                          <p className="mt-0.5 text-[11px] text-muted-foreground">
                            +{formatNumber(s.quantity)} {selectedItem.quantityUnit} &bull; ETA{' '}
                            {formatDateTime(s.estimatedDelivery)}
                          </p>
                        </div>
                        {s.status === 'Delivered' && !s.inventoryReceived && (
                          <Button
                            size="sm"
                            disabled={busyId === s.shipmentId}
                            onClick={() => void handleConfirmReceipt(s.shipmentId)}
                          >
                            Confirm Receipt
                          </Button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <p className="text-xs font-semibold text-slate-900">
                  Recent Consumption History ({selectedItem.consumptionHistory.length})
                </p>
                <div className="max-h-40 overflow-y-auto space-y-1.5">
                  {[...selectedItem.consumptionHistory].reverse().map((c, idx) => (
                    <div
                      key={idx}
                      className="flex items-center justify-between rounded border border-border/70 bg-slate-50 px-2.5 py-1.5 text-xs"
                    >
                      <span className="text-slate-700">{c.notes || 'Daily consumption'}</span>
                      <span className="font-mono font-semibold text-slate-900">
                        -{c.quantityUsed} ({formatIstDate(c.date)})
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
