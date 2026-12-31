# System Architecture — emxinh.house

Last updated: 2026-12-31.

Status: **Implemented (v0.3.x pre-release)** — Local-first Modular Monolith on Tauri v2 + Rust + SQLite + React 19.

## 1. Goals & Design Principles

Build a **local-first desktop inventory & boutique management application** for a personal at-home fashion shop:

- **Zero-setup:** Launching the desktop app automatically starts the embedded Rust backend and SQLite database — no external server, Docker, or database installation required.
- **User-owned local data:** The database, optional photo/receipt attachments, backups, and exported spreadsheets live inside **a single user-selected folder** on disk.
- **Cross-platform:** Packaged natively for both **macOS** (Apple Silicon `.dmg`) and **Windows** (`.exe` / `.msi`) from one codebase.
- **Built to grow:** Clean module and repository boundaries make future extensions (LAN companion mode for phones, Tauri v2 Mobile, or PostgreSQL/cloud sync) possible without rewriting core business logic.

## 2. Implemented Scope

- **Batch Purchasing (Taobao, 1688, Other):**
  - Manage import batches, sub-batches (`1-1`, `4-2`, `6-1`), multiple transit tracking parcels, order/receive timestamps with automatic wait duration calculation, and Sheet-2 style batch summaries.
  - Manage shop purchase orders: shop code, status (`ordered`, `in_transit`, `received`, `cancelled`), actual paid VND, FX conversion fee, multi-line vouchers/discounts, domestic shipping, and transit shipping.
  - Support **weight-based transit shipping allocation** (first kg, extra kg, taxes/fees) with exact remainder distribution so allocated lines always sum to the exact parcel total.
  - Split every line into individual **Product × Color × Size (SKU)** items; automatically compute base/effective exchange rates and original/net landed unit costs; support bulk order and SKU matrix grids.
- **Products, Inventory & Immutable Stock Ledger:**
  - Automatically increase stock (`IMPORT`) when a purchase order transitions to `received`, and reverse cleanly on cancellation.
  - Separate *SKU Inventory* (with live profit margin % and low-stock indicators) and *Stock Ledger* tabs, plus a per-SKU movement history modal.
- **Offline Retail POS, Invoices, Customers & Promotions:**
  - Split-pane POS workspace with fast SKU lookup, quick customer creation, automatic promotion calculation, payment method tracking, live cost/profit estimation, atomic stock deduction, void/restock support, and printable invoices (`HD-0001`).
- **Cashflow Ledger & Custom Formula Calculator:**
  - Unified income/expense ledger combining manual entries with retail revenue and import costs.
  - Safe custom formula engine supporting user-defined expressions, auto-detected variables, and one-click application to SKU sale prices or purchase order fees.
- **Interactive Profit Dashboard & Guided Onboarding:**
  - Animated profit-margin health gauge, toggleable revenue/profit vs. batches bar chart, cashflow donut chart, stock health bar, boutique margin guide, and interactive spotlight Coach Marks.
- **Excel / Google Sheets (`.xlsx`) Import & Export:**
  - 3-step `.xlsx` importer (file selection → preview & mapping → transactional commit with automatic pre-import backup and duplicate detection) plus `.xlsx` export.
- **Local Attachments, Storage & Backups:**
  - Optional product cover photos and receipt attachments stored in `<data_root>/attachments/`, plus one-click SQLite backup and restore.
- **Semantic Theme System & Custom UI Preferences:**
  - Single-source-of-truth CSS variables exposed as Tailwind v4 `@theme inline` tokens, 6 curated Light/Dark surface palettes, independent Light/Dark custom color pickers, persistent table column widths/order/visibility, and instant VI/EN switching.

## 3. Architecture Overview: Local-first Modular Monolith

Because the app is packaged for single-machine local use, microservices would add unnecessary overhead. Instead, **emxinh.house** uses a **Modular Monolith** inside a single Tauri v2 binary — preserving ACID transactions in SQLite while keeping every business domain cleanly isolated.

```mermaid
flowchart TB
    subgraph App["emxinh.house Desktop App (Tauri v2)"]
        UI["Frontend: React 19 + TypeScript + TailwindCSS v4"]
        IPC["Tauri Commands (IPC)"]
        subgraph Core["Rust Backend (Modular Monolith)"]
            Batches["batches"]
            PO["purchase_orders"]
            Products["products (SKU)"]
            Inventory["inventory"]
            Sales["sales (POS & invoices)"]
            CRM["customers & promotions"]
            Finance["cashflow & calculator"]
            Imports["imports (xlsx)"]
            Attach["attachments"]
            Storage["storage & backup"]
            Repo["Repository Layer (sqlx)"]
        end
    end

    UI <--> IPC
    IPC <--> Core
    Repo <--> DB[("SQLite: data/inventory.db")]
    Storage <--> FS["Local Data Folder\n(attachments/, backups/, exports/)"]
    Attach <--> FS
    LAN["Future optional extension:\nEmbedded LAN HTTP server (axum)"] -.-> Core
```

