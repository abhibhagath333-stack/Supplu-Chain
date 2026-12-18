import type { ConsumptionEntry, DemandSource } from '../models/InventoryItem.js';
import type { QuantityUnit } from '../models/Shipment.js';
import type { ReplenishmentStatus } from '../models/ReplenishmentRecord.js';
import {
  INDIAN_CITY_HUBS,
  calculateRoadDistanceKm,
  interpolateIndianRoute,
  toGeoLocationDetail,
} from './indiaCities.js';
import { INDIA_DEMO_NAMESPACE, type SeedShipmentRecord } from './seedShipments.js';

export interface SeedInventoryRecord {
  productId: string;
  productName: string;
  sku: string;
  productCategory: string;
  quantityUnit: QuantityUnit;
  warehouse: string;
  city: string;
  state: string;
  country: string;
  pinCode: string;
  currentStock: number;
  reservedStock: number;
  minimumThreshold: number;
  safetyStock: number;
  averageDailyDemand: number;
  demandSource: DemandSource;
  supplierName: string;
  isDemoSupplier: boolean;
  supplierLeadTimeDays: number;
  reviewPeriodDays: number;
  packSize: number;
  unitCostInr: number;
  lastRestockedDate: Date;
  expectedNextReplenishmentDate: Date | null;
  consumptionHistory: ConsumptionEntry[];
  isDemo: boolean;
  datasetNamespace: string;
}

export interface SeedReplenishmentLink {
  replenishmentId: string;
  inventoryProductId: string;
  sku: string;
  warehouse: string;
  shipment: SeedShipmentRecord;
  replenishmentStatus: ReplenishmentStatus;
}

function buildConsumptionHistory(dailyMean: number, days = 7): ConsumptionEntry[] {
  const now = Date.now();
  const offsets = [-0.1, 0.05, -0.04, 0.08, -0.05, 0.03, 0.04];
  return Array.from({ length: days }, (_, idx) => {
    const factor = 1 + offsets[idx % offsets.length];
    return {
      date: new Date(now - (days - idx) * 86400000),
      quantityUsed: Math.max(1, Math.round(dailyMean * factor)),
      notes: 'Demo historical daily paper dispatch consumption',
      source: 'demo_seed' as const,
    };
  });
}

