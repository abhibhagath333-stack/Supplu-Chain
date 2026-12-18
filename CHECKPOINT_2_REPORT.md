# CHAIN SIGHT — Checkpoint 2 Report (`Inventory Predictor`)

**Challenge:** Path 4 — *The Dunder Mifflin Supply Chain Disaster* (Checkpoint 2: Predict inventory shortages and recommend restocking)  
**Project Directory:** `chainsight/`  
**Dataset Scope:** India Logistics Network (`INDIA_DEMO_V1` namespace, IST `Asia/Kolkata`, INR `₹`, Fictional Demo Suppliers)

---

## 1. New Features Implemented

1. **Inventory Management Module (`/inventory-predictor` & `/api/inventory`):**
   - Full tracking of Indian paper SKUs across Indian warehouses with `currentStock`, `reservedStock`, `availableStock`, `incomingStock`, `minimumThreshold`, `safetyStock`, `averageDailyDemand`, `supplierLeadTimeDays`, `reviewPeriodDays`, `packSize`, and `unitCostInr`.
   - Consumption history tracking (`consumptionHistory[]`) with explicit `demandSource` (`demo_assumption` vs. `historical_consumption`).
   - Guarded stock adjustments (`consume`, `restock`, `reserve`, `release`) rejecting negative or over-available adjustments with HTTP `400`.
2. **Deterministic Inventory Shortage Prediction Engine (`inventoryEngine.ts`):**
   - Calculates `daysRemaining`, `leadTimeDemand`, `reorderPoint`, `forecastDemand`, `projectedStock`, `projectedStockAtLeadTime`, and `estimatedShortageDate`.
   - Classifies each SKU deterministically into `Healthy`, `Low Stock`, `At Risk`, `Critical`, or `Stockout Predicted` with human-readable `riskReasons[]`.
3. **Explainable Restock Recommendation Engine (`inventoryEngine.ts`):**
   - Calculates `targetStock`, pack-rounded `recommendedReorderQty`, `estimatedReorderCostInr`, `recommendedReorderDate`, and natural-language math `explanation`.
   - Supports configurable `reviewPeriodDays` (`7`, `14`, `21`, `30` days selector in UI / `?reviewPeriodDays=` API query).
4. **Shipment ↔ Inventory Closed-Loop Integration (`inventorySyncService.ts`):**
   - Links replenishment shipments (`shipmentType: 'replenishment'`, `targetInventoryProductId`, `targetWarehouse`, `inventoryReceived`) to `InventoryItem` and `ReplenishmentRecord`.
   - Updating, delaying, marking missing, or simulating a linked shipment automatically recalculates affected inventory predictions and emits real-time Socket.IO events (`inventory:updated`, `inventory:alert`).
   - Idempotent atomic warehouse receiving (`confirmReplenishmentReceipt`) adds delivered quantity to `currentStock` **exactly once** and rejects duplicate attempts with HTTP `409 DUPLICATE_RECEIPT`.
5. **Inventory Predictor UI (`InventoryPredictorPage.tsx`):**
   - 5 top KPI cards (`Total Products`, `Total Available Inventory`, `Products at Risk`, `Predicted Stockouts`, `Pending Replenishment Value`).
   - Pending Receipt Confirmation alert banner (`Confirm Receipt` action for `DM-IN-2004`).
   - Recharts visualizations: Stock vs. Reorder Point comparison chart and 7-day Projected Consumption curve.
   - Searchable, filterable, sortable Inventory Management Table, Shortage Prediction Panel, Restock Recommendations Panel, Stock Adjustment modal, Product Inspection modal, and one-click Replenishment Order dispatch.

---

## 2. Inventory Architecture

```text
Shipment Mutation / Simulator / Stock Adjust / Confirm Receipt
                         │
                         ▼
             inventorySyncService.ts
   (Fetches InventoryItem + Linked Shipments)
                         │
                         ▼
              inventoryEngine.ts
  - estimateDailyDemand()
  - evaluateInventoryItem() -> prediction & recommendation
                         │
          ┌──────────────┴──────────────┐
          ▼                             ▼
   REST JSON Response          trackingSocket.ts (Socket.IO)
  /api/inventory/*             inventory:updated / alert / received
```

