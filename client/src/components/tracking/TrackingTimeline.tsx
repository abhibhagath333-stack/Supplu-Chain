import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  MapPin,
  Navigation,
  Radio,
  Truck,
} from 'lucide-react';
import { formatDateTime } from '@/lib/utils';
import type { Shipment, ShipmentStatus, TrackingHistoryEntry } from '@/types/shipment';
import { ShipmentStatusBadge } from '@/components/shared/StatusBadge';

interface TrackingTimelineProps {
  shipment: Shipment;
}

interface MilestoneStage {
  key: string;
  title: string;
  completed: boolean;
  tone: 'neutral' | 'blue' | 'amber' | 'red' | 'green';
  timestamp?: string;
  location?: string;
  notes?: string;
}

function findEntry(
  history: TrackingHistoryEntry[],
  predicate: (entry: TrackingHistoryEntry) => boolean
): TrackingHistoryEntry | undefined {
  return history.find(predicate);
}

function buildMilestones(shipment: Shipment): MilestoneStage[] {
  const history = shipment.trackingHistory || [];
  const statusOrder: Record<ShipmentStatus, number> = {
    Processing: 1,
    Dispatched: 2,
    'In Transit': 3,
    Delayed: 3,
    Missing: 3,
    Delivered: 4,
  };
  const currentRank = statusOrder[shipment.status];

  const registeredEntry =
    findEntry(history, (h) => h.status === 'Processing') || history[0];
  const dispatchedEntry = findEntry(history, (h) => h.status === 'Dispatched');
  const inTransitEntry = findEntry(history, (h) => h.status === 'In Transit');
  const locationUpdatedEntries = history.filter(
    (h) =>
      (h.notes && h.notes.toLowerCase().includes('location updated')) ||
      h.location.toLowerCase().includes('milepost') ||
      h.location.toLowerCase().includes('corridor')
  );
  const latestLocationEntry =
    locationUpdatedEntries[locationUpdatedEntries.length - 1];
  const delayedEntries = history.filter((h) => h.status === 'Delayed');
  const latestDelayedEntry = delayedEntries[delayedEntries.length - 1];
  const missingEntry = findEntry(history, (h) => h.status === 'Missing');
  const deliveredEntry = findEntry(history, (h) => h.status === 'Delivered');

  const stages: MilestoneStage[] = [
    {
      key: 'registered',
      title: 'Shipment registered',
      completed: Boolean(registeredEntry) || currentRank >= 1,
      tone: 'neutral',
      timestamp: registeredEntry?.timestamp || shipment.createdAt,
      location: registeredEntry?.location || shipment.origin,
      notes: registeredEntry?.notes || `Manifest ${shipment.shipmentId} registered.`,
    },
    {
      key: 'dispatched',
      title: 'Shipment dispatched',
      completed: Boolean(dispatchedEntry) || currentRank >= 2,
      tone: 'blue',
      timestamp: dispatchedEntry?.timestamp || (currentRank >= 2 ? shipment.dispatchDate : undefined),
      location: dispatchedEntry?.location || shipment.origin,
      notes: dispatchedEntry?.notes,
    },
    {
      key: 'in-transit',
      title: 'Shipment in transit',
      completed: Boolean(inTransitEntry) || currentRank >= 3,
      tone: 'blue',
      timestamp: inTransitEntry?.timestamp,
      location: inTransitEntry?.location,
      notes: inTransitEntry?.notes,
    },
    {
      key: 'location-updated',
      title: 'Location updated',
      completed: Boolean(latestLocationEntry),
      tone: 'blue',
      timestamp: latestLocationEntry?.timestamp,
      location: latestLocationEntry?.location,
      notes: latestLocationEntry?.notes,
    },
  ];

  if (latestDelayedEntry || shipment.status === 'Delayed') {
    stages.push({
      key: 'delayed',
      title: 'Shipment delayed',
      completed: true,
      tone: 'amber',
      timestamp: latestDelayedEntry?.timestamp,
      location: latestDelayedEntry?.location,
      notes: latestDelayedEntry?.notes,
    });
  }

  if (missingEntry || shipment.status === 'Missing') {
    stages.push({
      key: 'missing',
      title: 'Shipment missing / signal lost',
      completed: true,
      tone: 'red',
      timestamp: missingEntry?.timestamp,
      location: missingEntry?.location,
      notes: missingEntry?.notes,
    });
  }

  if (deliveredEntry || shipment.status === 'Delivered') {
    stages.push({
      key: 'delivered',
      title: 'Shipment delivered',
      completed: true,
      tone: 'green',
      timestamp: deliveredEntry?.timestamp || shipment.actualDelivery || undefined,
      location: deliveredEntry?.location || shipment.destination,
      notes: deliveredEntry?.notes || 'Proof of delivery confirmed.',
    });
  }

  return stages;
}

