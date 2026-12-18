import type {
  Coordinates,
  DelayRiskLevel,
  GeoLocationDetail,
  QuantityUnit,
  ShipmentPriority,
  ShipmentStatus,
  TrackingHistoryEntry,
} from '../models/Shipment.js';
import {
  INDIAN_CITY_HUBS,
  calculateRoadDistanceKm,
  interpolateIndianRoute,
  toGeoLocationDetail,
  type IndianCityHub,
} from './indiaCities.js';

export const INDIA_DEMO_NAMESPACE = 'india-demo-v1';

export const LEGACY_US_SEED_IDS = Array.from({ length: 18 }, (_, i) => `DM-SHP-${1001 + i}`);

export interface SeedShipmentRecord {
  shipmentId: string;
  productName: string;
  productCategory: string;
  quantity: number;
  quantityUnit: QuantityUnit;
  estimatedValueInr: number;
  distanceKm: number;
  origin: string;
  destination: string;
  originCoordinates: Coordinates;
  destinationCoordinates: Coordinates;
  currentCoordinates: Coordinates;
  originLocation: GeoLocationDetail;
  destinationLocation: GeoLocationDetail;
  currentLocation: GeoLocationDetail;
  supplierName: string;
  isDemoSupplier: boolean;
  isDemo: boolean;
  datasetNamespace: string;
  isSimulatedGps: boolean;
  dispatchDate: Date;
  estimatedDelivery: Date;
  actualDelivery: Date | null;
  status: ShipmentStatus;
  priority: ShipmentPriority;
  delayRisk: DelayRiskLevel;
  trackingHistory: TrackingHistoryEntry[];
}

interface Blueprint {
  id: string;
  productName: string;
  productCategory: string;
  quantity: number;
  quantityUnit: QuantityUnit;
  estimatedValueInr: number;
  from: keyof typeof INDIAN_CITY_HUBS;
  to: keyof typeof INDIAN_CITY_HUBS;
  supplier: string;
  status: ShipmentStatus;
  priority: ShipmentPriority;
  delayRisk: DelayRiskLevel;
  progress: number;
  dispatchHoursOffset: number;
  etaHoursOffset: number;
  actualHoursOffset?: number;
  lastUpdateHoursOffset: number;
  checkpointLocation: string;
  notes: string;
}