---

## 3. Prediction Formulas

All calculations are deterministic and implemented in `chainsight/server/src/services/inventoryEngine.ts`:

- **Available Physical Stock:**
  $$\text{Available Stock} = \max(0, \text{Current Stock} - \text{Reserved Stock})$$
  *(Incoming shipments are tracked separately and never added to `availableStock` until physical receipt is confirmed.)*
- **Effective Daily Demand (`estimateDailyDemand`):**
  - If `consumptionHistory.length >= 3`: arithmetic mean of up to the last `14` consumption entries, rounded to 1 decimal place.
  - Otherwise: configured `averageDailyDemand`.
  - Records with seeded demand explicitly surface `DEMO ASSUMPTION` in `demandMethodology`.
- **Days Remaining:**
  $$\text{Days Remaining} = \frac{\text{Available Stock}}{\text{Effective Daily Demand}} \quad (\text{or } \text{null} \text{ if demand} = 0)$$
- **Lead Time Demand:**
  $$\text{Lead Time Demand} = \text{round}(\text{Effective Daily Demand} \times \text{Supplier Lead Time Days})$$
- **Reorder Point (ROP):**
  $$\text{Reorder Point} = \text{Lead Time Demand} + \text{Safety Stock}$$
- **Expected Incoming Stock:**
  $$\text{Expected Incoming Stock} = \text{Incoming Active Stock (Processing/Dispatched/In Transit/Delayed)} + \text{Delivered Pending Confirmation}$$
  *(Shipments with status `Missing` or `inventoryReceived: true` are excluded from `expectedIncomingStock`.)*
- **Projected Stock:**
  - Full horizon (`horizonDays = supplierLeadTimeDays + reviewPeriodDays`):
    $$\text{Projected Stock} = \text{Available Stock} + \text{Expected Incoming Stock} - \text{round}(\text{Effective Daily Demand} \times \text{Horizon Days})$$
  - Lead-time window:
    $$\text{Projected Stock at Lead Time} = \text{Available Stock} + \text{Expected Incoming Stock} - \text{Lead Time Demand}$$

---

## 4. Risk Classification Rules

Evaluated sequentially in `evaluateInventoryItem()`:

1. **`Stockout Predicted`:**
   - `availableStock <= 0`, **OR**
   - `effectiveDailyDemand > 0` and `daysRemaining <= supplierLeadTimeDays` without a `Delivered` pending receipt and (`incomingActiveStock === 0` or `daysUntilEarliestIncoming > daysRemaining`), **OR**
   - `projectedStockAtLeadTime < 0`.
2. **`Critical`:**
   - `availableStock <= safetyStock`, **OR**
   - `daysRemaining <= max(2, supplierLeadTimeDays * 0.6)`.
3. **`At Risk`:**
   - `availableStock <= reorderPoint`, **OR**
   - `hasDelayedReplenishment`, **OR**
   - `hasMissingReplenishment`, **OR**
   - `projectedStockAtLeadTime < safetyStock`.
4. **`Low Stock`:**
   - `availableStock <= max(minimumThreshold, round(reorderPoint * 1.4))`. *(Promoted to `At Risk` if `hasMissingReplenishment` is true.)*
5. **`Healthy`:**
   - All other items where available stock covers lead time, safety stock, and exceeds `reorderPoint` / low-stock thresholds.

---

## 5. Restocking Calculations

Implemented in `evaluateInventoryItem()`:

- **Target Stock:**
  $$\text{Target Stock} = \text{Lead Time Demand} + \text{round}(\text{Effective Daily Demand} \times \text{Review Period Days}) + \text{Safety Stock}$$
- **Raw Order Quantity:**
  $$\text{Raw Order Qty} = \max(0, \text{Target Stock} - \text{Available Stock} - \text{Expected Incoming Stock})$$
- **Pack-Size Rounding:**
  $$\text{Recommended Order Qty} = \lceil \text{Raw Order Qty} / \text{packSize} \rceil \times \text{packSize} \quad (\text{if } \text{Raw Order Qty} > 0 \text{ and } \text{needsReorder})$$
