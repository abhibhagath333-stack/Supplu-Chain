# CHAIN SIGHT — Supply Chain Control Tower & Inventory Predictor

**CHAIN SIGHT** is an India-localized real-time paper shipment tracking, exception intelligence, and inventory shortage prediction platform built for the **Dunder Mifflin Supply Chain Disaster** challenge:

- **Checkpoint 1 — Real-Time Shipment Tracking (`INDIA LOGISTICS NETWORK`):** Live telemetry across Indian corridors, Socket.IO synchronization, Leaflet + OpenStreetMap visualization, explainable delay risk scoring, automatic exception detection, and a rule-based operations assistant.
- **Checkpoint 2 — Inventory Predictor & Restock Recommendations:** Warehouse stock visibility (`Available = Current - Reserved`), separate incoming replenishment pipeline, deterministic lead-time shortage prediction, INR restock recommendations, shipment-to-inventory integration, and idempotent warehouse receiving confirmation.

---

## Problem Statement

Indian regional paper distribution across Bengaluru, Chennai, Hyderabad, Mumbai, Pune, New Delhi, Kolkata, Ahmedabad, Kochi, Coimbatore, Jaipur, and Nagpur hubs faces delayed highway corridors, silent GPS blackouts (`Missing` shipments), and sudden warehouse stockouts. Dispatch and inventory teams need a unified real-time platform that links incoming shipment status directly to warehouse stock projections and restock decisions.

---

## Features

### Checkpoint 1: Real-Time Indian Shipment Tracking
- **Supply Chain Overview (`/`):** Live KPI cards (`Total`, `Delivered`, `In Transit`, `Delayed`, `Missing`), `INDIA LOGISTICS NETWORK` distribution corridors, city activity, Recharts performance charts, recent activity feed, and critical exception alerts. All monetary values use **INR (₹)** and distances use **kilometres (km)**, with **IST (`Asia/Kolkata`, `DD-MM-YYYY` 24h)** formatting.
- **Shipment Management (`/shipments` & `/shipments/:id`):** Search by Shipment ID or product, filter by status, server-side pagination, sortable columns, Register/Edit/Delete dialogs (including optional replenishment SKU association), and Shipment Detail view with `TrackingTimeline` and warehouse receiving confirmation.
- **Interactive India Map (`/live-tracking`):** Leaflet + OpenStreetMap centered on India displaying city hubs, route polylines, status-colored markers, and clearly labeled **DEMO GPS DATA**.
- **Backend Highway Simulator ("Simulate Live Updates"):** Server-driven progression along Indian intercity coordinates that persists coordinate/status/history changes to MongoDB Atlas before emitting Socket.IO updates.
- **Explainable Delay Risk Scoring (`0–100`) & Exception Dashboard (`/exceptions`):** Transparent rule-based risk score + automatic alerts (`Missing Shipment`, `Overdue Shipment`, `Extended Inactivity`, `High-Risk Delivery`).
- **Rule-Based Operations Assistant:** Slide-over assistant (`Ops Assistant`) querying live MongoDB shipment data without external paid AI APIs.

### Checkpoint 2: Inventory Predictor & Restock Engine
- **Inventory Predictor Dashboard (`/inventory-predictor`):**
  - **Top KPI Cards:** `Total Products`, `Total Available Inventory`, `Products at Risk`, `Predicted Stockouts`, and `Pending Replenishment Value (INR)`.
  - **Interactive Charts:** Stock vs. Reorder Point & Incoming Pipeline bar chart + 7-day Projected Consumption curve.
  - **Inventory Management Table:** Search, risk-status filter, warehouse filter, sortable columns, stock adjustments (`consume`, `restock`, `reserve`, `release`), consumption history modal, and inline reorder placement.
  - **Shortage Prediction Panel:** Ranked at-risk SKUs with estimated shortage dates, lead-time demand, projected stock, and explainable risk classifications (`Healthy`, `Low Stock`, `At Risk`, `Critical`, `Stockout Predicted`).
  - **Restock Recommendations Panel:** Configurable review period (`7`, `14`, `21`, `30` days), pack-rounded reorder quantities, estimated reorder cost in INR, suggested order dates, and fictional demo supplier lead times.
  - **Shipment ↔ Inventory Integration:** Incoming replenishment shipments increase projected incoming inventory without prematurely adding physical stock; `Delayed` shipments shift ETA and risk; `Missing` shipments exclude unreliable quantities and raise exposure warnings; `Delivered` shipments add to `currentStock` **only** after explicit **Confirm Receipt** (idempotent, atomic, protected against duplicate confirmations with `409 DUPLICATE_RECEIPT`).

---

## Technology Stack

- **Frontend:** React 18, Vite, TypeScript, Tailwind CSS, shadcn/ui, Lucide React, React Router, Recharts, Leaflet + OpenStreetMap, Socket.IO Client
- **Backend:** Node.js, Express.js, TypeScript, MongoDB Atlas, Mongoose, Zod, Socket.IO
- **Testing:** Node Test Runner (`tsx --test`), Supertest, `mongodb-memory-server`, `socket.io-client`

---

## Architecture Diagram

