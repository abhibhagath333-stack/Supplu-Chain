import { useEffect, useState } from 'react';
import {
  CATEGORY_PRESETS,
  HUB_PRESETS,
  SUPPLIER_PRESETS,
  toGeoLocationDetail,
} from '@/lib/hubs';
import { fetchInventoryList } from '@/lib/api';
import type { InventoryItemRecord } from '@/types/inventory';
import {
  DELAY_RISK_LEVELS,
  QUANTITY_UNITS,
  SHIPMENT_PRIORITIES,
  SHIPMENT_STATUSES,
  type CreateShipmentPayload,
  type DelayRiskLevel,
  type QuantityUnit,
  type Shipment,
  type ShipmentPriority,
  type ShipmentStatus,
} from '@/types/shipment';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

interface ShipmentFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingShipment?: Shipment | null;
  onSubmit: (payload: CreateShipmentPayload) => Promise<void>;
}

function toDatetimeLocalValue(iso?: string): string {
  const date = iso ? new Date(iso) : new Date();
  const offset = date.getTimezoneOffset();
  const local = new Date(date.getTime() - offset * 60000);
  return local.toISOString().slice(0, 16);
}

export function ShipmentFormDialog({
  open,
  onOpenChange,
  editingShipment,
  onSubmit,
}: ShipmentFormDialogProps) {
  const isEditing = Boolean(editingShipment);

  const [shipmentId, setShipmentId] = useState('');
  const [productName, setProductName] = useState('');
  const [productCategory, setProductCategory] = useState(CATEGORY_PRESETS[0]);
  const [quantity, setQuantity] = useState('1200');
  const [quantityUnit, setQuantityUnit] = useState<QuantityUnit>('Reams');
  const [estimatedValueInr, setEstimatedValueInr] = useState('288000');
  const [supplierName, setSupplierName] = useState(SUPPLIER_PRESETS[0]);
  const [origin, setOrigin] = useState(HUB_PRESETS[0].name);
  const [destination, setDestination] = useState(HUB_PRESETS[1].name);
  const [originLat, setOriginLat] = useState(String(HUB_PRESETS[0].coordinates.lat));
  const [originLng, setOriginLng] = useState(String(HUB_PRESETS[0].coordinates.lng));
  const [destLat, setDestLat] = useState(String(HUB_PRESETS[1].coordinates.lat));
  const [destLng, setDestLng] = useState(String(HUB_PRESETS[1].coordinates.lng));
  const [dispatchDate, setDispatchDate] = useState('');
  const [estimatedDelivery, setEstimatedDelivery] = useState('');
  const [status, setStatus] = useState<ShipmentStatus>('Processing');
  const [priority, setPriority] = useState<ShipmentPriority>('Medium');
  const [delayRisk, setDelayRisk] = useState<DelayRiskLevel>('Low');
  const [shipmentType, setShipmentType] = useState<'customer_delivery' | 'replenishment'>(
    'customer_delivery'
  );
  const [targetInventoryProductId, setTargetInventoryProductId] = useState('');
  const [inventoryOptions, setInventoryOptions] = useState<InventoryItemRecord[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setFormError(null);
    void fetchInventoryList({ limit: 50 })
      .then((res) => setInventoryOptions(res.items))
      .catch(() => setInventoryOptions([]));

    if (editingShipment) {
      setShipmentType(editingShipment.shipmentType || 'customer_delivery');
      setTargetInventoryProductId(editingShipment.targetInventoryProductId || '');
      setShipmentId(editingShipment.shipmentId);
      setProductName(editingShipment.productName);
      setProductCategory(editingShipment.productCategory);
      setQuantity(String(editingShipment.quantity));
      setQuantityUnit(editingShipment.quantityUnit || 'Reams');
      setEstimatedValueInr(String(editingShipment.estimatedValueInr ?? 250000));
      setSupplierName(editingShipment.supplierName);
      setOrigin(editingShipment.origin);
      setDestination(editingShipment.destination);
      setOriginLat(String(editingShipment.originCoordinates.lat));
      setOriginLng(String(editingShipment.originCoordinates.lng));
      setDestLat(String(editingShipment.destinationCoordinates.lat));
      setDestLng(String(editingShipment.destinationCoordinates.lng));
      setDispatchDate(toDatetimeLocalValue(editingShipment.dispatchDate));
      setEstimatedDelivery(toDatetimeLocalValue(editingShipment.estimatedDelivery));
      setStatus(editingShipment.status);
      setPriority(editingShipment.priority);
      setDelayRisk(editingShipment.delayRisk);
    } else {
      setShipmentType('customer_delivery');
      setTargetInventoryProductId('');
      setShipmentId('');
      setProductName('A4 Copier Paper — 75 GSM (500 Sheets/Ream)');
      setProductCategory(CATEGORY_PRESETS[0]);
      setQuantity('1200');
      setQuantityUnit('Reams');
      setEstimatedValueInr('288000');
      setSupplierName(SUPPLIER_PRESETS[0]);
      setOrigin(HUB_PRESETS[0].name);
      setDestination(HUB_PRESETS[1].name);
      setOriginLat(String(HUB_PRESETS[0].coordinates.lat));
      setOriginLng(String(HUB_PRESETS[0].coordinates.lng));
      setDestLat(String(HUB_PRESETS[1].coordinates.lat));
      setDestLng(String(HUB_PRESETS[1].coordinates.lng));
      setDispatchDate(toDatetimeLocalValue());
      setEstimatedDelivery(
        toDatetimeLocalValue(new Date(Date.now() + 8 * 3600 * 1000).toISOString())
      );
      setStatus('Dispatched');
      setPriority('Medium');
      setDelayRisk('Low');
    }
  }, [open, editingShipment]);

  const handleOriginPreset = (hubName: string) => {
    setOrigin(hubName);
    const match = HUB_PRESETS.find((h) => h.name === hubName);
    if (match) {
      setOriginLat(String(match.coordinates.lat));
      setOriginLng(String(match.coordinates.lng));
    }
  };

  const handleDestinationPreset = (hubName: string) => {
    setDestination(hubName);
    const match = HUB_PRESETS.find((h) => h.name === hubName);
    if (match) {
      setDestLat(String(match.coordinates.lat));
      setDestLng(String(match.coordinates.lng));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const qtyNum = Number(quantity);
    if (!Number.isInteger(qtyNum) || qtyNum < 1) {
      setFormError('Quantity must be a positive whole number.');
      return;
    }

    const valueInr = Number(estimatedValueInr);
    if (Number.isNaN(valueInr) || valueInr < 0) {
      setFormError('Estimated value (INR) must be a valid non-negative number.');
      return;
    }

    const oLat = Number(originLat);
    const oLng = Number(originLng);
    const dLat = Number(destLat);
    const dLng = Number(destLng);

    if ([oLat, oLng, dLat, dLng].some((v) => Number.isNaN(v))) {
      setFormError('Origin and destination coordinates must be valid numbers.');
      return;
    }

    const originHub = HUB_PRESETS.find((h) => h.name === origin);
    const destHub = HUB_PRESETS.find((h) => h.name === destination);

    const payload: CreateShipmentPayload = {
      ...(shipmentId.trim() && !isEditing ? { shipmentId: shipmentId.trim().toUpperCase() } : {}),
      productName: productName.trim(),
      productCategory: productCategory.trim(),
      quantity: qtyNum,
      quantityUnit,
      estimatedValueInr: valueInr,
      supplierName: supplierName.trim(),
      isDemoSupplier: SUPPLIER_PRESETS.includes(supplierName.trim()),
      origin: origin.trim(),
      destination: destination.trim(),
      originCoordinates: { lat: oLat, lng: oLng },
      destinationCoordinates: { lat: dLat, lng: dLng },
      ...(originHub ? { originLocation: toGeoLocationDetail(originHub) } : {}),
      ...(destHub ? { destinationLocation: toGeoLocationDetail(destHub) } : {}),
      ...(!isEditing
        ? {
            currentCoordinates: { lat: oLat, lng: oLng },
            ...(originHub ? { currentLocation: toGeoLocationDetail(originHub) } : {}),
          }
        : {}),
      dispatchDate: new Date(dispatchDate).toISOString(),
      estimatedDelivery: new Date(estimatedDelivery).toISOString(),
      status,
      priority,
      delayRisk,
      shipmentType,
      targetInventoryProductId:
        shipmentType === 'replenishment' && targetInventoryProductId
          ? targetInventoryProductId
          : null,
      targetWarehouse:
        shipmentType === 'replenishment' && targetInventoryProductId
          ? inventoryOptions.find((i) => i.productId === targetInventoryProductId)?.warehouse || null
          : null,
    };

    setSubmitting(true);
    try {
      await onSubmit(payload);
      onOpenChange(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save shipment.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {isEditing ? `Edit Shipment ${editingShipment?.shipmentId}` : 'Register Indian Shipment'}
          </DialogTitle>
          <DialogDescription>
            {isEditing
              ? 'Update shipment metadata, schedule (IST), or risk flags in MongoDB.'
              : 'Register a paper shipment across the INDIA LOGISTICS NETWORK.'}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4 pt-2">
          {formError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-700">
                Shipment ID {isEditing ? '(Locked)' : '(Optional)'}
              </label>
              <Input
                value={shipmentId}
                onChange={(e) => setShipmentId(e.target.value)}
                placeholder="Auto e.g. DM-IN-1031"
                disabled={isEditing}
                className="font-mono text-xs"
              />
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <label className="text-xs font-medium text-slate-700">Product Name</label>
              <Input
                value={productName}
                onChange={(e) => setProductName(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-700">Category</label>
              <select
                value={productCategory}
                onChange={(e) => setProductCategory(e.target.value)}
                className="h-9 w-full rounded-md border border-input bg-white px-2.5 text-sm"
              >
                {CATEGORY_PRESETS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-700">Quantity</label>
              <Input
                type="number"
                min={1}
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                required
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-700">Unit</label>
              <select
                value={quantityUnit}
                onChange={(e) => setQuantityUnit(e.target.value as QuantityUnit)}
                className="h-9 w-full rounded-md border border-input bg-white px-2.5 text-sm"
              >
                {QUANTITY_UNITS.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-700">Cargo Value (₹ INR)</label>
              <Input
                type="number"
                min={0}
                value={estimatedValueInr}
                onChange={(e) => setEstimatedValueInr(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-slate-700">
              Supplier <span className="text-muted-foreground">(Fictional Demo Supplier)</span>
            </label>
            <select
              value={supplierName}
              onChange={(e) => setSupplierName(e.target.value)}
              className="h-9 w-full rounded-md border border-input bg-white px-3 text-sm"
            >
              {SUPPLIER_PRESETS.map((s) => (
                <option key={s} value={s}>
                  {s} (Demo Supplier)
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-2 rounded-lg border border-border bg-slate-50/60 p-3">
              <label className="text-xs font-semibold text-slate-800">Origin City (India)</label>
              <select
                value={HUB_PRESETS.some((h) => h.name === origin) ? origin : '__custom'}
                onChange={(e) => {
                  if (e.target.value !== '__custom') handleOriginPreset(e.target.value);
                }}
                className="h-9 w-full rounded-md border border-input bg-white px-2.5 text-xs"
              >
                {HUB_PRESETS.map((h) => (
                  <option key={h.name} value={h.name}>
                    {h.name}
                  </option>
                ))}
                {!HUB_PRESETS.some((h) => h.name === origin) && (
                  <option value="__custom">{origin}</option>
                )}
              </select>
              <div className="grid grid-cols-2 gap-2">
                <Input
                  type="number"
                  step="any"
                  value={originLat}
                  onChange={(e) => setOriginLat(e.target.value)}
                  placeholder="Lat"
                  className="h-8 font-mono text-xs bg-white"
                  required
                />
                <Input
                  type="number"
                  step="any"
                  value={originLng}
                  onChange={(e) => setOriginLng(e.target.value)}
                  placeholder="Lng"
                  className="h-8 font-mono text-xs bg-white"
                  required
                />
              </div>
            </div>

            <div className="space-y-2 rounded-lg border border-border bg-slate-50/60 p-3">
              <label className="text-xs font-semibold text-slate-800">
                Destination City (India)
              </label>
              <select
                value={HUB_PRESETS.some((h) => h.name === destination) ? destination : '__custom'}
                onChange={(e) => {
                  if (e.target.value !== '__custom') handleDestinationPreset(e.target.value);
                }}
                className="h-9 w-full rounded-md border border-input bg-white px-2.5 text-xs"
              >
                {HUB_PRESETS.map((h) => (
                  <option key={h.name} value={h.name}>
                    {h.name}
                  </option>
                ))}
                {!HUB_PRESETS.some((h) => h.name === destination) && (
                  <option value="__custom">{destination}</option>
                )}
              </select>
              <div className="grid grid-cols-2 gap-2">
                <Input
                  type="number"
                  step="any"
                  value={destLat}
                  onChange={(e) => setDestLat(e.target.value)}
                  placeholder="Lat"
                  className="h-8 font-mono text-xs bg-white"
                  required
                />
                <Input
                  type="number"
                  step="any"
                  value={destLng}
                  onChange={(e) => setDestLng(e.target.value)}
                  placeholder="Lng"
                  className="h-8 font-mono text-xs bg-white"
                  required
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-700">Dispatch Date (IST)</label>
              <Input
                type="datetime-local"
                value={dispatchDate}
                onChange={(e) => setDispatchDate(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-700">
                Estimated Delivery (IST)
              </label>
              <Input
                type="datetime-local"
                value={estimatedDelivery}
                onChange={(e) => setEstimatedDelivery(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-700">Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as ShipmentStatus)}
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
              <label className="text-xs font-medium text-slate-700">Priority</label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as ShipmentPriority)}
                className="h-9 w-full rounded-md border border-input bg-white px-3 text-sm"
              >
                {SHIPMENT_PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-700">Delay Risk</label>
              <select
                value={delayRisk}
                onChange={(e) => setDelayRisk(e.target.value as DelayRiskLevel)}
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

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 rounded-lg border border-border bg-slate-50/50 p-3">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-700">Shipment Type</label>
              <select
                value={shipmentType}
                onChange={(e) =>
                  setShipmentType(e.target.value as 'customer_delivery' | 'replenishment')
                }
                className="h-9 w-full rounded-md border border-input bg-white px-2.5 text-xs"
              >
                <option value="customer_delivery">Customer Paper Delivery</option>
                <option value="replenishment">Warehouse Inventory Replenishment</option>
              </select>
            </div>
            {shipmentType === 'replenishment' && (
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-700">
                  Target Inventory SKU
                </label>
                <select
                  value={targetInventoryProductId}
                  onChange={(e) => setTargetInventoryProductId(e.target.value)}
                  className="h-9 w-full rounded-md border border-input bg-white px-2.5 text-xs"
                >
                  <option value="">Select inventory SKU...</option>
                  {inventoryOptions.map((inv) => (
                    <option key={inv.productId} value={inv.productId}>
                      {inv.sku} — {inv.warehouse}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting
                ? 'Saving...'
                : isEditing
                  ? 'Save Changes'
                  : 'Register Shipment'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