- **Estimated Reorder Cost (INR):**
  $$\text{Estimated Reorder Cost (INR)} = \text{round}(\text{Recommended Order Qty} \times \text{unitCostInr})$$
- **Recommended Order Date:** Today if `availableStock <= reorderPoint` or `daysRemaining <= supplierLeadTimeDays`; otherwise `now + (daysRemaining - supplierLeadTimeDays)` days.

---

## 6. Shipment–Inventory Integration Lifecycle

1. **Order / Dispatch:** `POST /api/inventory/replenishments` (or creating a replenishment shipment in `POST /api/shipments` with `targetInventoryProductId`) adds expected quantity to `incomingStock` / `projectedStock` without increasing `availableStock`.
2. **In-Transit Delays (`Delayed`):** `updateShipment`, `updateShipmentStatus`, and `simulationService.stepSimulation()` invoke `syncInventoryForShipment()`. Delayed shipments raise `hasDelayedReplenishment`, add delay reasons to `riskReasons`, and emit `inventory:alert`.
3. **Missing Shipments (`Missing`):** Missing shipments populate `missingExposureStock`, exclude the lost quantity from `expectedIncomingStock`, flag inventory exposure, and emit `inventory:alert`.
4. **Delivered Before Confirmation (`Delivered`, `inventoryReceived: false`):** Quantity moves into `deliveredPendingConfirmationStock` and displays a pending warehouse confirmation prompt; `currentStock` remains unchanged.
5. **Warehouse Receipt Confirmation (`POST /api/inventory/replenishments/confirm-receipt`):** Atomically marks `Shipment.inventoryReceived = true` (`findOneAndUpdate` filter `{ shipmentId, status: 'Delivered', inventoryReceived: { $ne: true } }`), marks `ReplenishmentRecord.confirmedOnce = true` (`status: 'Received'`), increments `InventoryItem.currentStock`, updates `lastRestockedDate`, and emits `inventory:received`. Repeat calls return HTTP `409 DUPLICATE_RECEIPT`.

---

## 7. Database Models & API Endpoints

### Database Models (`chainsight/server/src/models/`)
- `InventoryItem.ts`: `productId`, `productName`, `sku`, `productCategory`, `quantityUnit`, `warehouse`, `city`, `state`, `country`, `pinCode`, `currentStock`, `reservedStock`, `minimumThreshold`, `safetyStock`, `averageDailyDemand`, `demandSource`, `supplierName`, `isDemoSupplier`, `supplierLeadTimeDays`, `reviewPeriodDays`, `packSize`, `unitCostInr`, `lastRestockedDate`, `expectedNextReplenishmentDate`, `consumptionHistory[]`, `isDemo`, `datasetNamespace`.
- `ReplenishmentRecord.ts`: `replenishmentId`, `inventoryProductId`, `sku`, `warehouse`, `shipmentId`, `supplierName`, `orderedQuantity`, `quantityUnit`, `estimatedCostInr`, `status` (`Requested`, `In Transit`, `Delayed`, `Missing`, `Delivered Pending Confirmation`, `Received`), `expectedArrivalDate`, `receivedAt`, `receivedBy`, `confirmedOnce`, `isDemo`, `datasetNamespace`.
- `Shipment.ts` (extended): added `shipmentType` (`customer` | `replenishment`), `targetInventoryProductId`, `targetWarehouse`, `inventoryReceived`.

### REST Endpoints (`chainsight/server/src/routes/inventoryRoutes.ts`)
- `GET /api/inventory/overview`
- `GET /api/inventory`
- `GET /api/inventory/:id`
- `POST /api/inventory`
- `PATCH /api/inventory/:id`
- `POST /api/inventory/:id/adjust`
- `GET /api/inventory/replenishments`
- `POST /api/inventory/replenishments`
- `POST /api/inventory/replenishments/confirm-receipt`

---

## 8. India Demo Dataset Details (`seedInventory.ts`)