```text
+-----------------------------------+         REST (HTTP/JSON)         +-------------------------------------+
|       CHAIN SIGHT Frontend        | -------------------------------> |       Express + TypeScript API      |
|  React + Vite + Tailwind + UI     |                                  |  Zod Validation + Error Handler     |
|  Leaflet Map + Recharts + Toast   | <=============================== |  Risk/Exception + Inventory Engine  |
+-----------------------------------+      Socket.IO (Real-Time)       +-------------------------------------+
                                                                                          |
                                                                                Mongoose ODM
                                                                                          v
                                                                       +-------------------------------------+
                                                                       |            MongoDB Atlas            |
                                                                       | shipments, exceptionrecords,        |
                                                                       | inventoryitems, replenishmentrecords|
                                                                       +-------------------------------------+
```

---

## Folder Structure

```text
chainsight/
├── client/
│   ├── .env.example
│   └── src/
│       ├── components/
│       │   ├── assistant/   # Rule-based Operations Assistant drawer
│       │   ├── layout/      # Deep navy sidebar, topbar, notifications, profile
│       │   ├── shared/      # Status/Risk badges, Skeletons, Error & Empty panels
│       │   ├── shipments/   # Register/Edit dialog (with replenishment link) & Risk card
│       │   ├── tracking/    # India Leaflet ShipmentMap & TrackingTimeline
│       │   └── ui/          # shadcn/ui primitives
│       ├── context/         # AppStateContext (Socket.IO shipments + inventory) & ToastContext
│       ├── lib/             # Typed API client, IST date/INR formatters, Indian hubs
│       ├── pages/           # Overview, Shipments, Detail, Live Tracking, Exceptions, Inventory Predictor, Settings
│       └── types/           # Shipment & Inventory TypeScript interfaces
├── server/
│   ├── .env.example
│   ├── src/
│   │   ├── config/          # Environment loader & MongoDB Atlas connection manager
│   │   ├── controllers/     # Shipments, Inventory, Analytics, Alerts, Simulation, Assistant
│   │   ├── middleware/      # DB guard (503 if unconfigured), Zod validator, error handler
│   │   ├── models/          # Shipment, InventoryItem, ReplenishmentRecord, ExceptionRecord
│   │   ├── routes/          # Express REST routers (/api/shipments, /api/inventory, etc.)
│   │   ├── seed/            # India cities, 30 core shipments, 12 inventory SKUs & 5 linked replenishments
│   │   ├── services/        # Inventory prediction engine, shipment sync, risk scoring, simulator
│   │   ├── sockets/         # Socket.IO event emitters & deduplicated event envelopes
│   │   ├── validators/      # Zod schemas for shipments & inventory
│   │   ├── app.ts           # Express app factory
│   │   └── server.ts        # HTTP + Socket.IO server entry point
│   └── tests/               # API, Socket.IO, intelligence, India dataset & Checkpoint 2 inventory tests
├── CHECKPOINT_2_REPORT.md
├── INDIA_DATASET_REPORT.md
├── .env.example
├── .gitignore
└── README.md
```

---

## Inventory Prediction & Restock Formulas

- **Available Stock:** `max(0, currentStock - reservedStock)` (physically available; excludes incoming shipments)
- **Days Remaining:** `availableStock / averageDailyDemand` (`null` when daily demand is `0`)
- **Lead Time Demand:** `round(effectiveDailyDemand * supplierLeadTimeDays)`
- **Reorder Point (ROP):** `leadTimeDemand + safetyStock`
- **Projected Stock (Horizon = Lead Time + Review Period):** `availableStock + expectedIncomingStock - round(effectiveDailyDemand * horizonDays)` *(excludes `Missing` and already-confirmed shipments)*
- **Target Stock:** `leadTimeDemand + round(effectiveDailyDemand * reviewPeriodDays) + safetyStock`
- **Recommended Order Qty:** `max(0, targetStock - availableStock - expectedIncomingStock)` rounded up to `packSize`

*(Seeded consumption histories and baseline demands are explicitly labeled `DEMO ASSUMPTION` unless real consumption entries are logged.)*

---

## Installation & Environment Configuration

### 1. Install Dependencies

```bash
# Backend
cd chainsight/server
npm install

# Frontend
cd ../client
npm install
```

### 2. Configure Environment Variables

Copy the example environment files (never commit `.env` files or real credentials):

```bash
# Backend (chainsight/server/.env)
cp chainsight/server/.env.example chainsight/server/.env

# Frontend (chainsight/client/.env)
cp chainsight/client/.env.example chainsight/client/.env
```

Edit `chainsight/server/.env` and configure **MongoDB Atlas**:

```env
PORT=5000
NODE_ENV=development
CLIENT_ORIGIN=http://localhost:5173
MONGODB_URI=mongodb+srv://<db_username>:<db_password>@<cluster-url>/chainsight?retryWrites=true&w=majority
```

---

## Database Setup & Running the Project

### 1. Seed MongoDB Atlas (Idempotent India Demo Dataset)