export function generateIndianSeedInventory(): {
  inventoryItems: SeedInventoryRecord[];
  replenishmentShipments: SeedShipmentRecord[];
  replenishmentRecords: Array<{
    replenishmentId: string;
    inventoryProductId: string;
    sku: string;
    warehouse: string;
    shipmentId: string;
    supplierName: string;
    orderedQuantity: number;
    quantityUnit: QuantityUnit;
    estimatedCostInr: number;
    status: ReplenishmentStatus;
    expectedArrivalDate: Date;
    receivedAt: null;
    receivedBy: null;
    confirmedOnce: boolean;
    notes: string;
    isDemo: boolean;
    datasetNamespace: string;
  }>;
} {
  const now = Date.now();
  const daysOffset = (days: number) => new Date(now + days * 86400000);

  // 12 Indian inventory items spanning Healthy, Low Stock, At Risk, Critical, Stockout Predicted
  const inventoryItems: SeedInventoryRecord[] = [
    // 1. Healthy (Bengaluru)
    {
      productId: 'INV-BLR-A4-01',
      productName: 'A4 Copier Paper — 75 GSM (500 Sheets/Ream)',
      sku: 'DM-A4-75-BLR',
      productCategory: 'A4 Copier Paper',
      quantityUnit: 'Reams',
      warehouse: 'Bengaluru Electronic City Depot',
      city: 'Bengaluru',
      state: 'Karnataka',
      country: 'India',
      pinCode: '560001',
      currentStock: 4200,
      reservedStock: 400,
      minimumThreshold: 1200,
      safetyStock: 600,
      averageDailyDemand: 120,
      demandSource: 'demo_assumption',
      supplierName: 'Southern Office Supplies',
      isDemoSupplier: true,
      supplierLeadTimeDays: 4,
      reviewPeriodDays: 14,
      packSize: 100,
      unitCostInr: 240,
      lastRestockedDate: daysOffset(-6),
      expectedNextReplenishmentDate: null,
      consumptionHistory: buildConsumptionHistory(120),
      isDemo: true,
      datasetNamespace: INDIA_DEMO_NAMESPACE,
    },
    // 2. Healthy (Mumbai)
    {
      productId: 'INV-MUM-PO-02',
      productName: 'Premium Office Paper — 90 GSM Bright White',
      sku: 'DM-PO-90-MUM',
      productCategory: 'Premium Office Paper',
      quantityUnit: 'Boxes',
      warehouse: 'Mumbai Bhiwandi Logistics Park',
      city: 'Mumbai',
      state: 'Maharashtra',
      country: 'India',
      pinCode: '400001',
      currentStock: 980,
      reservedStock: 80,
      minimumThreshold: 280,
      safetyStock: 140,
      averageDailyDemand: 28,
      demandSource: 'demo_assumption',
      supplierName: 'Western Paper Distributors',
      isDemoSupplier: true,
      supplierLeadTimeDays: 3,
      reviewPeriodDays: 14,
      packSize: 20,
      unitCostInr: 1300,
      lastRestockedDate: daysOffset(-5),
      expectedNextReplenishmentDate: null,
      consumptionHistory: buildConsumptionHistory(28),
      isDemo: true,
      datasetNamespace: INDIA_DEMO_NAMESPACE,
    },
    // 3. Healthy with incoming replenishment (Pune)
    {
      productId: 'INV-PUN-KR-03',
      productName: 'Kraft Paper — 150 GSM Packaging Roll',
      sku: 'DM-KR-150-PUN',
      productCategory: 'Kraft Paper',
      quantityUnit: 'Kilograms',
      warehouse: 'Pune Chakan Industrial Hub',
      city: 'Pune',
      state: 'Maharashtra',
      country: 'India',
      pinCode: '411001',
      currentStock: 12000,
      reservedStock: 1500,
      minimumThreshold: 4000,
      safetyStock: 2000,
      averageDailyDemand: 400,
      demandSource: 'demo_assumption',
      supplierName: 'Deccan Paper Mills',
      isDemoSupplier: true,
      supplierLeadTimeDays: 4,
      reviewPeriodDays: 14,
      packSize: 500,
      unitCostInr: 55,
      lastRestockedDate: daysOffset(-9),
      expectedNextReplenishmentDate: daysOffset(1.5),
      consumptionHistory: buildConsumptionHistory(400),
      isDemo: true,
      datasetNamespace: INDIA_DEMO_NAMESPACE,
    },
    // 4. Low Stock (New Delhi) — approaching ROP (~1660)
    {
      productId: 'INV-DEL-NB-04',
      productName: 'Notebook Paper — Ruled 58 GSM Jumbo Reels',
      sku: 'DM-NB-58-DEL',
      productCategory: 'Notebook Paper',
      quantityUnit: 'Tonnes',
      warehouse: 'New Delhi Okhla Paper Terminal',
      city: 'New Delhi',
      state: 'Delhi',
      country: 'India',
      pinCode: '110001',
      currentStock: 42,
      reservedStock: 6,
      minimumThreshold: 38,
      safetyStock: 12,
      averageDailyDemand: 3,
      demandSource: 'demo_assumption',
      supplierName: 'National Stationery Suppliers',
      isDemoSupplier: true,
      supplierLeadTimeDays: 5,
      reviewPeriodDays: 14,
      packSize: 2,
      unitCostInr: 48000,
      lastRestockedDate: daysOffset(-12),
      expectedNextReplenishmentDate: null,
      consumptionHistory: buildConsumptionHistory(3),
      isDemo: true,
      datasetNamespace: INDIA_DEMO_NAMESPACE,
    },
    // 5. Low Stock (Ahmedabad)
    {
      productId: 'INV-AMD-A3-05',
      productName: 'A3 Printing Paper — 100 GSM High Brightness',
      sku: 'DM-A3-100-AMD',
      productCategory: 'A3 Printing Paper',
      quantityUnit: 'Boxes',
      warehouse: 'Ahmedabad Sanand Freight Depot',
      city: 'Ahmedabad',
      state: 'Gujarat',
      country: 'India',
      pinCode: '380001',
      currentStock: 390,
      reservedStock: 40,
      minimumThreshold: 360,
      safetyStock: 120,
      averageDailyDemand: 35,
      demandSource: 'demo_assumption',
      supplierName: 'Western Paper Distributors',
      isDemoSupplier: true,
      supplierLeadTimeDays: 4,
      reviewPeriodDays: 14,
      packSize: 25,
      unitCostInr: 1300,
      lastRestockedDate: daysOffset(-10),
      expectedNextReplenishmentDate: null,
      consumptionHistory: buildConsumptionHistory(35),
      isDemo: true,
      datasetNamespace: INDIA_DEMO_NAMESPACE,
    },
    // 6. At Risk — Delayed replenishment shipment DM-IN-2002 (Chennai)
    {
      productId: 'INV-CHE-BP-06',
      productName: 'Bond Paper — 100 GSM Legal Watermarked',
      sku: 'DM-BP-100-CHE',
      productCategory: 'Bond Paper',
      quantityUnit: 'Reams',
      warehouse: 'Chennai Sriperumbudur Depot',
      city: 'Chennai',
      state: 'Tamil Nadu',
      country: 'India',
      pinCode: '600001',
      currentStock: 920,
      reservedStock: 120,
      minimumThreshold: 700,
      safetyStock: 350,
      averageDailyDemand: 95,
      demandSource: 'demo_assumption',
      supplierName: 'Bharat Paper Traders',
      isDemoSupplier: true,
      supplierLeadTimeDays: 5,
      reviewPeriodDays: 14,
      packSize: 50,
      unitCostInr: 400,
      lastRestockedDate: daysOffset(-14),
      expectedNextReplenishmentDate: daysOffset(4.5),
      consumptionHistory: buildConsumptionHistory(95),
      isDemo: true,
      datasetNamespace: INDIA_DEMO_NAMESPACE,
    },
    // 7. At Risk — Delivered shipment DM-IN-2004 pending warehouse confirmation (Kochi)
    {
      productId: 'INV-KOC-TH-07',
      productName: 'Thermal Paper Rolls — 80mm POS Billing Pack',
      sku: 'DM-TH-80-KOC',
      productCategory: 'Thermal Paper Rolls',
      quantityUnit: 'Boxes',
      warehouse: 'Kochi Kalamassery Logistics Center',
      city: 'Kochi',
      state: 'Kerala',
      country: 'India',
      pinCode: '682001',
      currentStock: 210,
      reservedStock: 30,
      minimumThreshold: 220,
      safetyStock: 100,
      averageDailyDemand: 32,
      demandSource: 'demo_assumption',
      supplierName: 'Southern Office Supplies',
      isDemoSupplier: true,
      supplierLeadTimeDays: 4,
      reviewPeriodDays: 14,
      packSize: 25,
      unitCostInr: 550,
      lastRestockedDate: daysOffset(-11),
      expectedNextReplenishmentDate: null,
      consumptionHistory: buildConsumptionHistory(32),
      isDemo: true,
      datasetNamespace: INDIA_DEMO_NAMESPACE,
    },
    // 8. Critical (Hyderabad) — available <= safetyStock
    {
      productId: 'INV-HYD-RC-08',
      productName: 'Recycled Paper — 75 GSM Institutional Pack',
      sku: 'DM-RC-75-HYD',
      productCategory: 'Recycled Paper',
      quantityUnit: 'Reams',
      warehouse: 'Hyderabad Shamshabad Cargo Hub',
      city: 'Hyderabad',
      state: 'Telangana',
      country: 'India',
      pinCode: '500001',
      currentStock: 720,
      reservedStock: 120,
      minimumThreshold: 1100,
      safetyStock: 650,
      averageDailyDemand: 100,
      demandSource: 'demo_assumption',
      supplierName: 'Deccan Paper Mills',
      isDemoSupplier: true,
      supplierLeadTimeDays: 5,
      reviewPeriodDays: 14,
      packSize: 100,
      unitCostInr: 220,
      lastRestockedDate: daysOffset(-18),
      expectedNextReplenishmentDate: null,
      consumptionHistory: buildConsumptionHistory(100),
      isDemo: true,
      datasetNamespace: INDIA_DEMO_NAMESPACE,
    },
    // 9. Critical — Missing replenishment shipment DM-IN-2003 (Kolkata)
    {
      productId: 'INV-KOL-A4-09',
      productName: 'A4 Copier Paper — 80 GSM Govt Tender Lot',
      sku: 'DM-A4-80-KOL',
      productCategory: 'A4 Copier Paper',
      quantityUnit: 'Reams',
      warehouse: 'Kolkata Dankuni Freight Park',
      city: 'Kolkata',
      state: 'West Bengal',
      country: 'India',
      pinCode: '700001',
      currentStock: 680,
      reservedStock: 180,
      minimumThreshold: 1100,
      safetyStock: 520,
      averageDailyDemand: 140,
      demandSource: 'demo_assumption',
      supplierName: 'Eastern Paper Solutions',
      isDemoSupplier: true,
      supplierLeadTimeDays: 5,
      reviewPeriodDays: 14,
      packSize: 100,
      unitCostInr: 270,
      lastRestockedDate: daysOffset(-19),
      expectedNextReplenishmentDate: null,
      consumptionHistory: buildConsumptionHistory(140),
      isDemo: true,
      datasetNamespace: INDIA_DEMO_NAMESPACE,
    },
    // 10. Stockout Predicted (Nagpur) — daysRemaining < leadTimeDays & no incoming
    {
      productId: 'INV-NAG-A3-10',
      productName: 'A3 Printing Paper — 130 GSM Gloss Print',
      sku: 'DM-A3-130-NAG',
      productCategory: 'A3 Printing Paper',
      quantityUnit: 'Boxes',
      warehouse: 'Nagpur MIHAN Central Terminal',
      city: 'Nagpur',
      state: 'Maharashtra',
      country: 'India',
      pinCode: '440001',
      currentStock: 95,
      reservedStock: 25,
      minimumThreshold: 260,
      safetyStock: 110,
      averageDailyDemand: 35,
      demandSource: 'demo_assumption',
      supplierName: 'Bharat Paper Traders',
      isDemoSupplier: true,
      supplierLeadTimeDays: 6,
      reviewPeriodDays: 14,
      packSize: 25,
      unitCostInr: 1450,
      lastRestockedDate: daysOffset(-21),
      expectedNextReplenishmentDate: null,
      consumptionHistory: buildConsumptionHistory(35),
      isDemo: true,
      datasetNamespace: INDIA_DEMO_NAMESPACE,
    },
    // 11. Stockout Predicted (Jaipur) — incoming In Transit DM-IN-2001 helps, but demand still high
    {
      productId: 'INV-JAI-BP-11',
      productName: 'Bond Paper — 90 GSM Corporate Letterhead',
      sku: 'DM-BP-90-JAI',
      productCategory: 'Bond Paper',
      quantityUnit: 'Reams',
      warehouse: 'Jaipur Sitapura Industrial Depot',
      city: 'Jaipur',
      state: 'Rajasthan',
      country: 'India',
      pinCode: '302001',
      currentStock: 340,
      reservedStock: 80,
      minimumThreshold: 750,
      safetyStock: 320,
      averageDailyDemand: 95,
      demandSource: 'demo_assumption',
      supplierName: 'National Stationery Suppliers',
      isDemoSupplier: true,
      supplierLeadTimeDays: 5,
      reviewPeriodDays: 14,
      packSize: 50,
      unitCostInr: 380,
      lastRestockedDate: daysOffset(-17),
      expectedNextReplenishmentDate: daysOffset(2),
      consumptionHistory: buildConsumptionHistory(95),
      isDemo: true,
      datasetNamespace: INDIA_DEMO_NAMESPACE,
    },
    // 12. Healthy (Coimbatore)
    {
      productId: 'INV-COI-KR-12',
      productName: 'Kraft Paper — 120 GSM Corrugated Liner',
      sku: 'DM-KR-120-COI',
      productCategory: 'Kraft Paper',
      quantityUnit: 'Kilograms',
      warehouse: 'Coimbatore Neelambur Paper Hub',
      city: 'Coimbatore',
      state: 'Tamil Nadu',
      country: 'India',
      pinCode: '641001',
      currentStock: 18500,
      reservedStock: 2000,
      minimumThreshold: 5000,
      safetyStock: 2500,
      averageDailyDemand: 550,
      demandSource: 'demo_assumption',
      supplierName: 'Southern Office Supplies',
      isDemoSupplier: true,
      supplierLeadTimeDays: 3,
      reviewPeriodDays: 14,
      packSize: 500,
      unitCostInr: 55,
      lastRestockedDate: daysOffset(-4),
      expectedNextReplenishmentDate: null,
      consumptionHistory: buildConsumptionHistory(550),
      isDemo: true,
      datasetNamespace: INDIA_DEMO_NAMESPACE,
    },
  ];

  // Linked Indian Replenishment Shipments demonstrating:
  // DM-IN-2001: In Transit (incoming stock improves projection without inflating physical stock)
  // DM-IN-2002: Delayed (shifts expected replenishment & raises At Risk alert)
  // DM-IN-2003: Missing (triggers exposure warning & excludes from reliable incoming)
  // DM-IN-2004: Delivered pending confirmation (awaiting warehouse receipt step!)
  const mumbai = INDIAN_CITY_HUBS.mumbai;
  const pune = INDIAN_CITY_HUBS.pune;
  const bengaluru = INDIAN_CITY_HUBS.bengaluru;
  const chennai = INDIAN_CITY_HUBS.chennai;
  const delhi = INDIAN_CITY_HUBS.delhi;
  const jaipur = INDIAN_CITY_HUBS.jaipur;
  const kolkata = INDIAN_CITY_HUBS.kolkata;
  const kochi = INDIAN_CITY_HUBS.kochi;
  const coimbatore = INDIAN_CITY_HUBS.coimbatore;

  const links: SeedReplenishmentLink[] = [
    {
      replenishmentId: 'REP-DM-IN-2001',
      inventoryProductId: 'INV-JAI-BP-11',
      sku: 'DM-BP-90-JAI',
      warehouse: 'Jaipur Sitapura Industrial Depot',
      replenishmentStatus: 'In Transit',
      shipment: {
        shipmentId: 'DM-IN-2001',
        productName: 'Bond Paper — 90 GSM Corporate Letterhead',
        productCategory: 'Bond Paper',
        quantity: 1200,
        quantityUnit: 'Reams',
        estimatedValueInr: 456000,
        distanceKm: calculateRoadDistanceKm(delhi, jaipur),
        origin: delhi.label,
        destination: jaipur.label,
        originCoordinates: { lat: delhi.lat, lng: delhi.lng },
        destinationCoordinates: { lat: jaipur.lat, lng: jaipur.lng },
        currentCoordinates: {
          lat: interpolateIndianRoute(delhi, jaipur, 0.55).lat,
          lng: interpolateIndianRoute(delhi, jaipur, 0.55).lng,
        },
        originLocation: toGeoLocationDetail(delhi),
        destinationLocation: toGeoLocationDetail(jaipur),
        currentLocation: interpolateIndianRoute(delhi, jaipur, 0.55),
        supplierName: 'National Stationery Suppliers',
        isDemoSupplier: true,
        isDemo: true,
        datasetNamespace: INDIA_DEMO_NAMESPACE,
        isSimulatedGps: true,
        dispatchDate: daysOffset(-0.4),
        estimatedDelivery: daysOffset(2),
        actualDelivery: null,
        status: 'In Transit',
        priority: 'High',
        delayRisk: 'Low',
        trackingHistory: [
          {
            status: 'Processing',
            location: delhi.label,
            coordinates: { lat: delhi.lat, lng: delhi.lng },
            timestamp: daysOffset(-0.5),
            notes: 'Replenishment order queued for Jaipur Sitapura Depot.',
          },
          {
            status: 'Dispatched',
            location: delhi.label,
            coordinates: { lat: delhi.lat, lng: delhi.lng },
            timestamp: daysOffset(-0.4),
            notes: 'Replenishment dispatched on NH-48.',
          },
          {
            status: 'In Transit',
            location: 'Behror, Rajasthan — NH-48 Corridor',
            coordinates: {
              lat: interpolateIndianRoute(delhi, jaipur, 0.55).lat,
              lng: interpolateIndianRoute(delhi, jaipur, 0.55).lng,
            },
            timestamp: daysOffset(-0.08),
            notes: 'Incoming replenishment progressing on schedule.',
          },
        ],
      },
    },
    {
      replenishmentId: 'REP-DM-IN-2002',
      inventoryProductId: 'INV-CHE-BP-06',
      sku: 'DM-BP-100-CHE',
      warehouse: 'Chennai Sriperumbudur Depot',
      replenishmentStatus: 'Delayed',
      shipment: {
        shipmentId: 'DM-IN-2002',
        productName: 'Bond Paper — 100 GSM Legal Watermarked',
        productCategory: 'Bond Paper',
        quantity: 1100,
        quantityUnit: 'Reams',
        estimatedValueInr: 440000,
        distanceKm: calculateRoadDistanceKm(bengaluru, chennai),
        origin: bengaluru.label,
        destination: chennai.label,
        originCoordinates: { lat: bengaluru.lat, lng: bengaluru.lng },
        destinationCoordinates: { lat: chennai.lat, lng: chennai.lng },
        currentCoordinates: {
          lat: interpolateIndianRoute(bengaluru, chennai, 0.48).lat,
          lng: interpolateIndianRoute(bengaluru, chennai, 0.48).lng,
        },
        originLocation: toGeoLocationDetail(bengaluru),
        destinationLocation: toGeoLocationDetail(chennai),
        currentLocation: interpolateIndianRoute(bengaluru, chennai, 0.48),
        supplierName: 'Bharat Paper Traders',
        isDemoSupplier: true,
        isDemo: true,
        datasetNamespace: INDIA_DEMO_NAMESPACE,
        isSimulatedGps: true,
        dispatchDate: daysOffset(-1),
        estimatedDelivery: daysOffset(4.5),
        actualDelivery: null,
        status: 'Delayed',
        priority: 'High',
        delayRisk: 'High',
        trackingHistory: [
          {
            status: 'Dispatched',
            location: bengaluru.label,
            coordinates: { lat: bengaluru.lat, lng: bengaluru.lng },
            timestamp: daysOffset(-1),
            notes: 'Replenishment dispatched for Chennai Sriperumbudur Depot.',
          },
          {
            status: 'Delayed',
            location: 'Ranipet, Tamil Nadu — NH-48 Toll Hold',
            coordinates: {
              lat: interpolateIndianRoute(bengaluru, chennai, 0.48).lat,
              lng: interpolateIndianRoute(bengaluru, chennai, 0.48).lng,
            },
            timestamp: daysOffset(-0.15),
            notes: 'Delayed at inter-state checkpost; arrival shifted.',
          },
        ],
      },
    },
    {
      replenishmentId: 'REP-DM-IN-2003',
      inventoryProductId: 'INV-KOL-A4-09',
      sku: 'DM-A4-80-KOL',
      warehouse: 'Kolkata Dankuni Freight Park',
      replenishmentStatus: 'Missing',
      shipment: {
        shipmentId: 'DM-IN-2003',
        productName: 'A4 Copier Paper — 80 GSM Govt Tender Lot',
        productCategory: 'A4 Copier Paper',
        quantity: 1600,
        quantityUnit: 'Reams',
        estimatedValueInr: 432000,
        distanceKm: calculateRoadDistanceKm(INDIAN_CITY_HUBS.patna, kolkata),
        origin: INDIAN_CITY_HUBS.patna.label,
        destination: kolkata.label,
        originCoordinates: {
          lat: INDIAN_CITY_HUBS.patna.lat,
          lng: INDIAN_CITY_HUBS.patna.lng,
        },
        destinationCoordinates: { lat: kolkata.lat, lng: kolkata.lng },
        currentCoordinates: {
          lat: interpolateIndianRoute(INDIAN_CITY_HUBS.patna, kolkata, 0.52).lat,
          lng: interpolateIndianRoute(INDIAN_CITY_HUBS.patna, kolkata, 0.52).lng,
        },
        originLocation: toGeoLocationDetail(INDIAN_CITY_HUBS.patna),
        destinationLocation: toGeoLocationDetail(kolkata),
        currentLocation: interpolateIndianRoute(INDIAN_CITY_HUBS.patna, kolkata, 0.52),
        supplierName: 'Eastern Paper Solutions',
        isDemoSupplier: true,
        isDemo: true,
        datasetNamespace: INDIA_DEMO_NAMESPACE,
        isSimulatedGps: true,
        dispatchDate: daysOffset(-1.5),
        estimatedDelivery: daysOffset(-0.2),
        actualDelivery: null,
        status: 'Missing',
        priority: 'Critical',
        delayRisk: 'High',
        trackingHistory: [
          {
            status: 'Dispatched',
            location: INDIAN_CITY_HUBS.patna.label,
            coordinates: {
              lat: INDIAN_CITY_HUBS.patna.lat,
              lng: INDIAN_CITY_HUBS.patna.lng,
            },
            timestamp: daysOffset(-1.5),
            notes: 'Replenishment dispatched toward Kolkata Dankuni Freight Park.',
          },
          {
            status: 'Missing',
            location: 'Asansol, West Bengal — NH-19 Signal Blackout',
            coordinates: {
              lat: interpolateIndianRoute(INDIAN_CITY_HUBS.patna, kolkata, 0.52).lat,
              lng: interpolateIndianRoute(INDIAN_CITY_HUBS.patna, kolkata, 0.52).lng,
            },
            timestamp: daysOffset(-0.25),
            notes: 'GPS transponder offline; inventory exposure alert raised.',
          },
        ],
      },
    },
    {
      replenishmentId: 'REP-DM-IN-2004',
      inventoryProductId: 'INV-KOC-TH-07',
      sku: 'DM-TH-80-KOC',
      warehouse: 'Kochi Kalamassery Logistics Center',
      replenishmentStatus: 'Delivered Pending Confirmation',
      shipment: {
        shipmentId: 'DM-IN-2004',
        productName: 'Thermal Paper Rolls — 80mm POS Billing Pack',
        productCategory: 'Thermal Paper Rolls',
        quantity: 450,
        quantityUnit: 'Boxes',
        estimatedValueInr: 247500,
        distanceKm: calculateRoadDistanceKm(coimbatore, kochi),
        origin: coimbatore.label,
        destination: kochi.label,
        originCoordinates: { lat: coimbatore.lat, lng: coimbatore.lng },
        destinationCoordinates: { lat: kochi.lat, lng: kochi.lng },
        currentCoordinates: { lat: kochi.lat, lng: kochi.lng },
        originLocation: toGeoLocationDetail(coimbatore),
        destinationLocation: toGeoLocationDetail(kochi),
        currentLocation: toGeoLocationDetail(kochi),
        supplierName: 'Southern Office Supplies',
        isDemoSupplier: true,
        isDemo: true,
        datasetNamespace: INDIA_DEMO_NAMESPACE,
        isSimulatedGps: true,
        dispatchDate: daysOffset(-1),
        estimatedDelivery: daysOffset(-0.1),
        actualDelivery: daysOffset(-0.15),
        status: 'Delivered',
        priority: 'High',
        delayRisk: 'Low',
        trackingHistory: [
          {
            status: 'Dispatched',
            location: coimbatore.label,
            coordinates: { lat: coimbatore.lat, lng: coimbatore.lng },
            timestamp: daysOffset(-1),
            notes: 'Dispatched for Kochi Kalamassery Logistics Center.',
          },
          {
            status: 'Delivered',
            location: 'Kochi Kalamassery Logistics Center — Gate Bay',
            coordinates: { lat: kochi.lat, lng: kochi.lng },
            timestamp: daysOffset(-0.15),
            notes: 'Delivered at dock; awaiting warehouse receiving confirmation.',
          },
        ],
      },
    },
    // Active replenishment for Pune Kraft Paper so Pune shows healthy incoming pipeline
    {
      replenishmentId: 'REP-DM-IN-2005',
      inventoryProductId: 'INV-PUN-KR-03',
      sku: 'DM-KR-150-PUN',
      warehouse: 'Pune Chakan Industrial Hub',
      replenishmentStatus: 'In Transit',
      shipment: {
        shipmentId: 'DM-IN-2005',
        productName: 'Kraft Paper — 150 GSM Packaging Roll',
        productCategory: 'Kraft Paper',
        quantity: 4000,
        quantityUnit: 'Kilograms',
        estimatedValueInr: 220000,
        distanceKm: calculateRoadDistanceKm(mumbai, pune),
        origin: mumbai.label,
        destination: pune.label,
        originCoordinates: { lat: mumbai.lat, lng: mumbai.lng },
        destinationCoordinates: { lat: pune.lat, lng: pune.lng },
        currentCoordinates: {
          lat: interpolateIndianRoute(mumbai, pune, 0.6).lat,
          lng: interpolateIndianRoute(mumbai, pune, 0.6).lng,
        },
        originLocation: toGeoLocationDetail(mumbai),
        destinationLocation: toGeoLocationDetail(pune),
        currentLocation: interpolateIndianRoute(mumbai, pune, 0.6),
        supplierName: 'Deccan Paper Mills',
        isDemoSupplier: true,
        isDemo: true,
        datasetNamespace: INDIA_DEMO_NAMESPACE,
        isSimulatedGps: true,
        dispatchDate: daysOffset(-0.2),
        estimatedDelivery: daysOffset(1.5),
        actualDelivery: null,
        status: 'In Transit',
        priority: 'Medium',
        delayRisk: 'Low',
        trackingHistory: [
          {
            status: 'Dispatched',
            location: mumbai.label,
            coordinates: { lat: mumbai.lat, lng: mumbai.lng },
            timestamp: daysOffset(-0.2),
            notes: 'Scheduled Pune Chakan replenishment.',
          },
          {
            status: 'In Transit',
            location: 'Lonavala, Maharashtra — Mumbai-Pune Expressway',
            coordinates: {
              lat: interpolateIndianRoute(mumbai, pune, 0.6).lat,
              lng: interpolateIndianRoute(mumbai, pune, 0.6).lng,
            },
            timestamp: daysOffset(-0.05),
            notes: 'En route on schedule.',
          },
        ],
      },
    },
  ];

  const replenishmentShipments = links.map((l) => ({
    ...l.shipment,
    shipmentType: 'replenishment' as const,
    targetInventoryProductId: l.inventoryProductId,
    targetWarehouse: l.warehouse,
    inventoryReceived: false,
  }));

  const replenishmentRecords = links.map((l) => ({
    replenishmentId: l.replenishmentId,
    inventoryProductId: l.inventoryProductId,
    sku: l.sku,
    warehouse: l.warehouse,
    shipmentId: l.shipment.shipmentId,
    supplierName: l.shipment.supplierName,
    orderedQuantity: l.shipment.quantity,
    quantityUnit: l.shipment.quantityUnit,
    estimatedCostInr: l.shipment.estimatedValueInr,
    status: l.replenishmentStatus,
    expectedArrivalDate: l.shipment.estimatedDelivery,
    receivedAt: null,
    receivedBy: null,
    confirmedOnce: false,
    notes: `Demo linked replenishment shipment (${l.replenishmentStatus})`,
    isDemo: true,
    datasetNamespace: INDIA_DEMO_NAMESPACE,
  }));

  return {
    inventoryItems,
    replenishmentShipments,
    replenishmentRecords,
  };
}
