export const SHIPMENT_STATUSES = [
  'Processing',
  'Dispatched',
  'In Transit',
  'Delayed',
  'Delivered',
  'Missing',
] as const;

export const SHIPMENT_PRIORITIES = ['Low', 'Medium', 'High', 'Critical'] as const;
export const DELAY_RISK_LEVELS = ['Low', 'Medium', 'High'] as const;
export const QUANTITY_UNITS = ['Boxes', 'Reams', 'Kilograms', 'Tonnes'] as const;

export type ShipmentStatus = (typeof SHIPMENT_STATUSES)[number];
export type ShipmentPriority = (typeof SHIPMENT_PRIORITIES)[number];
export type DelayRiskLevel = (typeof DELAY_RISK_LEVELS)[number];
export type QuantityUnit = (typeof QUANTITY_UNITS)[number];

export interface Coordinates {
  lat: number;
  lng: number;
}

export interface GeoLocationDetail {
  city: string;
  state: string;
  country: string;
  pinCode?: string;
  lat: number;
  lng: number;
}

export interface TrackingHistoryEntry {
  status: ShipmentStatus;
  location: string;
  coordinates?: Coordinates;
  timestamp: string;
  notes?: string;
}

export type RiskClassification =
  | 'Low Risk'
  | 'Medium Risk'
  | 'High Risk'
  | 'Critical Risk';

export interface RiskFactor {
  factor: string;
  points: number;
  detail: string;
}

export interface RiskAssessment {
  score: number;
  classification: RiskClassification;
  methodology: string;
  factors: RiskFactor[];
}

export interface Shipment {
  _id: string;
  shipmentId: string;
  productName: string;
  productCategory: string;
  quantity: number;
  quantityUnit?: QuantityUnit;
  estimatedValueInr?: number;
  distanceKm?: number;
  origin: string;
  destination: string;
  originCoordinates: Coordinates;
  destinationCoordinates: Coordinates;
  currentCoordinates: Coordinates;
  originLocation?: GeoLocationDetail;
  destinationLocation?: GeoLocationDetail;
  currentLocation?: GeoLocationDetail;
  supplierName: string;
  isDemoSupplier?: boolean;
  isDemo?: boolean;
  datasetNamespace?: string;
  isSimulatedGps?: boolean;
  dispatchDate: string;
  estimatedDelivery: string;
  actualDelivery: string | null;
  status: ShipmentStatus;
  priority: ShipmentPriority;
  delayRisk: DelayRiskLevel;
  shipmentType?: 'customer_delivery' | 'replenishment';
  targetInventoryProductId?: string | null;
  targetWarehouse?: string | null;
  inventoryReceived?: boolean;
  riskAssessment?: RiskAssessment;
  trackingHistory: TrackingHistoryEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPrevPage: boolean;
}

export interface SupplierBreakdownItem {
  supplierName: string;
  shipments: number;
  totalQuantity: number;
  totalValueInr?: number;
}

export interface CorridorBreakdownItem {
  corridor: string;
  originCity: string;
  destinationCity: string;
  shipments: number;
  distanceKm: number;
  activeCount: number;
  delayedOrMissingCount: number;
}

export interface CityActivityItem {
  city: string;
  outboundCount: number;
  inboundCount: number;
  totalCount: number;
}

export interface RegionalDistributionItem {
  region: string;
  shipments: number;
  valueInr: number;
}

export interface OverviewAnalytics {
  totalShipments: number;
  totalQuantity: number;
  totalValueInr: number;
  totalDistanceKm: number;
  activeAlertsCount: number;
  onTimeDeliveryRate: number;
  statusBreakdown: Record<ShipmentStatus, number>;
  priorityBreakdown: Record<ShipmentPriority, number>;
  delayRiskBreakdown: Record<DelayRiskLevel, number>;
  supplierBreakdown: SupplierBreakdownItem[];
  topCorridors: CorridorBreakdownItem[];
  cityActivity: CityActivityItem[];
  regionalDistribution: RegionalDistributionItem[];
  recentShipments: Array<{
    _id: string;
    shipmentId: string;
    productName: string;
    origin: string;
    destination: string;
    status: ShipmentStatus;
    priority: ShipmentPriority;
    delayRisk: DelayRiskLevel;
    estimatedValueInr?: number;
    distanceKm?: number;
    estimatedDelivery: string;
    updatedAt: string;
  }>;
}

export type ExceptionType =
  | 'Missing Shipment'
  | 'Overdue Shipment'
  | 'Extended Inactivity'
  | 'High-Risk Delivery';

