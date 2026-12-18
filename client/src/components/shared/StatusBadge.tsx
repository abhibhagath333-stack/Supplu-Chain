import { Badge } from '@/components/ui/badge';
import type {
  DelayRiskLevel,
  RiskClassification,
  ShipmentPriority,
  ShipmentStatus,
} from '@/types/shipment';
import type { InventoryRiskCategory } from '@/types/inventory';

export function ShipmentStatusBadge({ status }: { status: ShipmentStatus }) {
  switch (status) {
    case 'Processing':
      return (
        <Badge variant="secondary">
          <span className="h-1.5 w-1.5 rounded-full bg-slate-500" />
          Processing
        </Badge>
      );
    case 'Dispatched':
      return (
        <Badge variant="outline" className="border-indigo-200 bg-indigo-50 text-indigo-700">
          <span className="h-1.5 w-1.5 rounded-full bg-indigo-600" />
          Dispatched
        </Badge>
      );
    case 'In Transit':
      return (
        <Badge variant="info">
          <span className="h-1.5 w-1.5 rounded-full bg-blue-600" />
          In Transit
        </Badge>
      );
    case 'Delayed':
      return (
        <Badge variant="warning">
          <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
          Delayed
        </Badge>
      );
    case 'Delivered':
      return (
        <Badge variant="success">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
          Delivered
        </Badge>
      );
    case 'Missing':
      return (
        <Badge variant="danger">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-red-600" />
          Missing
        </Badge>
      );
  }
}

export function DelayRiskBadge({ risk }: { risk: DelayRiskLevel }) {
  switch (risk) {
    case 'Low':
      return <Badge variant="success">Low Risk</Badge>;
    case 'Medium':
      return <Badge variant="warning">Medium Risk</Badge>;
    case 'High':
      return <Badge variant="danger">High Risk</Badge>;
  }
}

export function PriorityBadge({ priority }: { priority: ShipmentPriority }) {
  switch (priority) {
    case 'Low':
      return <Badge variant="secondary">Low</Badge>;
    case 'Medium':
      return <Badge variant="outline">Medium</Badge>;
    case 'High':
      return <Badge variant="warning">High</Badge>;
    case 'Critical':
      return <Badge variant="danger">Critical</Badge>;
  }
}

export function AlertSeverityBadge({ severity }: { severity: 'Critical' | 'Warning' }) {
  return severity === 'Critical' ? (
    <Badge variant="danger">Critical</Badge>
  ) : (
    <Badge variant="warning">Warning</Badge>
  );
}

export function RiskScoreBadge({
  score,
  classification,
}: {
  score: number;
  classification: RiskClassification;
}) {
  const variant =
    classification === 'Critical Risk'
      ? 'danger'
      : classification === 'High Risk'
        ? 'warning'
        : classification === 'Medium Risk'
          ? 'info'
          : 'success';

  return (
    <Badge variant={variant} className="font-mono">
      {score}/100 &bull; {classification}
    </Badge>
  );
}

export function InventoryRiskBadge({ status }: { status: InventoryRiskCategory }) {
  switch (status) {
    case 'Healthy':
      return (
        <Badge variant="success">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
          Healthy
        </Badge>
      );
    case 'Low Stock':
      return (
        <Badge variant="info">
          <span className="h-1.5 w-1.5 rounded-full bg-blue-600" />
          Low Stock
        </Badge>
      );
    case 'At Risk':
      return (
        <Badge variant="warning">
          <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
          At Risk
        </Badge>
      );
    case 'Critical':
      return (
        <Badge variant="danger">
          <span className="h-1.5 w-1.5 rounded-full bg-red-600" />
          Critical
        </Badge>
      );
    case 'Stockout Predicted':
      return (
        <Badge variant="danger">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-red-600" />
          Stockout Predicted
        </Badge>
      );
  }
}