Inserts `30` core Indian shipments (`DM-IN-1001`..`DM-IN-1030`), `12` Indian warehouse inventory records (`INV-BLR-A4-01`..`INV-COI-KR-12`), and `5` linked replenishment shipments (`DM-IN-2001`..`DM-IN-2005`) while preserving user-created records:

```bash
cd chainsight/server
npm run seed
# Or pass --refresh-demo to refresh seeded demo records without deleting user-created records:
npm run seed -- --refresh-demo
```

### 2. Start the Backend Server

```bash
cd chainsight/server
npm run dev
```

Starts Express + Socket.IO on `http://localhost:5000`.

### 3. Start the Frontend Application

```bash
cd chainsight/client
npm run dev
```

Starts the React UI on `http://localhost:5173`.

### 4. Production Build & Automated Tests

```bash
# Backend TypeScript build & integration test suite (30 tests across 6 suites)
cd chainsight/server
npm run build
npm test

# Frontend TypeScript check & Vite production bundle
cd chainsight/client
npm run build
```

---

## API Documentation

### Shipments, Analytics & Alerts (Checkpoint 1)

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/health` | Express, MongoDB Atlas, and Socket.IO live diagnostics |
| `GET` | `/api/shipments` | Paginated shipments (`?search=`, `?status=`, `?page=`, `?limit=`, `?sortBy=`, `?sortOrder=`) |
| `GET` | `/api/shipments/:id` | Single shipment by `_id` or `shipmentId` with `riskAssessment` |
| `POST` | `/api/shipments` | Create shipment (optionally linked to `targetInventoryProductId`) |
| `PATCH` | `/api/shipments/:id` | Partial update with lifecycle & inventory re-sync |
| `PATCH` | `/api/shipments/:id/status` | Transition status & recalculate linked inventory projections |
| `PATCH` | `/api/shipments/:id/location` | Update coordinates/checkpoint & append `trackingHistory` |
| `DELETE` | `/api/shipments/:id` | Delete shipment & sync linked inventory |
| `GET` | `/api/analytics/overview` | Indian shipment KPIs, active corridors, city & regional distributions |
| `GET` | `/api/alerts` | Overdue, Missing, Extended Inactivity & High-Risk alerts |
| `PATCH` | `/api/alerts/:alertId/resolve` | Mark exception resolved in MongoDB |
| `PATCH` | `/api/alerts/:alertId/reopen` | Reopen resolved exception |
| `POST` | `/api/simulation/start` | Start Indian highway live telemetry simulator |
| `POST` | `/api/simulation/stop` | Stop telemetry simulator |
| `POST` | `/api/assistant/query` | Rule-based dispatch query engine (`{ "query": "..." }`) |

### Inventory Predictor & Replenishment (Checkpoint 2)

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/inventory/overview` | Inventory KPIs, risk breakdown, charts, shortage predictions, restock recommendations & pending receipts (`?reviewPeriodDays=`) |
| `GET` | `/api/inventory` | Filterable/sortable/paginated inventory (`?search=`, `?riskStatus=`, `?warehouse=`, `?sortBy=`, `?sortOrder=`, `?reviewPeriodDays=`) |
| `GET` | `/api/inventory/:id` | Inventory SKU details (`_id`, `productId`, or `sku`) with linked shipments & formulas |
| `POST` | `/api/inventory` | Create new inventory SKU record |
| `PATCH` | `/api/inventory/:id` | Update inventory thresholds, lead time, supplier, or unit cost |
| `POST` | `/api/inventory/:id/adjust` | Stock adjustment (`consume`, `restock`, `reserve`, `release`) preventing negative/over-reserved stock |
| `GET` | `/api/inventory/replenishments` | List shipment-linked replenishment records |
| `POST` | `/api/inventory/replenishments` | Place restock order: creates linked `ReplenishmentRecord` + in-transit `Shipment` |
| `POST` | `/api/inventory/replenishments/confirm-receipt` | Idempotent warehouse receipt confirmation (`shipmentId`, `receivedBy`) increasing `currentStock` once (`409 DUPLICATE_RECEIPT` on repeat) |

---

## Real-Time Socket.IO Events

Every database mutation persists to MongoDB **before** emitting deduplicated events (`{ eventId, ... }`):

- **Shipments:** `shipment:created`, `shipment:updated`, `shipment:statusChanged`, `shipment:locationUpdated`, `shipment:delayed`, `shipment:missing`, `shipment:deleted`, `simulation:state`
- **Inventory:** `inventory:updated`, `inventory:alert`, `inventory:received`

---

## Final Release Checklist

- [x] Frontend & backend cleanly separated (`chainsight/client` and `chainsight/server`)
- [x] Checkpoint 1 India-localized tracking + Checkpoint 2 Inventory Predictor integrated in one application
- [x] Zero hardcoded credentials; `.env.example` provided and `.gitignore` excludes `.env*`, `node_modules/`, and build artifacts
- [x] Idempotent India seeding verified against MongoDB Atlas (`--refresh-demo` preserves user records)
- [x] Backend TypeScript build (`npm run build`) and automated suite (`npm test` — 30/30 tests across 6 suites) pass
- [x] Frontend TypeScript + Vite production build (`npm run build`) passes
