import type {
  AssistantQueryResponse,
  CreateShipmentPayload,
  ExceptionsSummary,
  HealthStatus,
  HighRiskShipmentItem,
  OverviewAnalytics,
  PaginationMeta,
  ReportRecord,
  ReportsSummary,
  Shipment,
  ShipmentRouteRecommendation,
  ShipmentStatus,
  SimulationState,
  SmartOptimizerOverview,
  SupplierScorecardResponse,
  SupplyAlert,
  UpdateShipmentPayload,
  UpdateShipmentStatusPayload,
} from '@/types/shipment';
import type {
  AdjustStockPayload,
  InventoryItemRecord,
  InventoryOverviewData,
  InventoryRiskCategory,
} from '@/types/inventory';

export const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000';

export class ApiError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(init?.headers || {}),
      },
    });
  } catch {
    throw new ApiError(
      0,
      'NETWORK_UNREACHABLE',
      `Unable to reach CHAIN SIGHT backend at ${API_BASE_URL}. Ensure the Express server is running.`
    );
  }

  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    throw new ApiError(
      response.status,
      'INVALID_RESPONSE',
      `Unexpected non-JSON response (HTTP ${response.status}).`
    );
  }

  if (!response.ok) {
    const errObj =
      typeof body === 'object' && body !== null && 'error' in body
        ? (body as { error?: { code?: string; message?: string; details?: unknown } }).error
        : undefined;

    throw new ApiError(
      response.status,
      errObj?.code || `HTTP_${response.status}`,
      errObj?.message || `Request failed with HTTP ${response.status}.`,
      errObj?.details
    );
  }

  return body as T;
}

export async function fetchHealth(): Promise<HealthStatus> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}/api/health`);
  } catch {
    throw new ApiError(
      0,
      'NETWORK_UNREACHABLE',
      `Backend server at ${API_BASE_URL} is offline or unreachable.`
    );
  }

  return (await response.json()) as HealthStatus;
}

export async function fetchOverviewAnalytics(): Promise<OverviewAnalytics> {
  const res = await requestJson<{ success: boolean; data: OverviewAnalytics }>(
    '/api/analytics/overview'
  );
  return res.data;
}

export async function fetchSupplierScorecard(): Promise<SupplierScorecardResponse> {
  const res = await requestJson<{ success: boolean; data: SupplierScorecardResponse }>(
    '/api/analytics/suppliers'
  );
  return res.data;
}

export interface ListShipmentsParams {
  search?: string;
  status?: 'All' | ShipmentStatus;
  page?: number;
  limit?: number;
  sortBy?: 'createdAt' | 'dispatchDate' | 'estimatedDelivery' | 'quantity' | 'shipmentId';
  sortOrder?: 'asc' | 'desc';
}

export async function fetchShipments(
  params: ListShipmentsParams = {}
): Promise<{ shipments: Shipment[]; meta: PaginationMeta }> {
  const qs = new URLSearchParams();
  if (params.search?.trim()) qs.set('search', params.search.trim());
  if (params.status && params.status !== 'All') qs.set('status', params.status);
  if (params.page) qs.set('page', String(params.page));
  if (params.limit) qs.set('limit', String(params.limit));
  if (params.sortBy) qs.set('sortBy', params.sortBy);
  if (params.sortOrder) qs.set('sortOrder', params.sortOrder);

  const query = qs.toString();
  const res = await requestJson<{
    success: boolean;
    data: Shipment[];
    meta: PaginationMeta;
  }>(`/api/shipments${query ? `?${query}` : ''}`);

  return { shipments: res.data, meta: res.meta };
}

export async function fetchShipmentById(id: string): Promise<Shipment> {
  const res = await requestJson<{ success: boolean; data: Shipment }>(
    `/api/shipments/${encodeURIComponent(id)}`
  );
  return res.data;
}

export async function createShipment(payload: CreateShipmentPayload): Promise<Shipment> {
  const res = await requestJson<{ success: boolean; data: Shipment }>('/api/shipments', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return res.data;
}

export async function updateShipment(
  id: string,
  payload: UpdateShipmentPayload
): Promise<Shipment> {
  const res = await requestJson<{ success: boolean; data: Shipment }>(
    `/api/shipments/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }
  );
  return res.data;
}

export async function updateShipmentStatus(
  id: string,
  payload: UpdateShipmentStatusPayload
): Promise<Shipment> {
  const res = await requestJson<{ success: boolean; data: Shipment }>(
    `/api/shipments/${encodeURIComponent(id)}/status`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }
  );
  return res.data;
}