const BLUEPRINTS: Blueprint[] = [
  // ================= 5 PROCESSING =================
  {
    id: 'DM-IN-1001',
    productName: 'A4 Copier Paper — 75 GSM (500 Sheets/Ream)',
    productCategory: 'A4 Copier Paper',
    quantity: 1200,
    quantityUnit: 'Reams',
    estimatedValueInr: 288000,
    from: 'bengaluru',
    to: 'chennai',
    supplier: 'Southern Office Supplies',
    status: 'Processing',
    priority: 'Medium',
    delayRisk: 'Low',
    progress: 0,
    dispatchHoursOffset: 2,
    etaHoursOffset: 16,
    lastUpdateHoursOffset: -0.5,
    checkpointLocation: 'Bengaluru, Karnataka — Electronic City Hub',
    notes: 'Moisture-resistant pallet wrapping in progress prior to NH-48 dispatch.',
  },
  {
    id: 'DM-IN-1002',
    productName: 'Premium Office Paper — 90 GSM Bright White',
    productCategory: 'Premium Office Paper',
    quantity: 280,
    quantityUnit: 'Boxes',
    estimatedValueInr: 364000,
    from: 'mumbai',
    to: 'pune',
    supplier: 'Western Paper Distributors',
    status: 'Processing',
    priority: 'High',
    delayRisk: 'Low',
    progress: 0,
    dispatchHoursOffset: 1.5,
    etaHoursOffset: 10,
    lastUpdateHoursOffset: -0.3,
    checkpointLocation: 'Mumbai, Maharashtra — Bhiwandi Logistics Park',
    notes: 'E-way bill generated; awaiting carrier bay gate assignment.',
  },
  {
    id: 'DM-IN-1003',
    productName: 'Notebook Paper — Ruled 58 GSM Jumbo Reels',
    productCategory: 'Notebook Paper',
    quantity: 14,
    quantityUnit: 'Tonnes',
    estimatedValueInr: 672000,
    from: 'nagpur',
    to: 'hyderabad',
    supplier: 'Deccan Paper Mills',
    status: 'Processing',
    priority: 'Low',
    delayRisk: 'Low',
    progress: 0,
    dispatchHoursOffset: 3,
    etaHoursOffset: 22,
    lastUpdateHoursOffset: -0.8,
    checkpointLocation: 'Nagpur, Maharashtra — MIHAN Freight Terminal',
    notes: 'Reel weight & GSM quality audit completed.',
  },
  {
    id: 'DM-IN-1004',
    productName: 'Recycled Paper — 70 GSM Eco Office Stock',
    productCategory: 'Recycled Paper',
    quantity: 950,
    quantityUnit: 'Reams',
    estimatedValueInr: 199500,
    from: 'delhi',
    to: 'jaipur',
    supplier: 'National Stationery Suppliers',
    status: 'Processing',
    priority: 'Medium',
    delayRisk: 'Low',
    progress: 0,
    dispatchHoursOffset: 2.5,
    etaHoursOffset: 14,
    lastUpdateHoursOffset: -0.6,
    checkpointLocation: 'New Delhi, Delhi — Okhla Industrial Warehouse',
    notes: 'Loading manifest queued for evening NH-48 departure.',
  },
  {
    id: 'DM-IN-1005',
    productName: 'Thermal Paper Rolls — 80mm POS Billing Pack',
    productCategory: 'Thermal Paper Rolls',
    quantity: 420,
    quantityUnit: 'Boxes',
    estimatedValueInr: 231000,
    from: 'kolkata',
    to: 'patna',
    supplier: 'Eastern Paper Solutions',
    status: 'Processing',
    priority: 'Medium',
    delayRisk: 'Low',
    progress: 0,
    dispatchHoursOffset: 4,
    etaHoursOffset: 24,
    lastUpdateHoursOffset: -0.4,
    checkpointLocation: 'Kolkata, West Bengal — Dankuni Logistics Hub',
    notes: 'Heat-sealed cartons staged at Bay 3.',
  },

  // ================= 5 DISPATCHED =================
  {
    id: 'DM-IN-1006',
    productName: 'A3 Printing Paper — 100 GSM High Brightness',
    productCategory: 'A3 Printing Paper',
    quantity: 320,
    quantityUnit: 'Boxes',
    estimatedValueInr: 416000,
    from: 'ahmedabad',
    to: 'mumbai',
    supplier: 'Western Paper Distributors',
    status: 'Dispatched',
    priority: 'High',
    delayRisk: 'Low',
    progress: 0.12,
    dispatchHoursOffset: -1.2,
    etaHoursOffset: 11,
    lastUpdateHoursOffset: -0.4,
    checkpointLocation: 'Vadodara, Gujarat — NH-48 Outbound',
    notes: 'Cleared Ahmedabad toll plaza; GPS beacon verified.',
  },
  {
    id: 'DM-IN-1007',
    productName: 'Kraft Paper — 120 GSM Corrugated Liner',
    productCategory: 'Kraft Paper',
    quantity: 8500,
    quantityUnit: 'Kilograms',
    estimatedValueInr: 467500,
    from: 'kochi',
    to: 'coimbatore',
    supplier: 'Southern Office Supplies',
    status: 'Dispatched',
    priority: 'Medium',
    delayRisk: 'Low',
    progress: 0.15,
    dispatchHoursOffset: -1,
    etaHoursOffset: 6.5,
    lastUpdateHoursOffset: -0.3,
    checkpointLocation: 'Angamaly, Kerala — NH-544 Corridor',
    notes: 'Dispatched cleanly toward Palakkad Pass.',
  },
  {
    id: 'DM-IN-1008',
    productName: 'Bond Paper — 100 GSM Legal Watermarked',
    productCategory: 'Bond Paper',
    quantity: 640,
    quantityUnit: 'Reams',
    estimatedValueInr: 256000,
    from: 'chennai',
    to: 'hyderabad',
    supplier: 'Bharat Paper Traders',
    status: 'Dispatched',
    priority: 'High',
    delayRisk: 'Low',
    progress: 0.1,
    dispatchHoursOffset: -1.5,
    etaHoursOffset: 15,
    lastUpdateHoursOffset: -0.5,
    checkpointLocation: 'Gummidipoondi, Tamil Nadu — NH-16 North',
    notes: 'E-way bill scanned at state border checkpoint.',
  },
  {
    id: 'DM-IN-1009',
    productName: 'A4 Copier Paper — 80 GSM Executive Pack',
    productCategory: 'A4 Copier Paper',
    quantity: 1600,
    quantityUnit: 'Reams',
    estimatedValueInr: 432000,
    from: 'pune',
    to: 'nagpur',
    supplier: 'Deccan Paper Mills',
    status: 'Dispatched',
    priority: 'Medium',
    delayRisk: 'Medium',
    progress: 0.14,
    dispatchHoursOffset: -2,
    etaHoursOffset: 16,
    lastUpdateHoursOffset: -0.6,
    checkpointLocation: 'Ahmednagar, Maharashtra — Samruddhi Feeder',
    notes: 'Truck departed Pune Chakan depot on schedule.',
  },
  {
    id: 'DM-IN-1010',
    productName: 'Premium Office Paper — 85 GSM Silk Finish',
    productCategory: 'Premium Office Paper',
    quantity: 210,
    quantityUnit: 'Boxes',
    estimatedValueInr: 294000,
    from: 'bengaluru',
    to: 'kochi',
    supplier: 'Southern Office Supplies',
    status: 'Dispatched',
    priority: 'Medium',
    delayRisk: 'Low',
    progress: 0.12,
    dispatchHoursOffset: -1.3,
    etaHoursOffset: 12,
    lastUpdateHoursOffset: -0.4,
    checkpointLocation: 'Hosur, Tamil Nadu — NH-44 South',
    notes: 'Departed Bengaluru Attibele checkpost smoothly.',
  },

  // ================= 10 IN TRANSIT =================
  {
    id: 'DM-IN-1011',
    productName: 'A4 Copier Paper — 75 GSM Bulk Corporate',
    productCategory: 'A4 Copier Paper',
    quantity: 2400,
    quantityUnit: 'Reams',
    estimatedValueInr: 576000,
    from: 'bengaluru',
    to: 'chennai',
    supplier: 'Bharat Paper Traders',
    status: 'In Transit',
    priority: 'High',
    delayRisk: 'Low',
    progress: 0.54,
    dispatchHoursOffset: -4,
    etaHoursOffset: 4.5,
    lastUpdateHoursOffset: -0.2,
    checkpointLocation: 'Vellore, Tamil Nadu — NH-48 Eastbound',
    notes: 'Location updated near Vellore bypass; cruising at 64 km/h.',
  },
  {
    id: 'DM-IN-1012',
    productName: 'A3 Printing Paper — 120 GSM Art Board',
    productCategory: 'A3 Printing Paper',
    quantity: 390,
    quantityUnit: 'Boxes',
    estimatedValueInr: 546000,
    from: 'mumbai',
    to: 'pune',
    supplier: 'Western Paper Distributors',
    status: 'In Transit',
    priority: 'High',
    delayRisk: 'Low',
    progress: 0.68,
    dispatchHoursOffset: -2.5,
    etaHoursOffset: 2.2,
    lastUpdateHoursOffset: -0.15,
    checkpointLocation: 'Lonavala, Maharashtra — Mumbai-Pune Expressway',
    notes: 'Cleared Khalapur toll plaza cleanly.',
  },
  {
    id: 'DM-IN-1013',
    productName: 'Notebook Paper — 60 GSM Exercise Book Sheets',
    productCategory: 'Notebook Paper',
    quantity: 12,
    quantityUnit: 'Tonnes',
    estimatedValueInr: 588000,
    from: 'delhi',
    to: 'jaipur',
    supplier: 'National Stationery Suppliers',
    status: 'In Transit',
    priority: 'Medium',
    delayRisk: 'Low',
    progress: 0.58,
    dispatchHoursOffset: -3.5,
    etaHoursOffset: 3.5,
    lastUpdateHoursOffset: -0.25,
    checkpointLocation: 'Behror, Rajasthan — NH-48 Southbound',
    notes: 'Steady movement across Neemrana industrial belt.',
  },
  {
    id: 'DM-IN-1014',
    productName: 'Bond Paper — 90 GSM Corporate Letterhead',
    productCategory: 'Bond Paper',
    quantity: 820,
    quantityUnit: 'Reams',
    estimatedValueInr: 311600,
    from: 'hyderabad',
    to: 'bengaluru',
    supplier: 'Deccan Paper Mills',
    status: 'In Transit',
    priority: 'High',
    delayRisk: 'Low',
    progress: 0.48,
    dispatchHoursOffset: -5,
    etaHoursOffset: 5.5,
    lastUpdateHoursOffset: -0.3,
    checkpointLocation: 'Kurnool, Andhra Pradesh — NH-44 South',
    notes: 'Crossed Tungabhadra bridge; trailer dry seal intact.',
  },
  {
    id: 'DM-IN-1015',
    productName: 'Kraft Paper — 150 GSM Packaging Roll',
    productCategory: 'Kraft Paper',
    quantity: 11000,
    quantityUnit: 'Kilograms',
    estimatedValueInr: 605000,
    from: 'ahmedabad',
    to: 'mumbai',
    supplier: 'Western Paper Distributors',
    status: 'In Transit',
    priority: 'Medium',
    delayRisk: 'Low',
    progress: 0.62,
    dispatchHoursOffset: -6,
    etaHoursOffset: 4.8,
    lastUpdateHoursOffset: -0.2,
    checkpointLocation: 'Surat, Gujarat — NH-48 Corridor',
    notes: 'Passed Bharuch Narmada bridge on schedule.',
  },
  {
    id: 'DM-IN-1016',
    productName: 'Recycled Paper — 75 GSM Institutional Pack',
    productCategory: 'Recycled Paper',
    quantity: 1450,
    quantityUnit: 'Reams',
    estimatedValueInr: 319000,
    from: 'kolkata',
    to: 'patna',
    supplier: 'Eastern Paper Solutions',
    status: 'In Transit',
    priority: 'Medium',
    delayRisk: 'Medium',
    progress: 0.44,
    dispatchHoursOffset: -7,
    etaHoursOffset: 7.5,
    lastUpdateHoursOffset: -0.35,
    checkpointLocation: 'Asansol, West Bengal — NH-19 West',
    notes: 'Crossed Durgapur expressway toll cleanly.',
  },
  {
    id: 'DM-IN-1017',
    productName: 'Thermal Paper Rolls — 57mm ATM Receipt Stock',
    productCategory: 'Thermal Paper Rolls',
    quantity: 560,
    quantityUnit: 'Boxes',
    estimatedValueInr: 336000,
    from: 'kochi',
    to: 'coimbatore',
    supplier: 'Southern Office Supplies',
    status: 'In Transit',
    priority: 'High',
    delayRisk: 'Low',
    progress: 0.72,
    dispatchHoursOffset: -2.8,
    etaHoursOffset: 2.0,
    lastUpdateHoursOffset: -0.1,
    checkpointLocation: 'Palakkad, Kerala — Walayar Checkpost',
    notes: 'Cleared Kerala–Tamil Nadu border checkpost.',
  },
  {
    id: 'DM-IN-1018',
    productName: 'Premium Office Paper — 100 GSM Laser Smooth',
    productCategory: 'Premium Office Paper',
    quantity: 310,
    quantityUnit: 'Boxes',
    estimatedValueInr: 449500,
    from: 'chennai',
    to: 'hyderabad',
    supplier: 'Bharat Paper Traders',
    status: 'In Transit',
    priority: 'Medium',
    delayRisk: 'Low',
    progress: 0.51,
    dispatchHoursOffset: -6.5,
    etaHoursOffset: 6.2,
    lastUpdateHoursOffset: -0.25,
    checkpointLocation: 'Ongole, Andhra Pradesh — NH-16 Corridor',
    notes: 'GPS telemetry steady at 62 km/h.',
  },
  {
    id: 'DM-IN-1019',
    productName: 'A4 Copier Paper — 70 GSM High-Speed Print',
    productCategory: 'A4 Copier Paper',
    quantity: 1900,
    quantityUnit: 'Reams',
    estimatedValueInr: 437000,
    from: 'pune',
    to: 'nagpur',
    supplier: 'Deccan Paper Mills',
    status: 'In Transit',
    priority: 'Low',
    delayRisk: 'Low',
    progress: 0.65,
    dispatchHoursOffset: -8,
    etaHoursOffset: 5.0,
    lastUpdateHoursOffset: -0.3,
    checkpointLocation: 'Jalna, Maharashtra — Samruddhi Mahamarg',
    notes: 'Smooth expressway transit; zero moisture variance.',
  },
  {
    id: 'DM-IN-1020',
    productName: 'Bond Paper — 85 GSM Archival Ledger',
    productCategory: 'Bond Paper',
    quantity: 760,
    quantityUnit: 'Reams',
    estimatedValueInr: 281200,
    from: 'bengaluru',
    to: 'kochi',
    supplier: 'National Stationery Suppliers',
    status: 'In Transit',
    priority: 'Medium',
    delayRisk: 'Low',
    progress: 0.56,
    dispatchHoursOffset: -5.5,
    etaHoursOffset: 5.4,
    lastUpdateHoursOffset: -0.2,
    checkpointLocation: 'Salem, Tamil Nadu — NH-544 Junction',
    notes: 'Passing Salem ring road toward Coimbatore.',
  },

  // ================= 5 DELAYED =================
  {
    id: 'DM-IN-1021',
    productName: 'A3 Printing Paper — 130 GSM Gloss Print',
    productCategory: 'A3 Printing Paper',
    quantity: 270,
    quantityUnit: 'Boxes',
    estimatedValueInr: 391500,
    from: 'jaipur',
    to: 'ahmedabad',
    supplier: 'Western Paper Distributors',
    status: 'Delayed',
    priority: 'Critical',
    delayRisk: 'High',
    progress: 0.49,
    dispatchHoursOffset: -12,
    etaHoursOffset: 1.5,
    lastUpdateHoursOffset: -0.8,
    checkpointLocation: 'Udaipur, Rajasthan — NH-48 Highway',
    notes: 'Heavy highway diversion near Udaipur bypass (+95 min delay).',
  },
  {
    id: 'DM-IN-1022',
    productName: 'Kraft Paper — 180 GSM Industrial Wrap',
    productCategory: 'Kraft Paper',
    quantity: 16,
    quantityUnit: 'Tonnes',
    estimatedValueInr: 720000,
    from: 'nagpur',
    to: 'kolkata',
    supplier: 'Eastern Paper Solutions',
    status: 'Delayed',
    priority: 'High',
    delayRisk: 'High',
    progress: 0.42,
    dispatchHoursOffset: -18,
    etaHoursOffset: -1.5,
    lastUpdateHoursOffset: -1.2,
    checkpointLocation: 'Raipur, Chhattisgarh — NH-53 Freight Corridor',
    notes: 'Overweight weighbridge queue & axle check delaying transit.',
  },
  {
    id: 'DM-IN-1023',
    productName: 'Recycled Paper — 80 GSM Eco Print Reams',
    productCategory: 'Recycled Paper',
    quantity: 1300,
    quantityUnit: 'Reams',
    estimatedValueInr: 273000,
    from: 'mumbai',
    to: 'bengaluru',
    supplier: 'Deccan Paper Mills',
    status: 'Delayed',
    priority: 'High',
    delayRisk: 'Medium',
    progress: 0.57,
    dispatchHoursOffset: -15,
    etaHoursOffset: 2.5,
    lastUpdateHoursOffset: -0.7,
    checkpointLocation: 'Belagavi, Karnataka — NH-48 Monsoon Advisory',
    notes: 'Heavy rainfall speed restriction across Kittur–Dharwad stretch.',
  },
  {
    id: 'DM-IN-1024',
    productName: 'Thermal Paper Rolls — 80mm Retail Bulk',
    productCategory: 'Thermal Paper Rolls',
    quantity: 480,
    quantityUnit: 'Boxes',
    estimatedValueInr: 264000,
    from: 'hyderabad',
    to: 'nagpur',
    supplier: 'Bharat Paper Traders',
    status: 'Delayed',
    priority: 'Critical',
    delayRisk: 'High',
    progress: 0.39,
    dispatchHoursOffset: -11,
    etaHoursOffset: -0.8,
    lastUpdateHoursOffset: -1.1,
    checkpointLocation: 'Adilabad, Telangana — NH-44 Border Checkpost',
    notes: 'Inter-state GST e-way inspection hold (+70 min delay).',
  },
  {
    id: 'DM-IN-1025',
    productName: 'Notebook Paper — 58 GSM School Ruled Bundles',
    productCategory: 'Notebook Paper',
    quantity: 9200,
    quantityUnit: 'Kilograms',
    estimatedValueInr: 441600,
    from: 'chennai',
    to: 'coimbatore',
    supplier: 'Southern Office Supplies',
    status: 'Delayed',
    priority: 'Medium',
    delayRisk: 'Medium',
    progress: 0.52,
    dispatchHoursOffset: -9,
    etaHoursOffset: 1.8,
    lastUpdateHoursOffset: -0.6,
    checkpointLocation: 'Ulundurpet, Tamil Nadu — NH-38 Junction',
    notes: 'Highway maintenance single-lane bottleneck near Villupuram.',
  },

  // ================= 3 DELIVERED =================
  {
    id: 'DM-IN-1026',
    productName: 'A4 Copier Paper — 75 GSM Metro Bank Lot',
    productCategory: 'A4 Copier Paper',
    quantity: 2100,
    quantityUnit: 'Reams',
    estimatedValueInr: 504000,
    from: 'mumbai',
    to: 'pune',
    supplier: 'Western Paper Distributors',
    status: 'Delivered',
    priority: 'High',
    delayRisk: 'Low',
    progress: 1,
    dispatchHoursOffset: -14,
    etaHoursOffset: -6,
    actualHoursOffset: -6.4,
    lastUpdateHoursOffset: -6.4,
    checkpointLocation: 'Pune, Maharashtra — Hinjewadi Receiving Dock',
    notes: 'Delivered ahead of schedule; POD signed and moisture verified.',
  },
  {
    id: 'DM-IN-1027',
    productName: 'Premium Office Paper — 90 GSM Executive Bond',
    productCategory: 'Premium Office Paper',
    quantity: 350,
    quantityUnit: 'Boxes',
    estimatedValueInr: 455000,
    from: 'bengaluru',
    to: 'hyderabad',
    supplier: 'Deccan Paper Mills',
    status: 'Delivered',
    priority: 'Medium',
    delayRisk: 'Low',
    progress: 1,
    dispatchHoursOffset: -24,
    etaHoursOffset: -8,
    actualHoursOffset: -8.3,
    lastUpdateHoursOffset: -8.3,
    checkpointLocation: 'Hyderabad, Telangana — Madhapur Fulfillment Bay',
    notes: 'Unloaded 350 boxes intact; e-POD uploaded.',
  },
  {
    id: 'DM-IN-1028',
    productName: 'Bond Paper — 100 GSM Legal Stamp Stock',
    productCategory: 'Bond Paper',
    quantity: 540,
    quantityUnit: 'Reams',
    estimatedValueInr: 226800,
    from: 'delhi',
    to: 'jaipur',
    supplier: 'National Stationery Suppliers',
    status: 'Delivered',
    priority: 'Medium',
    delayRisk: 'Low',
    progress: 1,
    dispatchHoursOffset: -20,
    etaHoursOffset: -10,
    actualHoursOffset: -10.5,
    lastUpdateHoursOffset: -10.5,
    checkpointLocation: 'Jaipur, Rajasthan — Sitapura Industrial Hub',
    notes: 'Delivered on time; security seal verified.',
  },

  // ================= 2 MISSING =================
  {
    id: 'DM-IN-1029',
    productName: 'A4 Copier Paper — 80 GSM Govt Tender Lot',
    productCategory: 'A4 Copier Paper',
    quantity: 1800,
    quantityUnit: 'Reams',
    estimatedValueInr: 486000,
    from: 'kolkata',
    to: 'patna',
    supplier: 'Eastern Paper Solutions',
    status: 'Missing',
    priority: 'Critical',
    delayRisk: 'High',
    progress: 0.59,
    dispatchHoursOffset: -22,
    etaHoursOffset: -4,
    lastUpdateHoursOffset: -4.8,
    checkpointLocation: 'Barhi, Jharkhand — NH-19 Signal Blackout Zone',
    notes: 'GPS transponder offline for 4h 48m near Barhi ghat; driver unreachable.',
  },
  {
    id: 'DM-IN-1030',
    productName: 'Kraft Paper — 140 GSM Export Cartons',
    productCategory: 'Kraft Paper',
    quantity: 10,
    quantityUnit: 'Tonnes',
    estimatedValueInr: 520000,
    from: 'nagpur',
    to: 'mumbai',
    supplier: 'Bharat Paper Traders',
    status: 'Missing',
    priority: 'Critical',
    delayRisk: 'High',
    progress: 0.46,
    dispatchHoursOffset: -20,
    etaHoursOffset: -3.2,
    lastUpdateHoursOffset: -3.9,
    checkpointLocation: 'Dhule, Maharashtra — Unscheduled Corridor Exit',
    notes: 'Geofence exit detected off NH-53; missed Washim relay check-in.',
  },
];

