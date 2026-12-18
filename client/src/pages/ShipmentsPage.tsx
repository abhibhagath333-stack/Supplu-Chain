import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Eye,
  Pencil,
  Plus,
  Search,
  Trash2,
  Truck,
} from 'lucide-react';
import {
  ApiError,
  createShipment,
  deleteShipment,
  fetchShipments,
  updateShipment,
} from '@/lib/api';
import { STORAGE_KEYS, readLocalStorage, writeLocalStorage } from '@/lib/storage';
import { formatDateTime, formatInr, formatKm, formatNumber } from '@/lib/utils';
import { useAppState } from '@/context/AppStateContext';
import { useToast } from '@/context/ToastContext';
import {
  SHIPMENT_STATUSES,
  type CreateShipmentPayload,
  type PaginationMeta,
  type Shipment,
  type ShipmentStatus,
} from '@/types/shipment';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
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
import {
  DelayRiskBadge,
  RiskScoreBadge,
  ShipmentStatusBadge,
} from '@/components/shared/StatusBadge';
import { ShipmentFormDialog } from '@/components/shipments/ShipmentFormDialog';

type SortField = 'createdAt' | 'shipmentId' | 'quantity' | 'dispatchDate' | 'estimatedDelivery';

interface PersistedShipmentsFilters {
  statusFilter: 'All' | ShipmentStatus;
  sortBy: SortField;
  sortOrder: 'asc' | 'desc';
}

