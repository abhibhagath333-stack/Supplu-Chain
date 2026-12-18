# CHAIN SIGHT — India Dataset & Localization Report

**Dataset Namespace:** `india-demo-v1`  
**Network Label:** `INDIA LOGISTICS NETWORK`  
**Timezone / Date Standard:** `Asia/Kolkata` (IST), `DD-MM-YYYY`, 24-hour `HH:mm` (stored in UTC in MongoDB)  
**Currency / Distance Units:** Indian Rupee (`₹ INR`, `en-IN` grouping) and kilometres (`km`)

---

## 1. Number of Demo Shipments

- **Total Demo Shipments:** `30` (`DM-IN-1001` through `DM-IN-1030`)
- **Demo Identification:** `isDemo: true`, `isDemoSupplier: true`, `isSimulatedGps: true`, `datasetNamespace: "india-demo-v1"` (displayed with **`DEMO GPS DATA`** and **`Demo Supplier`** badges in the UI).

---

## 2. Cities Covered (13 Indian Logistics Hubs)

| City | State | PIN Code | Region | Coordinates (`lat, lng`) |
| --- | --- | --- | --- | --- |
| Bengaluru | Karnataka | 560001 | South | `12.9716, 77.5946` |
| Chennai | Tamil Nadu | 600001 | South | `13.0827, 80.2707` |
| Hyderabad | Telangana | 500001 | South | `17.3850, 78.4867` |
| Mumbai | Maharashtra | 400001 | West | `19.0760, 72.8777` |
| Pune | Maharashtra | 411001 | West | `18.5204, 73.8567` |
| New Delhi | Delhi | 110001 | North | `28.6139, 77.2090` |
| Kolkata | West Bengal | 700001 | East | `22.5726, 88.3639` |
| Ahmedabad | Gujarat | 380001 | West | `23.0225, 72.5714` |
| Kochi | Kerala | 682001 | South | `9.9312, 76.2673` |
| Coimbatore | Tamil Nadu | 641001 | South | `11.0168, 76.9558` |
| Jaipur | Rajasthan | 302001 | North | `26.9124, 75.7873` |
| Nagpur | Maharashtra | 440001 | Central | `21.1458, 79.0882` |
| Patna | Bihar | 800001 | East | `25.5941, 85.1376` |

---

## 3. Fictional Demo Suppliers & Products

### Suppliers (Explicitly Marked as Fictional Demo Suppliers)
1. **Bharat Paper Traders**
2. **Deccan Paper Mills**
3. **Southern Office Supplies**
4. **Western Paper Distributors**
5. **Eastern Paper Solutions**
6. **National Stationery Suppliers**

### Paper Products & Quantity Units
- **Products:** `A4 Copier Paper`, `A3 Printing Paper`, `Premium Office Paper`, `Recycled Paper`, `Kraft Paper`, `Notebook Paper`, `Bond Paper`, `Thermal Paper Rolls`
- **Units:** `Boxes`, `Reams`, `Kilograms`, `Tonnes`

---

## 4. Shipment Status Distribution

| Status | Count | Shipment IDs |
| --- | --- | --- |
| `Processing` | `5` | `DM-IN-1001` – `DM-IN-1005` |
| `Dispatched` | `5` | `DM-IN-1006` – `DM-IN-1010` |
| `In Transit` | `10` | `DM-IN-1011` – `DM-IN-1020` |
| `Delayed` | `5` | `DM-IN-1021` – `DM-IN-1025` |
| `Delivered` | `3` | `DM-IN-1026` – `DM-IN-1028` |
| `Missing` | `2` | `DM-IN-1029` – `DM-IN-1030` |
| **Total** | **`30`** | **`DM-IN-1001` – `DM-IN-1030`** |

---

## 5. Coordinate & Date Validation

- Verified programmatically in `server/tests/india.dataset.test.ts` across all 30 records:
  - Every `originCoordinates`, `destinationCoordinates`, and `currentCoordinates` lies strictly within India (`lat` in `[8.0, 35.5]`, `lng` in `[68.0, 97.5]`).
  - Intermediate positions for `Dispatched`, `In Transit`, `Delayed`, and `Missing` shipments are interpolated along their respective Indian intercity corridors (`origin -> destination`).
  - Seed dates are generated dynamically relative to `Date.now()` in UTC and consistent with each status (`Delivered` has `actualDelivery <= estimatedDelivery`; `Processing` has upcoming `dispatchDate`; `Delayed`/`Missing` reflect overdue/stalled checkpoints).
  - Frontend renders all dates in `Asia/Kolkata` (`DD-MM-YYYY HH:mm IST`), currency in `₹` (`en-IN`), and distances in `km`.

---

## 6. Features Tested

- **Backend TypeScript Compilation (`npm run build` in `chainsight/server`):** Passed (`0` errors).
- **Frontend TypeScript & Vite Bundle (`npm run build` in `chainsight/client`):** Passed (`0` errors, `2153` modules transformed).
- **Automated Backend Suite (`npm test` in `chainsight/server`):** **21/21 tests across 5 suites passed** (`mongodb-memory-server`), verifying:
  - 30 Indian demo shipments, exact `5/5/10/5/3/2` status counts, all 12+ cities, 6 suppliers, and coordinate bounds.
  - Idempotent seeding (repeated runs create `0` duplicates), safe removal of legacy US demo IDs (`DM-SHP-1001..1018`), and preservation of user-created shipments (`DM-USER-7777`, `DM-SHP-3050`).
  - Overview analytics returning live `statusBreakdown`, `topCorridors`, `cityActivity`, `regionalDistribution`, `totalValueInr`, and `totalDistanceKm`.
  - CRUD endpoints, pagination, search, invalid ID/status rejections, risk scoring (`0–100`), exception detection + resolve/reopen, rule-based assistant queries, persistence across server restart, and multi-client Socket.IO simulator broadcasts (`DM-IN-1011`).

---

## 7. Remaining Issues / Pending Actions

- **Live MongoDB Atlas Re-Seed on Port-27017-Restricted Wi-Fi:** If outbound port `27017` is blocked on a restricted Wi-Fi network, connect to mobile hotspot or a permissive network and run:
  ```powershell
  cd chainsight/server
  npm run seed -- --refresh-demo
  ```
  to seed/refresh the 30 Indian demo shipments (`DM-IN-1001`–`DM-IN-1030`), and then start both servers (`npm run dev` in `server` and `client`) to view the populated Indian dashboard in your browser.
