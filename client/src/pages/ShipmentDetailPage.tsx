import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  CalendarClock,
  CheckCircle2,
  Download,
  Package,
  Radio,
  Truck,
} from 'lucide-react';
import {
  ApiError,
  confirmReplenishmentReceipt,
  fetchShipmentById,
  updateShipmentStatus,
} from '@/lib/api';
import {
  buildDeliveryReportFromShipment,
  buildSingleReportFromReceipt,
  downloadReportCsv,
  downloadReportPdf,
  extractReportDeliveryMeta,
} from '@/lib/reportExport';
import { formatDateTime, formatInr, formatKm, formatNumber } from '@/lib/utils';
import { useAppState } from '@/context/AppStateContext';
import { useToast } from '@/context/ToastContext';
import {
  DELAY_RISK_LEVELS,
  SHIPMENT_STATUSES,
  type DelayRiskLevel,
  type ReportRecord,
  type Shipment,
  type ShipmentStatus,
} from '@/types/shipment';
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
import { ErrorBanner } from '@/components/shared/StatePanels';
import {
  DelayRiskBadge,
  PriorityBadge,
  ShipmentStatusBadge,
} from '@/components/shared/StatusBadge';
import { ShipmentMap } from '@/components/tracking/ShipmentMap';
import { TrackingTimeline } from '@/components/tracking/TrackingTimeline';
import { RiskAssessmentCard } from '@/components/shipments/RiskAssessmentCard';