export async function deleteShipment(id: string): Promise<{ id: string; shipmentId: string }> {
  const res = await requestJson<{
    success: boolean;
    data: { id: string; shipmentId: string };
  }>(`/api/shipments/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  return res.data;
}

export async function fetchAlerts(params?: {
  severity?: 'All' | 'Critical' | 'Warning';
  status?: 'All' | ShipmentStatus;
}): Promise<{
  alerts: SupplyAlert[];
  resolvedAlerts: SupplyAlert[];
  highRiskShipments: HighRiskShipmentItem[];
  summary: ExceptionsSummary;
  meta: { total: number; criticalCount: number; warningCount: number };
}> {
  const qs = new URLSearchParams();
  if (params?.severity && params.severity !== 'All') qs.set('severity', params.severity);
  if (params?.status && params.status !== 'All') qs.set('status', params.status);
  const query = qs.toString();

  const res = await requestJson<{
    success: boolean;
    data: SupplyAlert[];
    resolvedAlerts?: SupplyAlert[];
    highRiskShipments?: HighRiskShipmentItem[];
    summary?: ExceptionsSummary;
    meta: { total: number; criticalCount: number; warningCount: number };
  }>(`/api/alerts${query ? `?${query}` : ''}`);

  return {
    alerts: res.data,
    resolvedAlerts: res.resolvedAlerts ?? [],
    highRiskShipments: res.highRiskShipments ?? [],
    summary: res.summary ?? {
      criticalExceptions: res.meta.criticalCount,
      warningExceptions: res.meta.warningCount,
      highRiskShipments: 0,
      delayedShipments: 0,
      missingShipments: 0,
      resolvedExceptions: 0,
    },
    meta: res.meta,
  };
}

export async function resolveExceptionAlert(
  alertId: string,
  resolutionNote?: string
): Promise<void> {
  await requestJson(`/api/alerts/${encodeURIComponent(alertId)}/resolve`, {
    method: 'PATCH',
    body: JSON.stringify(resolutionNote ? { resolutionNote } : {}),
  });
}

export async function reopenExceptionAlert(alertId: string): Promise<void> {
  await requestJson(`/api/alerts/${encodeURIComponent(alertId)}/reopen`, {
    method: 'PATCH',
  });
}

export async function fetchAssistantSuggestions(): Promise<{
  suggestions: string[];
  methodology: string;
}> {
  const res = await requestJson<{
    success: boolean;
    data: { suggestions: string[]; methodology: string };
  }>('/api/assistant/suggestions');
  return res.data;
}

export async function queryAssistant(query: string): Promise<AssistantQueryResponse> {
  const res = await requestJson<{
    success: boolean;
    data: AssistantQueryResponse;
  }>('/api/assistant/query', {
    method: 'POST',
    body: JSON.stringify({ query }),
  });
  return res.data;
}

export async function fetchSimulationStatus(): Promise<SimulationState> {
  const res = await requestJson<{ success: boolean; data: SimulationState }>(
    '/api/simulation/status'
  );
  return res.data;
}

export async function startSimulation(shipmentId?: string): Promise<SimulationState> {
  const res = await requestJson<{ success: boolean; data: SimulationState }>(
    '/api/simulation/start',
    {
      method: 'POST',
      body: JSON.stringify(shipmentId ? { shipmentId } : {}),
    }
  );
  return res.data;
}

export async function stopSimulation(): Promise<SimulationState> {
  const res = await requestJson<{ success: boolean; data: SimulationState }>(
    '/api/simulation/stop',
    {
      method: 'POST',
    }
  );
  return res.data;
}

// ==========================================
// Checkpoint 2: Inventory Predictor APIs
// ==========================================

export async function fetchInventoryOverview(
  reviewPeriodDays?: number
): Promise<InventoryOverviewData> {
  const query = reviewPeriodDays ? `?reviewPeriodDays=${reviewPeriodDays}` : '';
  const res = await requestJson<{ success: boolean; data: InventoryOverviewData }>(
    `/api/inventory/overview${query}`
  );
  return res.data;
}

export interface ListInventoryParams {
  search?: string;
  riskStatus?: 'All' | InventoryRiskCategory;
  warehouse?: string;
  reviewPeriodDays?: number;
  sortBy?:
    | 'productId'
    | 'productName'
    | 'availableStock'
    | 'daysRemaining'
    | 'averageDailyDemand'
    | 'reorderPoint'
    | 'riskStatus';
  sortOrder?: 'asc' | 'desc';
  page?: number;
  limit?: number;
}

export async function fetchInventoryList(params: ListInventoryParams = {}): Promise<{
  items: InventoryItemRecord[];
  meta: PaginationMeta & { warehouses: string[] };
}> {
  const qs = new URLSearchParams();
  if (params.search?.trim()) qs.set('search', params.search.trim());
  if (params.riskStatus && params.riskStatus !== 'All') qs.set('riskStatus', params.riskStatus);
  if (params.warehouse && params.warehouse !== 'All') qs.set('warehouse', params.warehouse);
  if (params.reviewPeriodDays) qs.set('reviewPeriodDays', String(params.reviewPeriodDays));
  if (params.sortBy) qs.set('sortBy', params.sortBy);
  if (params.sortOrder) qs.set('sortOrder', params.sortOrder);
  if (params.page) qs.set('page', String(params.page));
  if (params.limit) qs.set('limit', String(params.limit));

  const query = qs.toString();
  const res = await requestJson<{
    success: boolean;
    data: InventoryItemRecord[];
    meta: PaginationMeta & { warehouses: string[] };
  }>(`/api/inventory${query ? `?${query}` : ''}`);

  return { items: res.data, meta: res.meta };
}

export async function fetchInventoryById(
  id: string,
  reviewPeriodDays?: number
): Promise<InventoryItemRecord> {
  const query = reviewPeriodDays ? `?reviewPeriodDays=${reviewPeriodDays}` : '';
  const res = await requestJson<{ success: boolean; data: InventoryItemRecord }>(
    `/api/inventory/${encodeURIComponent(id)}${query}`
  );
  return res.data;
}

export async function adjustInventoryStock(
  id: string,
  payload: AdjustStockPayload
): Promise<InventoryItemRecord> {
  const res = await requestJson<{ success: boolean; data: InventoryItemRecord }>(
    `/api/inventory/${encodeURIComponent(id)}/adjust`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
  return res.data;
}

export async function createReplenishmentOrder(payload: {
  productId: string;
  orderedQuantity?: number;
  originCityKey?: string;
  notes?: string;
}): Promise<{ shipment: Shipment; inventory: InventoryItemRecord }> {
  const res = await requestJson<{
    success: boolean;
    data: { shipment: Shipment; inventory: InventoryItemRecord };
  }>('/api/inventory/replenishments', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return res.data;
}

export async function confirmReplenishmentReceipt(
  shipmentId: string,
  receivedBy = 'Warehouse Receiving Desk',
  extra?: {
    receiverContact?: string;
    receiverNotes?: string;
    deliveryAddress?: string;
  }
): Promise<{ shipment: Shipment; inventory: InventoryItemRecord }> {
  const res = await requestJson<{
    success: boolean;
    data: { shipment: Shipment; inventory: InventoryItemRecord };
  }>('/api/inventory/replenishments/confirm-receipt', {
    method: 'POST',
    body: JSON.stringify({
      shipmentId,
      receivedBy,
      ...(extra || {}),
    }),
  });
  return res.data;
}

// ==========================================
// Checkpoint 4: Reports & Smart Optimizer APIs
// ==========================================

export async function fetchReports(params?: {
  reportType?: string;
  status?: string;
}): Promise<{ reports: ReportRecord[]; summary: ReportsSummary }> {
  const qs = new URLSearchParams();
  if (params?.reportType && params.reportType !== 'All') qs.set('reportType', params.reportType);
  if (params?.status && params.status !== 'All') qs.set('status', params.status);
  const query = qs.toString();

  const res = await requestJson<{
    success: boolean;
    data: ReportRecord[];
    summary: ReportsSummary;
  }>(`/api/reports${query ? `?${query}` : ''}`);

  return { reports: res.data, summary: res.summary };
}

export async function fetchOptimizerOverview(
  shipmentId?: string
): Promise<SmartOptimizerOverview> {
  const query = shipmentId ? `?shipmentId=${encodeURIComponent(shipmentId)}` : '';
  const res = await requestJson<{ success: boolean; data: SmartOptimizerOverview }>(
    `/api/optimizer/overview${query}`
  );
  return res.data;
}

export async function triggerAutoReplenish(productIds?: string[]): Promise<{
  createdShipments: Shipment[];
  skippedCount: number;
  reportId: string;
}> {
  const res = await requestJson<{
    success: boolean;
    data: { createdShipments: Shipment[]; skippedCount: number; reportId: string };
  }>('/api/optimizer/auto-replenish', {
    method: 'POST',
    body: JSON.stringify(productIds ? { productIds } : {}),
  });
  return res.data;
}

export async function applyRouteOptimization(shipmentId: string): Promise<{
  shipment: Shipment;
  recommendation: ShipmentRouteRecommendation;
  reportId: string;
}> {
  const res = await requestJson<{
    success: boolean;
    data: {
      shipment: Shipment;
      recommendation: ShipmentRouteRecommendation;
      reportId: string;
    };
  }>(`/api/optimizer/routes/${encodeURIComponent(shipmentId)}/apply`, {
    method: 'POST',
  });
  return res.data;
}