export function ShipmentsPage() {
  const {
    globalSearch,
    setGlobalSearch,
    lastMutationVersion,
    latestSocketEvent,
    notifyDataChanged,
    settings,
    simulationState,
  } = useAppState();
  const { toast } = useToast();
  const navigate = useNavigate();

  const savedFilters = useMemo(
    () =>
      readLocalStorage<PersistedShipmentsFilters>(STORAGE_KEYS.SHIPMENTS_FILTERS, {
        statusFilter: 'All',
        sortBy: 'createdAt',
        sortOrder: 'desc',
      }),
    []
  );

  const cachedShipments = useMemo(
    () => readLocalStorage<Shipment[]>(STORAGE_KEYS.CACHE_SHIPMENTS, []),
    []
  );

  const [shipments, setShipments] = useState<Shipment[]>(cachedShipments);
  const [meta, setMeta] = useState<PaginationMeta>({
    page: 1,
    limit: settings.defaultPageSize,
    total: cachedShipments.length,
    totalPages: Math.max(1, Math.ceil(cachedShipments.length / settings.defaultPageSize)),
    hasNextPage: false,
    hasPrevPage: false,
  });

  const [statusFilter, setStatusFilter] = useState<'All' | ShipmentStatus>(savedFilters.statusFilter);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(settings.defaultPageSize);
  const [sortBy, setSortBy] = useState<SortField>(savedFilters.sortBy);
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>(savedFilters.sortOrder);
  const [debouncedSearch, setDebouncedSearch] = useState(globalSearch);

  const [loading, setLoading] = useState(cachedShipments.length === 0);
  const [error, setError] = useState<{ message: string; code?: string } | null>(null);

  useEffect(() => {
    writeLocalStorage<PersistedShipmentsFilters>(STORAGE_KEYS.SHIPMENTS_FILTERS, {
      statusFilter,
      sortBy,
      sortOrder,
    });
  }, [statusFilter, sortBy, sortOrder]);

  // Dialog states
  const [formOpen, setFormOpen] = useState(false);
  const [editingShipment, setEditingShipment] = useState<Shipment | null>(null);
  const [deletingTarget, setDeletingTarget] = useState<Shipment | null>(null);
  const [deletingBusy, setDeletingBusy] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(globalSearch);
      setPage(1);
    }, 280);
    return () => window.clearTimeout(timer);
  }, [globalSearch]);

  const loadShipments = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      setError(null);
      try {
        const res = await fetchShipments({
          search: debouncedSearch,
          status: statusFilter,
          page,
          limit,
          sortBy,
          sortOrder,
        });
        setShipments(res.shipments);
        setMeta(res.meta);
        if (!debouncedSearch && statusFilter === 'All' && page === 1) {
          writeLocalStorage(STORAGE_KEYS.CACHE_SHIPMENTS, res.shipments);
        }
      } catch (err) {
        if (cachedShipments.length === 0) {
          if (err instanceof ApiError) {
            setError({ message: err.message, code: err.code });
          } else {
            setError({ message: 'Unable to fetch shipments from backend API.' });
          }
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [debouncedSearch, statusFilter, page, limit, sortBy, sortOrder, cachedShipments.length]
  );

  // Immediately patch in-memory table rows on incoming Socket.IO events without refreshing
  useEffect(() => {
    if (!latestSocketEvent) return;
    const payloadShipment = latestSocketEvent.shipment as Shipment;
    if (!payloadShipment?.shipmentId) return;

    if (latestSocketEvent.eventType === 'shipment:deleted') {
      setShipments((prev) => prev.filter((s) => s.shipmentId !== payloadShipment.shipmentId));
      return;
    }

    setShipments((prev) => {
      const idx = prev.findIndex((s) => s.shipmentId === payloadShipment.shipmentId);
      if (idx === -1) return prev;
      const next = [...prev];
      next[idx] = payloadShipment;
      return next;
    });
  }, [latestSocketEvent]);

  useEffect(() => {
    void loadShipments(shipments.length > 0 && lastMutationVersion > 0);
  }, [loadShipments, lastMutationVersion]);

  const handleSort = (field: SortField) => {
    if (sortBy === field) {
      setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(field);
      setSortOrder('asc');
    }
    setPage(1);
  };

  const renderSortIcon = (field: SortField) => {
    if (sortBy !== field) return <ArrowUpDown className="h-3 w-3 text-slate-400" />;
    return sortOrder === 'asc' ? (
      <ArrowUp className="h-3 w-3 text-primary" />
    ) : (
      <ArrowDown className="h-3 w-3 text-primary" />
    );
  };

  const handleSaveShipment = async (payload: CreateShipmentPayload) => {
    if (editingShipment) {
      const { shipmentId: _ignored, ...updateBody } = payload;
      const updated = await updateShipment(editingShipment.shipmentId, updateBody);
      toast({
        variant: 'success',
        title: `Shipment ${updated.shipmentId} updated`,
        description: `${updated.productName} saved to SQLite3.`,
      });
    } else {
      const created = await createShipment(payload);
      toast({
        variant: 'success',
        title: `Shipment ${created.shipmentId} registered`,
        description: `${created.origin} → ${created.destination}`,
      });
    }
    notifyDataChanged();
  };

  const handleConfirmDelete = async () => {
    if (!deletingTarget) return;
    setDeletingBusy(true);
    try {
      await deleteShipment(deletingTarget.shipmentId);
      toast({
        variant: 'info',
        title: `Shipment ${deletingTarget.shipmentId} deleted`,
        description: 'Manifest removed from database.',
      });
      setDeletingTarget(null);
      notifyDataChanged();
    } catch (err) {
      toast({
        variant: 'error',
        title: 'Delete failed',
        description: err instanceof Error ? err.message : 'Could not delete shipment.',
      });
    } finally {
      setDeletingBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Filter & Register Toolbar */}
      <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
        <Tabs
          value={statusFilter}
          onValueChange={(v) => {
            setStatusFilter(v as 'All' | ShipmentStatus);
            setPage(1);
          }}
        >
          <TabsList className="flex-wrap h-auto">
            <TabsTrigger value="All">All</TabsTrigger>
            {SHIPMENT_STATUSES.map((s) => (
              <TabsTrigger key={s} value={s}>
                {s}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>

        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
          <div className="relative sm:w-72">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <Input
              value={globalSearch}
              onChange={(e) => setGlobalSearch(e.target.value)}
              placeholder="Search shipment ID or product..."
              className="pl-8 bg-white"
            />
          </div>

          <Button
            onClick={() => {
              setEditingShipment(null);
              setFormOpen(true);
            }}
            className="shrink-0"
          >
            <Plus className="h-4 w-4" />
            Register Shipment
          </Button>
        </div>
      </div>

      {simulationState.running && (
        <div className="flex items-center justify-between rounded-xl border border-blue-200 bg-blue-50/80 px-4 py-2.5 text-xs text-blue-900">
          <span>
            <strong>Live Socket.IO Simulation Active:</strong> Watching{' '}
            <span className="font-mono font-bold">{simulationState.shipmentId}</span> (Step{' '}
            {simulationState.stepIndex}/{simulationState.totalSteps}) — table updates automatically.
          </span>
          <Link to="/live-tracking" className="font-semibold text-primary hover:underline">
            View on Map
          </Link>
        </div>
      )}

      {error && (
        <ErrorBanner
          title="Could Not Load Shipments"
          message={error.message}
          code={error.code}
          onRetry={() => void loadShipments()}
        />
      )}

      {/* Complete Shipment Management Table */}
      <Card>
        <CardContent className="p-0">
          {loading ? (
            <div className="p-5 space-y-3">
              {Array.from({ length: 6 }).map((_, idx) => (
                <Skeleton key={idx} className="h-12 w-full" />
              ))}
            </div>
          ) : shipments.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={Truck}
                title="No shipments found"
                description={
                  debouncedSearch || statusFilter !== 'All'
                    ? 'Try clearing your search query or status filter.'
                    : 'No shipments have been registered yet.'
                }
                actionLabel={
                  debouncedSearch || statusFilter !== 'All'
                    ? 'Reset Filters'
                    : 'Register First Shipment'
                }
                onAction={() => {
                  if (debouncedSearch || statusFilter !== 'All') {
                    setGlobalSearch('');
                    setStatusFilter('All');
                    setPage(1);
                  } else {
                    setEditingShipment(null);
                    setFormOpen(true);
                  }
                }}
              />
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>
                    <button
                      type="button"
                      onClick={() => handleSort('shipmentId')}
                      className="inline-flex items-center gap-1 hover:text-slate-900"
                    >
                      Shipment ID
                      {renderSortIcon('shipmentId')}
                    </button>
                  </TableHead>
                  <TableHead>
                    <button
                      type="button"
                      onClick={() => handleSort('quantity')}
                      className="inline-flex items-center gap-1 hover:text-slate-900"
                    >
                      Product
                      {renderSortIcon('quantity')}
                    </button>
                  </TableHead>
                  <TableHead>Origin</TableHead>
                  <TableHead>Destination</TableHead>
                  <TableHead>Supplier</TableHead>
                  <TableHead>
                    <button
                      type="button"
                      onClick={() => handleSort('dispatchDate')}
                      className="inline-flex items-center gap-1 hover:text-slate-900"
                    >
                      Dispatch Date
                      {renderSortIcon('dispatchDate')}
                    </button>
                  </TableHead>
                  <TableHead>
                    <button
                      type="button"
                      onClick={() => handleSort('estimatedDelivery')}
                      className="inline-flex items-center gap-1 hover:text-slate-900"
                    >
                      Estimated Delivery
                      {renderSortIcon('estimatedDelivery')}
                    </button>
                  </TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Risk Score</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {shipments.map((s) => (
                  <TableRow key={s._id}>
                    <TableCell>
                      <Link
                        to={`/shipments/${s.shipmentId}`}
                        className="font-mono text-xs font-bold text-primary hover:underline"
                      >
                        {s.shipmentId}
                      </Link>
                    </TableCell>
                    <TableCell className="max-w-[230px]">
                      <div className="truncate font-medium text-slate-800">{s.productName}</div>
                      <div className="text-[11px] text-muted-foreground">
                        {formatNumber(s.quantity)} {s.quantityUnit || 'Reams'}
                        {s.estimatedValueInr ? ` · ${formatInr(s.estimatedValueInr)}` : ''}
                      </div>
                    </TableCell>
                    <TableCell className="max-w-[170px] truncate text-xs text-slate-700">
                      {s.origin}
                    </TableCell>
                    <TableCell className="max-w-[170px]">
                      <div className="truncate text-xs text-slate-700">{s.destination}</div>
                      {s.distanceKm ? (
                        <div className="text-[11px] text-muted-foreground">
                          {formatKm(s.distanceKm)}
                        </div>
                      ) : null}
                    </TableCell>
                    <TableCell className="text-xs font-medium text-slate-700">
                      <div>{s.supplierName}</div>
                      <div className="text-[10px] text-muted-foreground">Demo Supplier</div>
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-xs text-slate-600">
                      {formatDateTime(s.dispatchDate)}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-xs text-slate-600">
                      {formatDateTime(s.estimatedDelivery)}
                    </TableCell>
                    <TableCell>
                      <ShipmentStatusBadge status={s.status} />
                    </TableCell>
                    <TableCell>
                      {s.riskAssessment ? (
                        <Link to={`/shipments/${s.shipmentId}`} className="inline-block">
                          <RiskScoreBadge
                            score={s.riskAssessment.score}
                            classification={s.riskAssessment.classification}
                          />
                        </Link>
                      ) : (
                        <DelayRiskBadge risk={s.delayRisk} />
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="inline-flex items-center justify-end gap-1">
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-8 w-8 text-slate-600 hover:text-primary"
                          title="View Details"
                          onClick={() => navigate(`/shipments/${s.shipmentId}`)}
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-8 w-8 text-slate-600 hover:text-slate-900"
                          title="Edit Shipment"
                          onClick={() => {
                            setEditingShipment(s);
                            setFormOpen(true);
                          }}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-8 w-8 text-slate-600 hover:text-red-600"
                          title="Delete Shipment"
                          onClick={() => setDeletingTarget(s)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>

        {/* Pagination Footer */}
        {!loading && meta.total > 0 && (
          <div className="flex flex-col gap-3 border-t border-border px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3 text-xs text-muted-foreground">
              <span>
                Showing page <strong className="text-slate-800">{meta.page}</strong> of{' '}
                <strong className="text-slate-800">{meta.totalPages}</strong> ({meta.total} total
                shipments)
              </span>
              <select
                value={limit}
                onChange={(e) => {
                  setLimit(Number(e.target.value));
                  setPage(1);
                }}
                className="h-7 rounded border border-input bg-white px-2 text-xs text-slate-700"
                aria-label="Rows per page"
              >
                <option value={5}>5 / page</option>
                <option value={10}>10 / page</option>
                <option value={20}>20 / page</option>
              </select>
            </div>

            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={!meta.hasPrevPage}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                Previous
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={!meta.hasNextPage}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
                <ChevronRight className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
        )}
      </Card>

      {/* Register / Edit Shipment Dialog */}
      <ShipmentFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        editingShipment={editingShipment}
        onSubmit={handleSaveShipment}
      />

      {/* Delete Confirmation Dialog */}
      <Dialog
        open={Boolean(deletingTarget)}
        onOpenChange={(open) => !open && setDeletingTarget(null)}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Delete Shipment {deletingTarget?.shipmentId}?</DialogTitle>
            <DialogDescription>
              This permanently removes <strong>{deletingTarget?.productName}</strong> from SQLite3
              and cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2 pt-2">
            <Button
              variant="outline"
              onClick={() => setDeletingTarget(null)}
              disabled={deletingBusy}
            >
              Cancel
            </Button>
            <Button variant="destructive" onClick={handleConfirmDelete} disabled={deletingBusy}>
              {deletingBusy ? 'Deleting...' : 'Confirm Delete'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
