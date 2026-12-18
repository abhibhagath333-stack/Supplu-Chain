import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertOctagon,
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Clock,
  MapPin,
  Radio,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  Truck,
} from 'lucide-react';
import { ApiError, fetchAlerts, reopenExceptionAlert, resolveExceptionAlert } from '@/lib/api';
import { STORAGE_KEYS, readLocalStorage, writeLocalStorage } from '@/lib/storage';
import { formatDateTime, formatRelativeTime } from '@/lib/utils';
import { useAppState } from '@/context/AppStateContext';
import { useToast } from '@/context/ToastContext';
import type {
  ExceptionsSummary,
  HighRiskShipmentItem,
  SupplyAlert,
} from '@/types/shipment';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { EmptyState, ErrorBanner } from '@/components/shared/StatePanels';
import {
  AlertSeverityBadge,
  RiskScoreBadge,
  ShipmentStatusBadge,
} from '@/components/shared/StatusBadge';

interface PersistedExceptionsFilters {
  activeTab: 'active' | 'high-risk' | 'resolved';
  severityFilter: 'All' | 'Critical' | 'Warning';
  query: string;
}

export function ExceptionsPage() {
  const { lastMutationVersion, notifyDataChanged } = useAppState();
  const { toast } = useToast();
  const navigate = useNavigate();

  const savedFilters = useMemo(
    () =>
      readLocalStorage<PersistedExceptionsFilters>(STORAGE_KEYS.EXCEPTIONS_FILTERS, {
        activeTab: 'active',
        severityFilter: 'All',
        query: '',
      }),
    []
  );

  const cachedAlerts = useMemo(
    () =>
      readLocalStorage<{
        alerts: SupplyAlert[];
        resolvedAlerts: SupplyAlert[];
        highRiskShipments: HighRiskShipmentItem[];
        summary: ExceptionsSummary;
      } | null>(STORAGE_KEYS.CACHE_ALERTS, null),
    []
  );

  const [alerts, setAlerts] = useState<SupplyAlert[]>(cachedAlerts?.alerts ?? []);
  const [resolvedAlerts, setResolvedAlerts] = useState<SupplyAlert[]>(
    cachedAlerts?.resolvedAlerts ?? []
  );
  const [highRiskShipments, setHighRiskShipments] = useState<HighRiskShipmentItem[]>(
    cachedAlerts?.highRiskShipments ?? []
  );
  const [summary, setSummary] = useState<ExceptionsSummary>(
    cachedAlerts?.summary ?? {
      criticalExceptions: 0,
      warningExceptions: 0,
      highRiskShipments: 0,
      delayedShipments: 0,
      missingShipments: 0,
      resolvedExceptions: 0,
    }
  );

  const [activeTab, setActiveTab] = useState<'active' | 'high-risk' | 'resolved'>(
    savedFilters.activeTab
  );
  const [severityFilter, setSeverityFilter] = useState<'All' | 'Critical' | 'Warning'>(
    savedFilters.severityFilter
  );
  const [statusFilter, setStatusFilter] = useState<'All' | 'Delayed' | 'Missing'>('All');
  const [query, setQuery] = useState(savedFilters.query);

  const [loading, setLoading] = useState(cachedAlerts === null);
  const [error, setError] = useState<{ message: string; code?: string } | null>(null);
  const [busyAlertId, setBusyAlertId] = useState<string | null>(null);

  useEffect(() => {
    writeLocalStorage<PersistedExceptionsFilters>(STORAGE_KEYS.EXCEPTIONS_FILTERS, {
      activeTab,
      severityFilter,
      query,
    });
  }, [activeTab, severityFilter, query]);

  const loadExceptions = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      setError(null);
      try {
        const res = await fetchAlerts({ severity: severityFilter });
        setAlerts(res.alerts);
        setResolvedAlerts(res.resolvedAlerts);
        setHighRiskShipments(res.highRiskShipments);
        setSummary(res.summary);
        if (severityFilter === 'All') {
          writeLocalStorage(STORAGE_KEYS.CACHE_ALERTS, {
            alerts: res.alerts,
            resolvedAlerts: res.resolvedAlerts,
            highRiskShipments: res.highRiskShipments,
            summary: res.summary,
            meta: res.meta,
          });
        }
      } catch (err) {
        if (!cachedAlerts) {
          if (err instanceof ApiError) {
            setError({ message: err.message, code: err.code });
          } else {
            setError({ message: 'Failed to load exception dashboard from backend.' });
          }
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [severityFilter, cachedAlerts]
  );

  useEffect(() => {
    void loadExceptions(alerts.length > 0 && lastMutationVersion > 0);
  }, [loadExceptions, lastMutationVersion]);

  const filteredActive = useMemo(() => {
    const q = query.trim().toLowerCase();
    return alerts.filter((a) => {
      if (a.status !== 'Delayed' && a.status !== 'Missing') return false;
      if (statusFilter !== 'All' && a.status !== statusFilter) return false;
      if (!q) return true;
      return (
        a.shipmentId.toLowerCase().includes(q) ||
        a.exceptionType.toLowerCase().includes(q) ||
        a.location.toLowerCase().includes(q) ||
        a.productName.toLowerCase().includes(q)
      );
    });
  }, [alerts, query, statusFilter]);

  const filteredHighRisk = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return highRiskShipments;
    return highRiskShipments.filter(
      (item) =>
        item.shipmentId.toLowerCase().includes(q) ||
        item.productName.toLowerCase().includes(q) ||
        item.supplierName.toLowerCase().includes(q)
    );
  }, [highRiskShipments, query]);

  const filteredResolved = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return resolvedAlerts;
    return resolvedAlerts.filter(
      (a) =>
        a.shipmentId.toLowerCase().includes(q) ||
        a.exceptionType.toLowerCase().includes(q) ||
        a.location.toLowerCase().includes(q)
    );
  }, [resolvedAlerts, query]);

  const handleResolve = async (alert: SupplyAlert) => {
    setBusyAlertId(alert.alertId);
    try {
      await resolveExceptionAlert(
        alert.alertId,
        `Resolved by dispatcher (${alert.exceptionType}).`
      );
      toast({
        variant: 'success',
        title: `Exception ${alert.alertId} resolved`,
        description: `${alert.shipmentId} moved to Resolved Exceptions.`,
      });
      notifyDataChanged();
    } catch (err) {
      toast({
        variant: 'error',
        title: 'Resolution failed',
        description: err instanceof Error ? err.message : 'Unable to resolve exception.',
      });
    } finally {
      setBusyAlertId(null);
    }
  };

  const handleReopen = async (alert: SupplyAlert) => {
    setBusyAlertId(alert.alertId);
    try {
      await reopenExceptionAlert(alert.alertId);
      toast({
        variant: 'info',
        title: `Exception ${alert.alertId} reopened`,
        description: 'Returned to Active Exceptions queue.',
      });
      notifyDataChanged();
    } catch (err) {
      toast({
        variant: 'error',
        title: 'Reopen failed',
        description: err instanceof Error ? err.message : 'Unable to reopen exception.',
      });
    } finally {
      setBusyAlertId(null);
    }
  };

  if (loading) {
    return (
      <div className="space-y-5">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-24 w-full rounded-xl" />
          ))}
        </div>
        {Array.from({ length: 3 }).map((_, i) => (
          <Skeleton key={i} className="h-40 w-full rounded-xl" />
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <ErrorBanner
        title="Exception Dashboard Unavailable"
        message={error.message}
        code={error.code}
        onRetry={() => void loadExceptions(false)}
      />
    );
  }

  const summaryCards = [
    {
      label: 'Critical Exceptions',
      value: summary.criticalExceptions,
      icon: AlertOctagon,
      border: 'border-t-red-600',
      iconClass: 'bg-red-50 text-red-600',
    },
    {
      label: 'High-Risk Shipments',
      value: summary.highRiskShipments,
      icon: ShieldAlert,
      border: 'border-t-amber-500',
      iconClass: 'bg-amber-50 text-amber-600',
    },
    {
      label: 'Delayed Shipments',
      value: summary.delayedShipments,
      icon: Clock,
      border: 'border-t-amber-400',
      iconClass: 'bg-amber-50 text-amber-600',
    },
    {
      label: 'Missing Shipments',
      value: summary.missingShipments,
      icon: AlertTriangle,
      border: 'border-t-red-500',
      iconClass: 'bg-red-50 text-red-600',
    },
    {
      label: 'Resolved Exceptions',
      value: summary.resolvedExceptions,
      icon: CheckCircle2,
      border: 'border-t-emerald-500',
      iconClass: 'bg-emerald-50 text-emerald-600',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Exception Dashboard KPI Row */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {summaryCards.map((card) => {
          const Icon = card.icon;
          return (
            <Card key={card.label} className={`border-t-2 ${card.border}`}>
              <CardContent className="flex items-center justify-between p-4">
                <div>
                  <p className="text-xs font-medium text-muted-foreground">{card.label}</p>
                  <p className="mt-1.5 text-2xl font-bold text-slate-900">{card.value}</p>
                </div>
                <div className={`rounded-lg p-2.5 ${card.iconClass}`}>
                  <Icon className="h-4 w-4" />
                </div>
              </CardContent>
            </Card>
          );
        })}
      </section>

      {/* Tabs + Filters */}
      <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as typeof activeTab)}>
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <TabsList className="flex-wrap h-auto">
            <TabsTrigger value="active">
              Delayed &amp; Missing ({filteredActive.length})
            </TabsTrigger>
            <TabsTrigger value="high-risk">
              High-Risk Shipments ({filteredHighRisk.length})
            </TabsTrigger>
            <TabsTrigger value="resolved">
              Resolved Exceptions ({filteredResolved.length})
            </TabsTrigger>
          </TabsList>

          <div className="flex flex-wrap items-center gap-2.5">
            {activeTab === 'active' && (
              <>
                <select
                  value={statusFilter}
                  onChange={(e) =>
                    setStatusFilter(e.target.value as 'All' | 'Delayed' | 'Missing')
                  }
                  aria-label="Filter by Delayed or Missing status"
                  className="h-9 rounded-lg border border-input bg-white px-3 text-xs font-medium text-slate-700"
                >
                  <option value="All">Delayed &amp; Missing</option>
                  <option value="Delayed">Delayed Only</option>
                  <option value="Missing">Missing Only</option>
                </select>
                <select
                  value={severityFilter}
                  onChange={(e) =>
                    setSeverityFilter(e.target.value as 'All' | 'Critical' | 'Warning')
                  }
                  aria-label="Filter by severity"
                  className="h-9 rounded-lg border border-input bg-white px-3 text-xs font-medium text-slate-700"
                >
                  <option value="All">All Severities</option>
                  <option value="Critical">Critical Only</option>
                  <option value="Warning">Warning Only</option>
                </select>
              </>
            )}

            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search shipment, type, location..."
                className="pl-8 bg-white"
              />
            </div>

            <Button variant="outline" size="sm" onClick={() => void loadExceptions(false)}>
              <RefreshCw className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>

        {/* Active Exceptions Tab */}
        <TabsContent value="active" className="space-y-4">
          {filteredActive.length === 0 ? (
            <EmptyState
              icon={CheckCircle2}
              title="No delayed or missing exceptions"
              description="Only Delayed and Missing shipments appear here for resolution, and none are currently unresolved."
            />
          ) : (
            filteredActive.map((alert) => (
              <Card
                key={alert.alertId}
                className={
                  alert.severity === 'Critical'
                    ? 'border-l-4 border-l-red-600'
                    : 'border-l-4 border-l-amber-500'
                }
              >
                <CardContent className="p-5">
                  <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                    <div className="space-y-2.5 max-w-3xl">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          to={`/shipments/${alert.shipmentId}`}
                          className="font-mono text-sm font-bold text-primary hover:underline"
                        >
                          {alert.shipmentId}
                        </Link>
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-800">
                          {alert.exceptionType}
                        </span>
                        <AlertSeverityBadge severity={alert.severity} />
                        <ShipmentStatusBadge status={alert.status} />
                        <RiskScoreBadge
                          score={alert.riskScore}
                          classification={alert.riskClassification}
                        />
                      </div>

                      <p className="text-sm font-semibold text-slate-900">
                        {alert.productName} &bull;{' '}
                        <span className="font-normal text-slate-600">{alert.supplierName}</span>
                      </p>

                      <p className="text-xs leading-relaxed text-slate-700">{alert.reason}</p>

                      <div className="rounded-lg border border-blue-200/80 bg-blue-50/50 px-3 py-2 text-xs text-slate-800">
                        <strong className="text-blue-900">Recommended Action: </strong>
                        {alert.recommendedAction}
                      </div>

                      <div className="flex flex-wrap items-center gap-4 pt-1 text-xs text-muted-foreground">
                        <span className="flex items-center gap-1.5">
                          <MapPin className="h-3.5 w-3.5 text-slate-400" />
                          Last known: <strong className="text-slate-700">{alert.location}</strong>
                        </span>
                        <span className="flex items-center gap-1.5">
                          <CalendarClock className="h-3.5 w-3.5 text-slate-400" />
                          ETA:{' '}
                          <strong className="text-slate-700">
                            {formatDateTime(alert.estimatedDelivery)}
                          </strong>
                        </span>
                        <span>Detected: {formatRelativeTime(alert.detectionTime)}</span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => navigate(`/live-tracking?focus=${alert.shipmentId}`)}
                      >
                        <Radio className="h-3.5 w-3.5 text-primary" />
                        Track Map
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => navigate(`/shipments/${alert.shipmentId}`)}
                      >
                        Inspect
                      </Button>
                      <Button
                        size="sm"
                        disabled={busyAlertId === alert.alertId}
                        onClick={() => void handleResolve(alert)}
                      >
                        {busyAlertId === alert.alertId ? 'Resolving...' : 'Resolve Exception'}
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))
          )}
        </TabsContent>

        {/* High-Risk Shipments Tab */}
        <TabsContent value="high-risk" className="space-y-4">
          {filteredHighRisk.length === 0 ? (
            <EmptyState
              icon={Truck}
              title="No high-risk shipments"
              description="No active shipments currently score 61 or above on the delay risk engine."
            />
          ) : (
            filteredHighRisk.map((item) => (
              <Card key={item.shipmentId} className="border-l-4 border-l-amber-500">
                <CardContent className="p-5">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          to={`/shipments/${item.shipmentId}`}
                          className="font-mono text-sm font-bold text-primary hover:underline"
                        >
                          {item.shipmentId}
                        </Link>
                        <ShipmentStatusBadge status={item.status} />
                        <RiskScoreBadge
                          score={item.riskAssessment.score}
                          classification={item.riskAssessment.classification}
                        />
                      </div>
                      <p className="text-sm font-semibold text-slate-900">
                        {item.productName} &bull; {item.supplierName}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {item.origin} &rarr; {item.destination} &bull; ETA{' '}
                        {formatDateTime(item.estimatedDelivery)}
                      </p>
                      <div className="flex flex-wrap gap-2 pt-1">
                        {item.riskAssessment.factors
                          .filter((f) => f.points > 0)
                          .map((f, idx) => (
                            <span
                              key={`${f.factor}-${idx}`}
                              className="rounded-md border border-border bg-slate-50 px-2 py-1 text-[11px] text-slate-700"
                            >
                              <strong>{f.factor}</strong> (+{f.points})
                            </span>
                          ))}
                      </div>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => navigate(`/shipments/${item.shipmentId}`)}
                    >
                      View Risk Breakdown
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))
          )}
        </TabsContent>

        {/* Resolved Exceptions Tab */}
        <TabsContent value="resolved" className="space-y-4">
          {filteredResolved.length === 0 ? (
            <EmptyState
              icon={CheckCircle2}
              title="No resolved exceptions yet"
              description="Resolved exceptions and auto-cleared deliveries will appear here."
            />
          ) : (
            filteredResolved.map((alert) => (
              <Card key={alert.alertId} className="border-l-4 border-l-emerald-500">
                <CardContent className="p-5">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          to={`/shipments/${alert.shipmentId}`}
                          className="font-mono text-xs font-bold text-primary hover:underline"
                        >
                          {alert.shipmentId}
                        </Link>
                        <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 border border-emerald-200">
                          Resolved
                        </span>
                        <span className="text-xs font-medium text-slate-700">
                          {alert.exceptionType}
                        </span>
                      </div>
                      <p className="text-xs text-slate-700">
                        {alert.resolutionNote || alert.reason}
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        Resolved {alert.resolvedAt ? formatRelativeTime(alert.resolvedAt) : 'recently'}{' '}
                        &bull; {alert.location}
                      </p>
                    </div>
                    {alert.status !== 'Delivered' && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busyAlertId === alert.alertId}
                        onClick={() => void handleReopen(alert)}
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Reopen
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            ))
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