export function ShipmentDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { notifyDataChanged, lastMutationVersion } = useAppState();
  const { toast } = useToast();

  const [shipment, setShipment] = useState<Shipment | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ message: string; code?: string } | null>(null);

  const [nextStatus, setNextStatus] = useState<ShipmentStatus>('In Transit');
  const [nextRisk, setNextRisk] = useState<DelayRiskLevel>('Low');
  const [locationNote, setLocationNote] = useState('');
  const [notes, setNotes] = useState('');
  const [receiverName, setReceiverName] = useState('Warehouse Receiving Lead');
  const [receiverContact, setReceiverContact] = useState('+91-80-4090-1200');
  const [savingStatus, setSavingStatus] = useState(false);
  const [confirmedReport, setConfirmedReport] = useState<ReportRecord | null>(null);

  const loadShipment = useCallback(
    async (silent = false) => {
      if (!id) return;
      if (!silent) setLoading(true);
      setError(null);
      try {
        const data = await fetchShipmentById(id);
        setShipment(data);
        setNextStatus(data.status);
        setNextRisk(data.delayRisk);
        setLocationNote(data.status === 'Delivered' ? data.destination : data.origin);
        if (data.targetWarehouse) {
          setReceiverName(`${data.targetWarehouse} — Receiving Lead`);
        }
      } catch (err) {
        if (err instanceof ApiError) {
          setError({ message: err.message, code: err.code });
        } else {
          setError({ message: 'Failed to load shipment details.' });
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [id]
  );

  useEffect(() => {
    void loadShipment(shipment !== null && lastMutationVersion > 0);
  }, [loadShipment, lastMutationVersion]);

  const handleStatusUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shipment) return;

    setSavingStatus(true);
    try {
      const updated = await updateShipmentStatus(shipment.shipmentId, {
        status: nextStatus,
        delayRisk: nextRisk,
        location:
          locationNote.trim() ||
          (nextStatus === 'Delivered' ? shipment.destination : shipment.origin),
        notes: notes.trim() || `Status transitioned to ${nextStatus}.`,
        ...(nextStatus === 'Delivered'
          ? {
              receiverName: receiverName.trim() || 'Destination Receiving Desk',
              receiverContact: receiverContact.trim() || '+91-80-4090-1200',
              receiverNotes: notes.trim() || 'Delivered and signed at destination bay.',
            }
          : {}),
      });
      setShipment(updated);
      setNotes('');
      notifyDataChanged();
      if (updated.status === 'Delivered') {
        setConfirmedReport(
          buildDeliveryReportFromShipment(updated, {
            receiverName: receiverName.trim(),
            receiverContact: receiverContact.trim(),
            receiverNotes: notes.trim() || 'Delivered and signed at destination bay.',
            deliveryAddress: locationNote.trim() || updated.destination,
          })
        );
      }
      toast({
        variant: 'success',
        title: `Updated ${updated.shipmentId}`,
        description:
          updated.status === 'Delivered'
            ? 'Delivered! Report generated with delivery time, address & receiver data.'
            : `Status changed to ${updated.status}.`,
      });
    } catch (err) {
      toast({
        variant: 'error',
        title: 'Status update failed',
        description: err instanceof Error ? err.message : 'Unable to update shipment status.',
      });
    } finally {
      setSavingStatus(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-5">
        <Skeleton className="h-9 w-40" />
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <Card className="lg:col-span-7">
            <CardContent className="p-6">
              <Skeleton className="h-[360px] w-full" />
            </CardContent>
          </Card>
          <Card className="lg:col-span-5">
            <CardContent className="p-6 space-y-4">
              <Skeleton className="h-6 w-48" />
              <Skeleton className="h-24 w-full" />
              <Skeleton className="h-40 w-full" />
            </CardContent>
          </Card>
        </div>
      </div>
    );
  }

  if (error || !shipment) {
    return (
      <div className="space-y-4">
        <Button variant="outline" size="sm" onClick={() => navigate('/shipments')}>
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Shipments
        </Button>
        <ErrorBanner
          title="Shipment Not Found"
          message={error?.message || 'Unable to load shipment record.'}
          code={error?.code}
          onRetry={() => void loadShipment()}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header Bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="outline" size="sm" asChild>
            <Link to="/shipments">
              <ArrowLeft className="h-3.5 w-3.5" />
              All Shipments
            </Link>
          </Button>
          <h2 className="font-mono text-xl font-bold text-slate-900">{shipment.shipmentId}</h2>
          <ShipmentStatusBadge status={shipment.status} />
          <PriorityBadge priority={shipment.priority} />
          <DelayRiskBadge risk={shipment.delayRisk} />
        </div>

        <div className="flex items-center gap-2">
          {shipment.targetInventoryProductId &&
            shipment.status === 'Delivered' &&
            !shipment.inventoryReceived && (
              <Button
                size="sm"
                onClick={async () => {
                  try {
                    const res = await confirmReplenishmentReceipt(
                      shipment.shipmentId,
                      'Warehouse Receiving Lead'
                    );
                    setShipment(res.shipment);
                    notifyDataChanged();
                    setConfirmedReport(
                      buildSingleReportFromReceipt({
                        shipmentId: res.shipment.shipmentId,
                        productId: res.inventory.productId,
                        productName: res.inventory.productName,
                        sku: res.inventory.sku,
                        warehouse: res.inventory.warehouse,
                        supplierName: res.shipment.supplierName,
                        quantity: res.shipment.quantity,
                        quantityUnit: res.inventory.quantityUnit,
                        estimatedValueInr: res.shipment.estimatedValueInr,
                        originAddress: res.shipment.origin,
                        deliveryAddress: res.shipment.destination,
                        deliveredAt: res.shipment.actualDelivery ?? new Date().toISOString(),
                        receivedBy: receiverName.trim() || 'Warehouse Receiving Lead',
                        receiverContact: receiverContact.trim() || '+91-80-4090-1200',
                      })
                    );
                    toast({
                      variant: 'success',
                      title: 'Inventory receipt confirmed',
                      description: `Added +${res.shipment.quantity} units to ${res.inventory.warehouse}. Report ready to download.`,
                    });
                  } catch (err) {
                    toast({
                      variant: 'error',
                      title: 'Receipt confirmation failed',
                      description: err instanceof Error ? err.message : 'Unable to confirm receipt.',
                    });
                  }
                }}
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Confirm Inventory Receipt
              </Button>
            )}
          <Button
            size="sm"
            variant="outline"
            onClick={() => navigate(`/live-tracking?focus=${shipment.shipmentId}`)}
          >
            <Radio className="h-3.5 w-3.5 text-primary" />
            Open in Fleet Map
          </Button>
        </div>
      </div>

      {/* Main Detail Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Map + Metadata */}
        <div className="lg:col-span-7 space-y-6">
          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle>Route &amp; Coordinate Telemetry</CardTitle>
                  <CardDescription>
                    Origin, current SQLite3 coordinates, and destination route line
                  </CardDescription>
                </div>
                <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                  DEMO GPS DATA
                </span>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <ShipmentMap
                shipments={[shipment]}
                selectedShipmentId={shipment.shipmentId}
                heightClassName="h-[340px]"
              />

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs">
                <div className="rounded-lg border border-border bg-slate-50/70 p-3">
                  <p className="text-muted-foreground">Origin Coordinates</p>
                  <p className="mt-1 font-mono font-semibold text-slate-900">
                    {shipment.originCoordinates.lat.toFixed(4)},{' '}
                    {shipment.originCoordinates.lng.toFixed(4)}
                  </p>
                </div>
                <div className="rounded-lg border border-blue-200 bg-blue-50/50 p-3">
                  <p className="text-blue-700 font-medium">Current Coordinates (DB)</p>
                  <p className="mt-1 font-mono font-semibold text-slate-900">
                    {shipment.currentCoordinates.lat.toFixed(4)},{' '}
                    {shipment.currentCoordinates.lng.toFixed(4)}
                  </p>
                </div>
                <div className="rounded-lg border border-border bg-slate-50/70 p-3">
                  <p className="text-muted-foreground">Destination Coordinates</p>
                  <p className="mt-1 font-mono font-semibold text-slate-900">
                    {shipment.destinationCoordinates.lat.toFixed(4)},{' '}
                    {shipment.destinationCoordinates.lng.toFixed(4)}
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Delivered Proof & Receiver Report Card */}
          {shipment.status === 'Delivered' && (() => {
            const delRep = buildDeliveryReportFromShipment(shipment);
            const delMeta = extractReportDeliveryMeta(delRep);
            return (
              <Card className="border-emerald-200 bg-emerald-50/40">
                <CardHeader className="pb-3 flex flex-row items-center justify-between">
                  <div>
                    <CardTitle className="flex items-center gap-2 text-emerald-950">
                      <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                      Delivery Report (Time &bull; Address &bull; Receiver)
                    </CardTitle>
                    <CardDescription>
                      Automatically generated upon delivery &bull; stored in Reports
                    </CardDescription>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button size="sm" variant="outline" onClick={() => downloadReportCsv(delRep)}>
                      <Download className="h-3.5 w-3.5" />
                      Download CSV
                    </Button>
                    <Button size="sm" onClick={() => downloadReportPdf(delRep)}>
                      <Download className="h-3.5 w-3.5" />
                      Download PDF
                    </Button>
                  </div>
                </CardHeader>
                <CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs">
                  <div className="rounded-lg border border-emerald-200 bg-white p-3">
                    <span className="text-muted-foreground">Delivery Time (IST)</span>
                    <p className="mt-1 font-semibold text-slate-900">
                      {formatDateTime(delMeta.deliveredAt)}
                    </p>
                  </div>
                  <div className="rounded-lg border border-emerald-200 bg-white p-3">
                    <span className="text-muted-foreground">Delivery Address</span>
                    <p className="mt-1 font-semibold text-slate-900">{delMeta.deliveryAddress}</p>
                  </div>
                  <div className="rounded-lg border border-emerald-200 bg-white p-3">
                    <span className="text-muted-foreground">Receiver Data</span>
                    <p className="mt-1 font-semibold text-slate-900">{delMeta.receiverName}</p>
                    <p className="text-[11px] text-muted-foreground">{delMeta.receiverContact}</p>
                  </div>
                </CardContent>
              </Card>
            );
          })()}

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2">
                <Package className="h-4 w-4 text-primary" />
                Cargo &amp; Corridor Specification
              </CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2 text-xs">
              <div>
                <span className="text-muted-foreground">Product</span>
                <p className="mt-0.5 font-semibold text-slate-900">{shipment.productName}</p>
              </div>
              <div>
                <span className="text-muted-foreground">Category &amp; Quantity</span>
                <p className="mt-0.5 font-semibold text-slate-900">
                  {shipment.productCategory} &bull; {formatNumber(shipment.quantity)}{' '}
                  {shipment.quantityUnit || 'Reams'}
                </p>
              </div>
              <div>
                <span className="text-muted-foreground">Cargo Value &amp; Distance</span>
                <p className="mt-0.5 font-semibold text-slate-900">
                  {formatInr(shipment.estimatedValueInr)} &bull; {formatKm(shipment.distanceKm)}
                </p>
              </div>
              <div>
                <span className="text-muted-foreground">Origin</span>
                <p className="mt-0.5 font-medium text-slate-800">{shipment.origin}</p>
              </div>
              <div>
                <span className="text-muted-foreground">Destination</span>
                <p className="mt-0.5 font-medium text-slate-800">{shipment.destination}</p>
              </div>
              <div>
                <span className="text-muted-foreground">Supplier</span>
                <p className="mt-0.5 font-medium text-slate-800">
                  {shipment.supplierName}{' '}
                  {shipment.isDemoSupplier !== false && (
                    <span className="text-[10px] text-muted-foreground">
                      (Fictional Demo Supplier)
                    </span>
                  )}
                </p>
              </div>
              <div>
                <span className="text-muted-foreground">Schedule</span>
                <p className="mt-0.5 flex items-center gap-1.5 font-medium text-slate-800">
                  <CalendarClock className="h-3.5 w-3.5 text-slate-400" />
                  ETA {formatDateTime(shipment.estimatedDelivery)}
                </p>
              </div>
              {shipment.actualDelivery && (
                <div>
                  <span className="text-muted-foreground">Actual Delivery</span>
                  <p className="mt-0.5 flex items-center gap-1.5 font-semibold text-emerald-700">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {formatDateTime(shipment.actualDelivery)}
                  </p>
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Right: Risk Assessment + Status Transition + Tracking Timeline */}
        <div className="lg:col-span-5 space-y-6">
          {shipment.riskAssessment && (
            <RiskAssessmentCard assessment={shipment.riskAssessment} />
          )}

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2">
                <Truck className="h-4 w-4 text-primary" />
                Update Shipment Status
              </CardTitle>
              <CardDescription>
                Appends an immutable checkpoint to trackingHistory in SQLite3
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleStatusUpdate} className="space-y-3.5">
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-slate-700">New Status</label>
                    <select
                      value={nextStatus}
                      onChange={(e) => setNextStatus(e.target.value as ShipmentStatus)}
                      className="h-9 w-full rounded-md border border-input bg-white px-3 text-sm"
                    >
                      {SHIPMENT_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-slate-700">Delay Risk</label>
                    <select
                      value={nextRisk}
                      onChange={(e) => setNextRisk(e.target.value as DelayRiskLevel)}
                      className="h-9 w-full rounded-md border border-input bg-white px-3 text-sm"
                    >
                      {DELAY_RISK_LEVELS.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-slate-700">
                    {nextStatus === 'Delivered' ? 'Delivery Address / Bay' : 'Checkpoint Location'}
                  </label>
                  <Input
                    value={locationNote}
                    onChange={(e) => setLocationNote(e.target.value)}
                    placeholder={
                      nextStatus === 'Delivered'
                        ? shipment.destination
                        : 'e.g. Pune Expressway Relay'
                    }
                    required
                  />
                </div>

                {nextStatus === 'Delivered' && (
                  <div className="grid grid-cols-1 gap-3 rounded-lg border border-emerald-200 bg-emerald-50/50 p-3 sm:grid-cols-2">
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-slate-700">Receiver Name</label>
                      <Input
                        value={receiverName}
                        onChange={(e) => setReceiverName(e.target.value)}
                        placeholder="e.g. Rajesh Nair"
                        required
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-xs font-medium text-slate-700">Receiver Contact</label>
                      <Input
                        value={receiverContact}
                        onChange={(e) => setReceiverContact(e.target.value)}
                        placeholder="+91-98..."
                      />
                    </div>
                  </div>
                )}

                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-slate-700">Dispatch Notes</label>
                  <Input
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Optional note for tracking timeline..."
                  />
                </div>

                <Button type="submit" className="w-full" disabled={savingStatus}>
                  {savingStatus ? 'Updating...' : 'Commit Status Update'}
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle>Tracking Timeline</CardTitle>
              <CardDescription>
                Real-time lifecycle stages &amp; SQLite3 checkpoint history
              </CardDescription>
            </CardHeader>
            <CardContent>
              <TrackingTimeline shipment={shipment} />
            </CardContent>
          </Card>
        </div>
      </div>

      <Dialog
        open={Boolean(confirmedReport)}
        onOpenChange={(open) => !open && setConfirmedReport(null)}
      >
        <DialogContent className="max-w-lg">
          {confirmedReport && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                  Receipt Confirmed — Download Report
                </DialogTitle>
                <DialogDescription>
                  {confirmedReport.reportId} is stored in the Reports section and ready to
                  download.
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-3 text-xs">
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5">
                  <p className="font-semibold text-emerald-950">{confirmedReport.title}</p>
                  <p className="mt-1 text-emerald-900">{confirmedReport.summary}</p>
                </div>
                {(() => {
                  const meta = extractReportDeliveryMeta(confirmedReport);
                  return (
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                      <div className="rounded-lg border border-border bg-slate-50 p-2.5">
                        <span className="text-muted-foreground">Delivery Time</span>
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
                        <span className="text-muted-foreground">Receiver Data</span>
                        <p className="mt-0.5 font-semibold text-slate-900">{meta.receiverName}</p>
                        <p className="text-[11px] text-muted-foreground">{meta.receiverContact}</p>
                      </div>
                    </div>
                  );
                })()}
              </div>
              <div className="flex flex-wrap justify-end gap-2 pt-2">
                <Button variant="outline" asChild>
                  <Link to="/reports" onClick={() => setConfirmedReport(null)}>
                    Open Reports
                  </Link>
                </Button>
                <Button variant="outline" onClick={() => downloadReportCsv(confirmedReport)}>
                  <Download className="h-3.5 w-3.5" />
                  Download CSV
                </Button>
                <Button onClick={() => downloadReportPdf(confirmedReport)}>
                  <Download className="h-3.5 w-3.5" />
                  Download PDF
                </Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
