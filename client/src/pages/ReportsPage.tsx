import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  ClipboardCheck,
  Download,
  ExternalLink,
  FileText,
  RefreshCw,
  Search,
  Warehouse,
} from 'lucide-react';
import { ApiError, confirmReplenishmentReceipt, fetchReports } from '@/lib/api';
import {
  downloadReportCsv,
  downloadReportPdf,
  downloadReportsListCsv,
  downloadReportsListPdf,
  extractReportDeliveryMeta,
} from '@/lib/reportExport';
import { STORAGE_KEYS, readLocalStorage, writeLocalStorage } from '@/lib/storage';
import { formatDateTime, formatInr, formatNumber } from '@/lib/utils';
import { useAppState } from '@/context/AppStateContext';
import { useToast } from '@/context/ToastContext';
import type { ReportRecord, ReportsSummary, ReportType } from '@/types/shipment';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorBanner } from '@/components/shared/StatePanels';

interface PersistedReportsFilters {
  typeFilter: 'All' | ReportType;
  search: string;
}

const REPORT_TYPE_LABEL: Record<ReportType, string> = {
  delivery_pod: 'Delivery Report (e-POD)',
  awaiting_receipt: 'Awaiting Warehouse Receipt',
  confirmed_receipt: 'Confirmed Receipt',
  warehouse_alert: 'Smart Warehouse Action',
  route_optimization: 'Route Optimization',
};