### Tech Stack

| Layer | Choice | Rationale |
| --- | --- | --- |
| Desktop Shell | **Tauri v2** | Lightweight (~18 MB app bundle), native macOS & Windows WebView, clear path to mobile if needed |
| Embedded Backend | **Rust** | Memory-safe, fast startup, exact integer arithmetic for currency, compiled into one binary |
| Frontend | **React 19 + TypeScript + TailwindCSS v4** | Rich UI ecosystem, responsive data grids, clean semantic theming via CSS custom properties |
| Database | **SQLite (`sqlx`)** | Zero-setup, single portable file, fast local queries, full ACID transactions, isolated behind repository helpers |
| Spreadsheets | `calamine` (read), `rust_xlsxwriter` (write) | Pure Rust `.xlsx` handling without requiring Microsoft Excel |
| File Storage | Local Filesystem | Stored inside the user-chosen `data_root` directory |

## 4. Local Data Directory Layout

Only a tiny pointer file (storing the active `data_root` path) lives in the OS app-config directory. All business data resides inside the user-selected folder (e.g. `~/EmXinhHouse/` or `D:\EmXinhHouse\`):

```text
EmXinhHouse/
├── data/
│   └── inventory.db         # Primary SQLite database (WAL mode)
├── backups/                 # Manual, periodic & pre-import SQLite backups
├── attachments/
│   ├── products/            # Optional product photos & cover images
│   ├── batches/             # Optional batch invoices & shipping slips
│   ├── purchase_orders/     # Optional shop order & defect photos
│   └── sales_orders/        # Optional transfer receipts & retail bills
└── exports/                 # Exported .xlsx reports
```

## 5. Backend Rust Modules (`src-tauri/src/modules/`)

| Module | Primary Responsibilities |
| --- | --- |
| `batches` | Import batches, sub-batches, transit tracking parcels, wait duration, and weight-based shipping allocation |
| `purchase_orders` | Shop orders, order statuses, multi-line vouchers, FX fees, exchange rates, cost allocation, bulk order/SKU creation |
| `products` | Base products, SKU variants (color × size), cover photo resolution, default pricing |
| `inventory` | Current SKU stock levels, valuation, margin metrics, and immutable `stock_movements` ledger |
| `sales` | Offline retail POS orders, sequential invoice codes (`HD-0001`), customer/promotion links, atomic stock deduction & voiding |
| `customers` | Customer directory, quick-create from POS, aggregated order counts and lifetime spend |
| `promotions` | Reusable percentage/fixed discount rules, active toggle, and usage tracking |
| `cashflow` | Unified income/expense ledger merging manual entries with retail sales and purchase orders |
| `calculator` | Persistent custom formulas and direct application of computed outputs to SKU prices or order fees |
| `attachments` | Local file upload (base64 → disk), metadata management, data-URL preview loading, and safe deletion |
| `imports` | `.xlsx` workbook parser, preview/mapping payload generation, transactional commit with pre-import backup, `.xlsx` export |
| `storage` | `data_root` initialization/switching, directory scaffolding, SQLite backup & restore |

## 6. Core SQLite Data Model & Monetary Rules

### Core Tables (Migrations `0001`–`0006`)
1. `import_batches` & `batch_tracking_codes`
2. `purchase_orders`, `order_discounts`, & `purchase_order_items`
3. `products` & `product_variants` (SKU)
4. `stock_movements` (append-only inventory ledger)
5. `sales_orders` & `sales_order_items`
6. `customers` & `promotions`
7. `cashflow_entries` & `custom_formulas`
8. `attachments` & `import_logs`

### Monetary & Transaction Guarantees
- **No floating-point money:** All currency values use exact 64-bit integers (`i64`) — VND in whole đồng (`Vnd`) and CNY in `fen` (`CnyFen`, 1 CNY = 100 fen) — with explicit rounding and remainder distribution so line items always reconcile to exact order/parcel totals.
- **Exact exchange rates per order:**
  - `exchange_rate_base = (paid_vnd - payment_fee_vnd) / net_order_total_cny`
  - `exchange_rate_effective = paid_vnd / net_order_total_cny`
- **Atomic SQLite transactions:** Receiving an import order, completing or voiding a retail sale, and committing an Excel import each run inside a single SQLite transaction updating order status, `product_variants.stock_qty`, and `stock_movements` together.

## 7. Future Extension Paths

1. **Local Wi-Fi Companion (LAN):** Optional embedded `axum` HTTP server + QR code pairing so a phone on the same Wi-Fi can scan/check stock or create sales against the local database.
2. **Tauri v2 Mobile (iOS / Android):** Reuse the React + Rust core if a standalone mobile app is needed later.
3. **PostgreSQL / Multi-user Cloud:** Swap the SQLite repository layer for PostgreSQL if multi-device remote concurrency is ever required.

See the detailed milestone breakdown in [docs/project-plan.md](project-plan.md).