export interface SupplyAlert {
  alertId: string;
  shipmentId: string;
  productName: string;
  supplierName: string;
  origin: string;
  destination: string;
  status: ShipmentStatus;
  priority: ShipmentPriority;
  delayRisk: DelayRiskLevel;
  exceptionType: ExceptionType;
  severity: 'Critical' | 'Warning';
  detectionTime: string;
  recommendedAction: string;
  location: string;
  currentCoordinates: Coordinates;
  estimatedDelivery: string;
  reason: string;
  lastUpdated: string;
  riskScore: number;
  riskClassification: RiskClassification;
  riskFactors: RiskFactor[];
  resolved: boolean;
  resolvedAt: string | null;
  resolutionNote: string | null;
}

export interface HighRiskShipmentItem {
  shipmentId: string;
  productName: string;
  supplierName: string;
  status: ShipmentStatus;
  origin: string;
  destination: string;
  estimatedDelivery: string;
  riskAssessment: RiskAssessment;
}

export interface ExceptionsSummary {
  criticalExceptions: number;
  warningExceptions: number;
  highRiskShipments: number;
  delayedShipments: number;
  missingShipments: number;
  resolvedExceptions: number;
}

export interface AssistantReferencedShipment {
  shipmentId: string;
  productName: string;
  status: ShipmentStatus;
  riskScore: number;
  riskClassification: RiskClassification;
  detail: string;
}

export interface AssistantQueryResponse {
  query: string;
  matchedRule: string;
  answer: string;
  referencedShipments: AssistantReferencedShipment[];
  suggestedQuestions: string[];
  generatedAt: string;
}

export interface HealthStatus {
  success: boolean;
  service: string;
  timestamp: string;
  api?: {
    status: 'online' | 'offline';
    port: number;
    uptimeSeconds: number;
  };
  database: {
    configured: boolean;
    connected: boolean;
    status?: 'connected' | 'disconnected' | 'not_configured';
    engine?: string;
    dbPath?: string;
    readyState: number;
    error: string | null;
  };
  socketIO?: {
    status: 'active' | 'not_initialized';
    connectedClients: number;
  };
}

export interface CreateShipmentPayload {
  shipmentId?: string;
  productName: string;
  productCategory: string;
  quantity: number;
  quantityUnit?: QuantityUnit;
  estimatedValueInr?: number;
  distanceKm?: number;
  origin: string;
  destination: string;
  originCoordinates: Coordinates;
  destinationCoordinates: Coordinates;
  currentCoordinates?: Coordinates;
  originLocation?: GeoLocationDetail;
  destinationLocation?: GeoLocationDetail;
  currentLocation?: GeoLocationDetail;
  supplierName: string;
  isDemoSupplier?: boolean;
  isSimulatedGps?: boolean;
  dispatchDate: string;
  estimatedDelivery: string;
  status: ShipmentStatus;
  priority: ShipmentPriority;
  delayRisk: DelayRiskLevel;
  shipmentType?: 'customer_delivery' | 'replenishment';
  targetInventoryProductId?: string | null;
  targetWarehouse?: string | null;
}

export type UpdateShipmentPayload = Partial<Omit<CreateShipmentPayload, 'shipmentId'>>;

export interface UpdateShipmentStatusPayload {
  status: ShipmentStatus;
  location?: string;
  currentCoordinates?: Coordinates;
  notes?: string;
  delayRisk?: DelayRiskLevel;
  receiverName?: string;
  receiverContact?: string;
  receiverNotes?: string;
}

export interface SimulationState {
  running: boolean;
  shipmentId: string | null;
  stepIndex: number;
  totalSteps: number;
  lastEventAt: string | null;
  lastAction: string | null;
}

export type ShipmentSocketEventName =
  | 'shipment:created'
  | 'shipment:updated'
  | 'shipment:statusChanged'
  | 'shipment:locationUpdated'
  | 'shipment:missing'
  | 'shipment:delayed'
  | 'shipment:deleted';

export interface ShipmentSocketEventPayload {
  eventId: string;
  eventType: ShipmentSocketEventName;
  timestamp: string;
  shipment: Shipment | { id?: string; shipmentId: string };
  previousStatus?: ShipmentStatus;
  newStatus?: ShipmentStatus;
  source?: 'api' | 'simulator';
}

export type PerformanceGrade = 'Excellent' | 'Good' | 'Fair' | 'Needs Attention';
export type TrustTier = 'Trusted' | 'Reliable' | 'Watchlist' | 'High Risk';