- **12 Indian Inventory SKUs (`INV-BLR-A4-01` .. `INV-COI-KR-12`)** across Bengaluru, Mumbai, Pune, New Delhi, Hyderabad, Chennai, Kochi, Ahmedabad, Kolkata, Nagpur, Jaipur, and Coimbatore warehouses.
- **Distribution Across Risk Categories (verified live from Atlas):**
  - `Healthy`: `4`
  - `Low Stock`: `2`
  - `At Risk`: `2`
  - `Critical`: `2`
  - `Stockout Predicted`: `2`
- **5 Linked Demo Replenishment Shipments (`DM-IN-2001` .. `DM-IN-2005`):**
  - `DM-IN-2001` -> Jaipur Bond Paper (`In Transit`)
  - `DM-IN-2002` -> Chennai Bond Paper (`Delayed`)
  - `DM-IN-2003` -> Kolkata A4 Copier Paper (`Missing`)
  - `DM-IN-2004` -> Kochi Thermal Paper Rolls (`Delivered`, `inventoryReceived: false` pending confirmation)
  - `DM-IN-2005` -> Pune Kraft Paper (`In Transit`)
- **Fictional Demo Suppliers:** Bharat Paper Traders, Deccan Paper Mills, Southern Office Supplies, Western Paper Distributors, Eastern Paper Solutions, National Stationery Suppliers (`isDemoSupplier: true`).

---

## 9. Tests Actually Executed & Results

| Check | Command | Scope & Method | Observed Result |
| --- | --- | --- | --- |
| Automated Backend & Integration Suite | `cd chainsight/server; npm test` | `tsx --test` across `shipments.api.test.ts`, `realtime.socket.test.ts`, `intelligence.test.ts`, `india.dataset.test.ts`, `inventory.test.ts` using `mongodb-memory-server` & `socket.io-client` | **30/30 tests passed across 6 suites** (`0` failed, `3.28s`). Explicitly covers TEST 1–TEST 9 (Healthy, Low Stock, Shortage Prediction, INR Restock Math, Incoming vs. Available Stock, Delayed Shipment + Socket Alert, Missing Exposure, Once-Only Receipt + `409 DUPLICATE_RECEIPT`, Negative Adjustment Rejection, Persistence across DB reconnect) and Checkpoint 1 regression. |
| Backend TypeScript Build | `cd chainsight/server; npm run build` | `tsc` compilation | **Exited 0** (`0` errors). |
| Frontend TypeScript + Vite Build | `cd chainsight/client; npm run build` | `tsc -b && vite build` | **Exited 0** (`2155` modules transformed). |
| Live MongoDB Atlas Seeding | `cd chainsight/server; npm run seed -- --refresh-demo` | Idempotent seed against configured MongoDB Atlas cluster (`chainsight` database) | **Exited 0**: `shipmentsInserted=5, inventoryInserted=12, replenishmentsInserted=5, removedLegacyUS=0, preservedUserRecords=0`. |
| Live Server Endpoint Probe | `Invoke-RestMethod http://localhost:5000/api/health` & `/api/inventory/overview` | Live Express + Atlas + Socket.IO server | Returned HTTP `200`, `database.connected: true`, `socketIO.status: "active"`, `totalProducts: 12`, `totalAvailableInventory: 34496`, `productsAtRisk: 8`, `predictedStockouts: 2`, `pendingReplenishmentValueInr: 1116000`, `pendingReceipts` containing `DM-IN-2004`. |

---

## 10. Remaining Limitations

1. **Synthetic Demo Forecasts:** Seeded `consumptionHistory` entries and `averageDailyDemand` values are explicitly tagged `demo_assumption` (`DEMO ASSUMPTION`) and do not come from real enterprise ERP sales history.
2. **Simple Moving-Mean Forecasting:** Demand estimation uses a moving arithmetic mean of up to 14 consumption entries rather than seasonal/trend decomposition (ARIMA/Prophet), which can be added later without changing the API contract.
3. **Interactive Browser QA Interrupted by User Takeover:** An automated headless browser check on `http://localhost:5173/inventory-predictor` was started and stopped immediately via browser takeover before DOM/UI inspection completed. TypeScript compilation (`tsc -b`), Vite bundling (`vite build`), HTTP `200` on `http://localhost:5173`, and live backend JSON verification completed instead.