function buildSeedRecord(bp: Blueprint): SeedShipmentRecord {
  const nowMs = Date.now();
  const offsetDate = (hours: number) => new Date(nowMs + hours * 3600 * 1000);

  const originHub: IndianCityHub = INDIAN_CITY_HUBS[bp.from];
  const destHub: IndianCityHub = INDIAN_CITY_HUBS[bp.to];
  const originLocation = toGeoLocationDetail(originHub);
  const destinationLocation = toGeoLocationDetail(destHub);
  const currentLocation =
    bp.progress === 0
      ? originLocation
      : bp.progress >= 1
        ? destinationLocation
        : interpolateIndianRoute(originHub, destHub, bp.progress);

  const distanceKm = calculateRoadDistanceKm(originHub, destHub);
  const dispatchDate = offsetDate(bp.dispatchHoursOffset);
  const estimatedDelivery = offsetDate(bp.etaHoursOffset);
  const actualDelivery =
    bp.actualHoursOffset !== undefined ? offsetDate(bp.actualHoursOffset) : null;

  const history: TrackingHistoryEntry[] = [
    {
      status: 'Processing',
      location: originHub.label,
      coordinates: { lat: originHub.lat, lng: originHub.lng },
      timestamp: offsetDate(Math.min(bp.dispatchHoursOffset - 1.5, bp.lastUpdateHoursOffset - 1)),
      notes: `Shipment ${bp.id} registered under INDIA LOGISTICS NETWORK (DEMO).`,
    },
  ];

  if (bp.status !== 'Processing') {
    history.push({
      status: 'Dispatched',
      location: originHub.label,
      coordinates: { lat: originHub.lat, lng: originHub.lng },
      timestamp: dispatchDate,
      notes: `Dispatched from ${originHub.city} by ${bp.supplier} (Demo Supplier).`,
    });
  }

  if (
    bp.status === 'In Transit' ||
    bp.status === 'Delayed' ||
    bp.status === 'Delivered' ||
    bp.status === 'Missing'
  ) {
    history.push({
      status: bp.status === 'Delivered' ? 'In Transit' : bp.status,
      location: bp.checkpointLocation,
      coordinates: { lat: currentLocation.lat, lng: currentLocation.lng },
      timestamp: offsetDate(
        bp.status === 'Delivered' ? bp.lastUpdateHoursOffset - 2 : bp.lastUpdateHoursOffset
      ),
      notes: bp.notes,
    });
  }

  if (bp.status === 'Delivered' && actualDelivery) {
    history.push({
      status: 'Delivered',
      location: bp.checkpointLocation,
      coordinates: { lat: destHub.lat, lng: destHub.lng },
      timestamp: actualDelivery,
      notes: bp.notes,
    });
  }

  return {
    shipmentId: bp.id,
    productName: bp.productName,
    productCategory: bp.productCategory,
    quantity: bp.quantity,
    quantityUnit: bp.quantityUnit,
    estimatedValueInr: bp.estimatedValueInr,
    distanceKm,
    origin: originHub.label,
    destination: destHub.label,
    originCoordinates: { lat: originHub.lat, lng: originHub.lng },
    destinationCoordinates: { lat: destHub.lat, lng: destHub.lng },
    currentCoordinates: { lat: currentLocation.lat, lng: currentLocation.lng },
    originLocation,
    destinationLocation,
    currentLocation,
    supplierName: bp.supplier,
    isDemoSupplier: true,
    isDemo: true,
    datasetNamespace: INDIA_DEMO_NAMESPACE,
    isSimulatedGps: true,
    dispatchDate,
    estimatedDelivery,
    actualDelivery,
    status: bp.status,
    priority: bp.priority,
    delayRisk: bp.delayRisk,
    trackingHistory: history,
  };
}

export function generateIndianSeedShipments(): SeedShipmentRecord[] {
  return BLUEPRINTS.map(buildSeedRecord);
}

export const seedShipmentsData: SeedShipmentRecord[] = generateIndianSeedShipments();