export function ReportsPage() {
  const { lastMutationVersion, notifyDataChanged } = useAppState();
  const { toast } = useToast();

  const savedFilters = useMemo(
    () =>
      readLocalStorage<PersistedReportsFilters>(STORAGE_KEYS.REPORTS_FILTERS, {
        typeFilter: 'All',
        search: '',
      }),
    []
  );

  const cachedReports = useMemo(
    () =>
      readLocalStorage<{ reports: ReportRecord[]; summary: ReportsSummary } | null>(
        STORAGE_KEYS.CACHE_REPORTS,
        null
      ),
    []
  );

  const [reports, setReports] = useState<ReportRecord[]>(cachedReports?.reports ?? []);
  const [summary, setSummary] = useState<ReportsSummary>(
    cachedReports?.summary ?? {
      totalReports: 0,
      deliveryPodCount: 0,
      awaitingReceiptCount: 0,
      confirmedReceiptCount: 0,
      warehouseAlertCount: 0,
      routeOptimizationCount: 0,
    }
  );
  const [typeFilter, setTypeFilter] = useState<'All' | ReportType>(savedFilters.typeFilter);
  const [search, setSearch] = useState(savedFilters.search);
  const [loading, setLoading] = useState(cachedReports === null);
  const [error, setError] = useState<{ message: string; code?: string } | null>(null);
  const [busyShipmentId, setBusyShipmentId] = useState<string | null>(null);
  const [confirmTarget, setConfirmTarget] = useState<ReportRecord | null>(null);
  const [receiverName, setReceiverName] = useState('Warehouse Receiving Lead');
  const [receiverContact, setReceiverContact] = useState('+91-80-4090-1200');
  const [deliveryAddressInput, setDeliveryAddressInput] = useState('');
  const [receiverNotesInput, setReceiverNotesInput] = useState('');
  const [confirmedReportModal, setConfirmedReportModal] = useState<ReportRecord | null>(null);

  useEffect(() => {
    writeLocalStorage<PersistedReportsFilters>(STORAGE_KEYS.REPORTS_FILTERS, {
      typeFilter,
      search,
    });
  }, [typeFilter, search]);

  const loadReports = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      setError(null);
      try {
        const res = await fetchReports();
        setReports(res.reports);
        setSummary(res.summary);
        writeLocalStorage(STORAGE_KEYS.CACHE_REPORTS, res);
      } catch (err) {
        if (!cachedReports) {
          if (err instanceof ApiError) {
            setError({ message: err.message, code: err.code });
          } else {
            setError({ message: 'Unable to load reports from SQLite3 backend.' });
          }
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [cachedReports]
  );

  useEffect(() => {
    void loadReports(reports.length > 0 && lastMutationVersion > 0);
  }, [loadReports, lastMutationVersion]);

  const awaitingReceipts = useMemo(
    () => reports.filter((r) => r.reportType === 'awaiting_receipt'),
    [reports]
  );

  const filteredReports = useMemo(() => {
    const q = search.trim().toLowerCase();
    return reports.filter((r) => {
      if (typeFilter !== 'All' && r.reportType !== typeFilter) return false;
      if (!q) return true;
      return (
        r.reportId.toLowerCase().includes(q) ||
        r.title.toLowerCase().includes(q) ||
        r.summary.toLowerCase().includes(q) ||
        (r.shipmentId || '').toLowerCase().includes(q) ||
        (r.warehouse || '').toLowerCase().includes(q)
      );
    });
  }, [reports, typeFilter, search]);

  const openConfirmModal = (report: ReportRecord) => {
    const meta = extractReportDeliveryMeta(report);
    setConfirmTarget(report);
    setReceiverName(meta.receiverName || 'Warehouse Receiving Lead');
    setReceiverContact(meta.receiverContact || '+91-80-4090-1200');
    setDeliveryAddressInput(meta.deliveryAddress || report.warehouse || '');
    setReceiverNotesInput('Physical stock counted, intact, and accepted at warehouse.');
  };

  const handleConfirmReceipt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!confirmTarget?.shipmentId) return;
    const shipmentId = confirmTarget.shipmentId;
    setBusyShipmentId(shipmentId);
    try {
      const res = await confirmReplenishmentReceipt(
        shipmentId,
        receiverName.trim() || 'Warehouse Receiving Lead',
        {
          receiverContact: receiverContact.trim(),
          deliveryAddress: deliveryAddressInput.trim(),
          receiverNotes: receiverNotesInput.trim(),
        }
      );
      const freshReports = await fetchReports();
      setReports(freshReports.reports);
      setSummary(freshReports.summary);
      writeLocalStorage(STORAGE_KEYS.CACHE_REPORTS, freshReports);

      const confirmedEntry =
        freshReports.reports.find(
          (r) => r.shipmentId === shipmentId && r.reportType === 'confirmed_receipt'
        ) ?? {
          ...confirmTarget,
          reportType: 'confirmed_receipt' as const,
          status: 'Confirmed' as const,
          title: `Warehouse Receipt Confirmed — ${shipmentId}`,
          summary: `+${formatNumber(res.shipment.quantity)} ${res.inventory.quantityUnit} verified by ${receiverName.trim()} at ${deliveryAddressInput.trim() || res.inventory.warehouse}.`,
          updatedAt: new Date().toISOString(),
        };

      setConfirmTarget(null);
      setConfirmedReportModal(confirmedEntry);
      toast({
        variant: 'success',
        title: `Receipt confirmed (${shipmentId})`,
        description: `Report ready to download (+${formatNumber(res.shipment.quantity)} ${res.inventory.quantityUnit} added to ${res.inventory.warehouse}).`,
      });
      notifyDataChanged();
    } catch (err) {
      toast({
        variant: 'error',
        title: 'Confirmation failed',
        description: err instanceof Error ? err.message : 'Unable to confirm warehouse receipt.',
      });
    } finally {
      setBusyShipmentId(null);
    }
  };

  const downloadableReports = useMemo(
    () =>
      filteredReports.filter(
        (r) => r.status === 'Confirmed' || r.status === 'Recorded'
      ),
    [filteredReports]
  );

  const handleExportCsv = () => {
    downloadReportsListCsv(downloadableReports.length > 0 ? downloadableReports : filteredReports);
  };

  const handleExportPdf = () => {
    downloadReportsListPdf(downloadableReports.length > 0 ? downloadableReports : filteredReports);
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-24 w-full rounded-xl" />
          ))}
        </div>
        <Skeleton className="h-64 w-full rounded-xl" />
      </div>
    );
  }

  if (error) {
    return (
      <ErrorBanner
        title="Reports Unavailable"
        message={error.message}
        code={error.code}
        onRetry={() => void loadReports(false)}
      />
    );
  }

  const kpis = [
    {
      label: 'Delivery Reports (e-POD)',
      value: summary.deliveryPodCount,
      icon: FileText,
      border: 'border-t-emerald-600',
      iconClass: 'bg-emerald-50 text-emerald-700',
    },
    {
      label: 'Awaiting Receipt Confirmation',
      value: summary.awaitingReceiptCount,
      icon: ClipboardCheck,
      border: 'border-t-amber-500',
      iconClass: 'bg-amber-50 text-amber-600',
    },
    {
      label: 'Confirmed Warehouse Receipts',
      value: summary.confirmedReceiptCount,
      icon: CheckCircle2,
      border: 'border-t-emerald-500',
      iconClass: 'bg-emerald-50 text-emerald-600',
    },
    {
      label: 'Smart Warehouse & Routes',
      value: summary.warehouseAlertCount + summary.routeOptimizationCount,
      icon: Warehouse,
      border: 'border-t-blue-600',
      iconClass: 'bg-blue-50 text-blue-600',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-bold tracking-tight text-slate-900">
            Downloadable Reports (CSV &amp; PDF)
          </h2>
          <p className="text-xs text-muted-foreground">
            Delivery proofs, confirmed warehouse receipts, and optimizer reports available as CSV
            and PDF files.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={handleExportCsv}
            disabled={filteredReports.length === 0}
          >
            <Download className="h-3.5 w-3.5" />
            Download All (CSV)
          </Button>
          <Button
            size="sm"
            onClick={handleExportPdf}
            disabled={filteredReports.length === 0}
          >
            <Download className="h-3.5 w-3.5" />
            Download All (PDF)
          </Button>
          <Button variant="outline" size="sm" onClick={() => void loadReports(false)}>
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </Button>
        </div>
      </div>

      {/* KPI Strip */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <Card key={kpi.label} className={`border-t-2 ${kpi.border}`}>
              <CardContent className="flex items-center justify-between p-4">
                <div>
                  <p className="text-xs font-medium text-muted-foreground">{kpi.label}</p>
                  <p className="mt-1.5 text-2xl font-bold text-slate-900">{kpi.value}</p>
                </div>
                <div className={`rounded-lg p-2.5 ${kpi.iconClass}`}>
                  <Icon className="h-4 w-4" />
                </div>
              </CardContent>
            </Card>
          );
        })}
      </section>

      {/* Dedicated Section: Delivered Replenishment Shipments Awaiting Warehouse Receipt Confirmation */}
      <Card className="border-blue-200 bg-blue-50/40">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-sm text-blue-950">
            <ClipboardCheck className="h-4 w-4 text-primary" />
            Delivered Replenishment Shipments Awaiting Warehouse Receipt Confirmation
          </CardTitle>
          <CardDescription>
            Verify physical arrival at the warehouse to add incoming stock into available inventory
            and archive the confirmation report.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {awaitingReceipts.length === 0 ? (
            <div className="rounded-lg border border-blue-200/80 bg-white p-4 text-xs text-slate-600">
              All delivered replenishment shipments have been confirmed and recorded in your ledger.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {awaitingReceipts.map((rec) => {
                const productName =
                  typeof rec.payload?.productName === 'string'
                    ? rec.payload.productName
                    : rec.title;
                return (
                  <div
                    key={rec.reportId}
                    className="flex flex-col gap-3 rounded-xl border border-blue-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="space-y-1 text-xs">
                      <div className="flex flex-wrap items-center gap-2">
                        {rec.shipmentId && (
                          <Link
                            to={`/shipments/${rec.shipmentId}`}
                            className="inline-flex items-center gap-1 font-mono font-bold text-primary hover:underline"
                          >
                            {rec.shipmentId}
                            <ExternalLink className="h-3 w-3" />
                          </Link>
                        )}
                        <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                          Delivered · Pending Confirmation
                        </span>
                      </div>
                      <p className="font-semibold text-slate-900">
                        {productName}
                        {rec.quantity
                          ? ` (+${formatNumber(rec.quantity)} ${rec.quantityUnit || 'Units'})`
                          : ''}
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        {rec.warehouse || 'Warehouse'} &bull;{' '}
                        {rec.estimatedValueInr ? formatInr(rec.estimatedValueInr) : ''}
                      </p>
                    </div>
                    <Button
                      size="sm"
                      disabled={busyShipmentId === rec.shipmentId}
                      onClick={() => openConfirmModal(rec)}
                    >
                      {busyShipmentId === rec.shipmentId ? 'Confirming...' : 'Confirm Receipt'}
                    </Button>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Filter Toolbar */}
      <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-3.5 shadow-card lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { value: 'All', label: 'All Reports' },
              { value: 'delivery_pod', label: 'Delivery Reports (e-POD)' },
              { value: 'awaiting_receipt', label: 'Awaiting Receipt' },
              { value: 'confirmed_receipt', label: 'Confirmed Receipts' },
              { value: 'warehouse_alert', label: 'Smart Warehouse' },
              { value: 'route_optimization', label: 'Route Optimizer' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.value}
              type="button"
              onClick={() => setTypeFilter(tab.value)}
              className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                typeFilter === tab.value
                  ? 'bg-navy-900 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative sm:w-72">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search report ID, shipment, warehouse..."
            className="h-9 pl-8 text-xs"
          />
        </div>
      </div>

      {/* Stored Downloadable Report Files (CSV & PDF) */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2">
            <FileText className="h-4 w-4 text-primary" />
            Downloadable Report Files ({downloadableReports.length})
          </CardTitle>
          <CardDescription>
            Each confirmed or recorded report is available for instant download in CSV and PDF
            formats.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {downloadableReports.length === 0 ? (
            <EmptyState
              icon={FileText}
              title="No downloadable CSV/PDF files match this filter"
              description="Confirm a delivered replenishment above or mark a shipment Delivered to generate CSV and PDF report files."
              actionLabel="Show All Files"
              onAction={() => {
                setTypeFilter('All');
                setSearch('');
              }}
            />
          ) : (
            <div className="divide-y divide-border/80">
              {downloadableReports.map((rep) => {
                const delMeta = extractReportDeliveryMeta(rep);
                const showDeliveryMeta =
                  rep.reportType === 'delivery_pod' ||
                  rep.reportType === 'confirmed_receipt';
                return (
                  <div
                    key={rep.reportId}
                    className="flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold text-slate-900">
                          {rep.reportId}
                        </span>
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                          {REPORT_TYPE_LABEL[rep.reportType]}
                        </span>
                        <span className="rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-700">
                          .csv &bull; .pdf
                        </span>
                      </div>
                      <p className="text-xs font-semibold text-slate-900">{rep.title}</p>
                      <p className="text-xs text-muted-foreground">{rep.summary}</p>
                      {showDeliveryMeta ? (
                        <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-600">
                          <span>
                            <strong>Time:</strong> {formatDateTime(delMeta.deliveredAt)}
                          </span>
                          <span>
                            <strong>Address:</strong> {delMeta.deliveryAddress}
                          </span>
                          <span>
                            <strong>Receiver:</strong> {delMeta.receiverName} ({delMeta.receiverContact})
                          </span>
                        </div>
                      ) : (
                        <p className="text-[11px] text-slate-500">
                          Updated {formatDateTime(rep.updatedAt)}
                          {rep.warehouse ? ` • ${rep.warehouse}` : ''}
                          {rep.estimatedValueInr ? ` • ${formatInr(rep.estimatedValueInr)}` : ''}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => downloadReportCsv(rep)}
                      >
                        <Download className="h-3.5 w-3.5" />
                        {rep.reportId}.csv
                      </Button>
                      <Button
                        size="sm"
                        onClick={() => downloadReportPdf(rep)}
                      >
                        <Download className="h-3.5 w-3.5" />
                        {rep.reportId}.pdf
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Immediate Downloadable Report Modal when Receipt is Confirmed */}
      <Dialog
        open={Boolean(confirmedReportModal)}
        onOpenChange={(open) => !open && setConfirmedReportModal(null)}
      >
        <DialogContent className="max-w-lg">
          {confirmedReportModal && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                  Receipt Confirmed — Download Report
                </DialogTitle>
                <DialogDescription>
                  {confirmedReportModal.reportId} has been stored in SQLite3 Reports and is ready
                  to download.
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-3 text-xs">
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5">
                  <p className="font-semibold text-emerald-950">{confirmedReportModal.title}</p>
                  <p className="mt-1 text-emerald-900">{confirmedReportModal.summary}</p>
                </div>

                {(() => {
                  const meta = extractReportDeliveryMeta(confirmedReportModal);
                  return (
                    <div className="grid grid-cols-2 gap-2.5">
                      <div className="rounded-lg border border-border bg-slate-50 p-2.5">
                        <span className="text-muted-foreground">Delivery / Receipt Time</span>
                        <p className="mt-0.5 font-semibold text-slate-900">
                          {formatDateTime(meta.deliveredAt)}
                        </p>
                      </div>
                      <div className="rounded-lg border border-border bg-slate-50 p-2.5">
                        <span className="text-muted-foreground">Delivery Address</span>
                        <p className="mt-0.5 font-semibold text-slate-900">
                          {meta.deliveryAddress}
                        </p>
                      </div>
                      <div className="rounded-lg border border-border bg-slate-50 p-2.5">
                        <span className="text-muted-foreground">Receiver Name</span>
                        <p className="mt-0.5 font-semibold text-slate-900">{meta.receiverName}</p>
                      </div>
                      <div className="rounded-lg border border-border bg-slate-50 p-2.5">
                        <span className="text-muted-foreground">Receiver Contact</span>
                        <p className="mt-0.5 font-semibold text-slate-900">
                          {meta.receiverContact}
                        </p>
                      </div>
                    </div>
                  );
                })()}
              </div>

              <div className="flex flex-wrap justify-end gap-2 pt-2">
                <Button
                  variant="outline"
                  onClick={() => downloadReportCsv(confirmedReportModal)}
                >
                  <Download className="h-3.5 w-3.5" />
                  Download CSV
                </Button>
                <Button onClick={() => downloadReportPdf(confirmedReportModal)}>
                  <Download className="h-3.5 w-3.5" />
                  Download PDF
                </Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Receiver Details Input Modal before Confirming Receipt */}
      <Dialog
        open={Boolean(confirmTarget)}
        onOpenChange={(open) => !open && setConfirmTarget(null)}
      >
        <DialogContent className="max-w-md">
          {confirmTarget && (
            <form onSubmit={handleConfirmReceipt} className="space-y-4">
              <DialogHeader>
                <DialogTitle>Confirm Warehouse Receipt — {confirmTarget.shipmentId}</DialogTitle>
                <DialogDescription>
                  Enter receiver details to generate the downloadable report with time, address, and
                  receiver data.
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-3 text-xs">
                <div className="space-y-1">
                  <label className="font-medium text-slate-700">Receiver Name</label>
                  <Input
                    value={receiverName}
                    onChange={(e) => setReceiverName(e.target.value)}
                    placeholder="e.g. Rajesh Nair"
                    required
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-medium text-slate-700">Receiver Contact</label>
                  <Input
                    value={receiverContact}
                    onChange={(e) => setReceiverContact(e.target.value)}
                    placeholder="+91-98..."
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-medium text-slate-700">Delivery Address / Warehouse</label>
                  <Input
                    value={deliveryAddressInput}
                    onChange={(e) => setDeliveryAddressInput(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-medium text-slate-700">Verification Notes</label>
                  <Input
                    value={receiverNotesInput}
                    onChange={(e) => setReceiverNotesInput(e.target.value)}
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setConfirmTarget(null)}
                  disabled={Boolean(busyShipmentId)}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={Boolean(busyShipmentId)}>
                  {busyShipmentId ? 'Confirming...' : 'Confirm & Generate Report'}
                </Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