export function TrackingTimeline({ shipment }: TrackingTimelineProps) {
  const milestones = buildMilestones(shipment);

  const iconForStage = (key: string, completed: boolean, tone: MilestoneStage['tone']) => {
    const color = !completed
      ? 'text-slate-400'
      : tone === 'green'
        ? 'text-emerald-600'
        : tone === 'amber'
          ? 'text-amber-600'
          : tone === 'red'
            ? 'text-red-600'
            : 'text-primary';

    switch (key) {
      case 'registered':
        return <ClipboardCheck className={`h-4 w-4 ${color}`} />;
      case 'dispatched':
        return <Truck className={`h-4 w-4 ${color}`} />;
      case 'in-transit':
        return <Navigation className={`h-4 w-4 ${color}`} />;
      case 'location-updated':
        return <Radio className={`h-4 w-4 ${color}`} />;
      case 'delayed':
      case 'missing':
        return <AlertTriangle className={`h-4 w-4 ${color}`} />;
      case 'delivered':
        return <CheckCircle2 className={`h-4 w-4 ${color}`} />;
      default:
        return <MapPin className={`h-4 w-4 ${color}`} />;
    }
  };

  return (
    <div className="space-y-5">
      {/* Structured Lifecycle Milestones */}
      <div className="space-y-3">
        {milestones.map((stage, idx) => (
          <div key={stage.key} className="relative flex items-start gap-3">
            {idx < milestones.length - 1 && (
              <span
                className={`absolute left-[15px] top-8 h-[calc(100%-8px)] w-0.5 ${
                  stage.completed ? 'bg-blue-200' : 'bg-slate-200'
                }`}
              />
            )}
            <div
              className={`relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border ${
                !stage.completed
                  ? 'border-slate-200 bg-slate-50'
                  : stage.tone === 'green'
                    ? 'border-emerald-200 bg-emerald-50'
                    : stage.tone === 'amber'
                      ? 'border-amber-200 bg-amber-50'
                      : stage.tone === 'red'
                        ? 'border-red-200 bg-red-50'
                        : 'border-blue-200 bg-blue-50'
              }`}
            >
              {iconForStage(stage.key, stage.completed, stage.tone)}
            </div>

            <div className="min-w-0 flex-1 pt-0.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p
                  className={`text-xs font-semibold ${
                    stage.completed ? 'text-slate-900' : 'text-slate-400'
                  }`}
                >
                  {stage.title}
                </p>
                {stage.timestamp && (
                  <span className="text-[11px] text-muted-foreground">
                    {formatDateTime(stage.timestamp)}
                  </span>
                )}
              </div>
              {stage.completed && stage.location && (
                <p className="mt-0.5 text-[11px] font-medium text-slate-600">{stage.location}</p>
              )}
              {stage.completed && stage.notes && (
                <p className="mt-0.5 text-[11px] text-muted-foreground">{stage.notes}</p>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Detailed Raw Audit Trail */}
      {shipment.trackingHistory.length > 0 && (
        <div className="border-t border-border/80 pt-3">
          <p className="mb-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Audit Log ({shipment.trackingHistory.length} events)
          </p>
          <div className="max-h-52 space-y-2.5 overflow-y-auto pr-1">
            {[...shipment.trackingHistory].reverse().map((entry, idx) => (
              <div
                key={`${entry.timestamp}-${idx}`}
                className="rounded-lg border border-border/70 bg-slate-50/70 p-2.5 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <ShipmentStatusBadge status={entry.status} />
                  <span className="text-[11px] text-muted-foreground">
                    {formatDateTime(entry.timestamp)}
                  </span>
                </div>
                <p className="mt-1 font-medium text-slate-800">{entry.location}</p>
                {entry.notes && (
                  <p className="mt-0.5 text-[11px] text-slate-600">{entry.notes}</p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