export interface SupplierPerformanceMetrics {
  totalShipments: number;
  deliveredShipments: number;
  activeShipments: number;
  delayedShipments: number;
  missingShipments: number;
  onTimeDeliveries: number;
  lateDeliveries: number;
  onTimeDeliveryRate: number;
  completionRate: number;
  avgDeliveryVarianceHours: number;
  avgTransitDurationHours: number;
  totalQuantity: number;
  totalValueInr: number;
  totalDistanceKm: number;
  performanceScore: number;
  performanceGrade: PerformanceGrade;
}

export interface SupplierReliabilityMetrics {
  reliabilityScore: number;
  trustTier: TrustTier;
  delayIncidentRate: number;
  missingRate: number;
  highRiskLoadCount: number;
  activeExceptionsCount: number;
  avgRiskScore: number;
  avgLeadTimeDays: number | null;
  trustSummary: string;
}

export interface SupplierScorecardItem {
  supplierName: string;
  isDemoSupplier: boolean;
  categories: string[];
  topCorridors: string[];
  performance: SupplierPerformanceMetrics;
  reliability: SupplierReliabilityMetrics;
  recentShipments: Array<{
    shipmentId: string;
    productName: string;
    origin: string;
    destination: string;
    status: ShipmentStatus;
    delayRisk: DelayRiskLevel;
    estimatedDelivery: string;
  }>;
}

export interface SupplierScorecardResponse {
  suppliers: SupplierScorecardItem[];
  summary: {
    totalSuppliers: number;
    trustedSuppliers: number;
    watchlistOrRiskSuppliers: number;
    avgPerformanceScore: number;
    avgReliabilityScore: number;
    topPerformer: string | null;
    mostReliable: string | null;
  };
  generatedAt: string;
}

export type ReportType =
  | 'delivery_pod'
  | 'awaiting_receipt'
  | 'confirmed_receipt'
  | 'warehouse_alert'
  | 'route_optimization';

export interface ReportRecord {
  _id: string;
  reportId: string;
  reportType: ReportType;
  title: string;
  summary: string;
  status: 'Pending Confirmation' | 'Confirmed' | 'Recorded';
  shipmentId: string | null;
  productId: string | null;
  warehouse: string | null;
  supplierName: string | null;
  quantity: number | null;
  quantityUnit: string | null;
  estimatedValueInr: number | null;
  payload: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface ReportsSummary {
  totalReports: number;
  deliveryPodCount: number;
  awaitingReceiptCount: number;
  confirmedReceiptCount: number;
  warehouseAlertCount: number;
  routeOptimizationCount: number;
}

export interface RouteWaypoint {
  city: string;
  label: string;
  coordinates: Coordinates;
  role: 'start' | 'relay' | 'destination';
}

export interface ShipmentRouteRecommendation {
  shipmentId: string;
  productName: string;
  status: ShipmentStatus;
  supplierName: string;
  origin: string;
  destination: string;
  currentDistanceKm: number;
  recommendedDistanceKm: number;
  distanceDeltaKm: number;
  estimatedDirectHours: number;
  estimatedRecommendedHours: number;
  timeSavedMinutes: number;
  routeStrategy: 'Direct Express Corridor' | 'Hub Relay Reroute' | 'Backup Supplier Dispatch';
  corridorRiskScore: number;
  confidencePct: number;
  reason: string;
  waypoints: RouteWaypoint[];
}

export interface WarehouseMonitorActionItem {
  productId: string;
  productName: string;
  sku: string;
  warehouse: string;
  city: string;
  riskStatus: string;
  availableStock: number;
  reorderPoint: number;
  daysRemaining: number | null;
  incomingStock: number;
  recommendedQty: number;
  estimatedCostInr: number;
  recommendedSourceHub: string;
  recommendedSourceCityKey: string;
  distanceKm: number;
  autoActionStatus: 'Ready for Auto-Restock' | 'Replenishment In Pipeline' | 'Monitor Only';
}

export interface SmartOptimizerOverview {
  smartWarehouse: {
    totalSkusMonitored: number;
    skusNeedingAction: number;
    autoRestockEligibleCount: number;
    inPipelineCount: number;
    items: WarehouseMonitorActionItem[];
  };
  routeOptimizer: {
    activeShipmentsAnalyzed: number;
    rerouteCandidatesCount: number;
    totalPotentialTimeSavedMinutes: number;
    recommendations: ShipmentRouteRecommendation[];
  };
  checkpointIntegration: {
    shipmentsTracked: number;
    suppliersEvaluated: number;
    warehousesMonitored: number;
    activeExceptions: number;
    pendingReceiptReports: number;
  };
  generatedAt: string;
}
