# emxinh.house

A **local-first desktop app** for personal fashion boutiques to manage purchasing batches, inventory, offline retail sales, customers, promotions, and cashflow — running **100% locally** on **macOS** and **Windows** with zero external servers or cloud dependencies.

- **Desktop & Backend:** Tauri v2 + Rust (Modular Monolith)
- **Frontend:** React 19 + TypeScript + Vite + TailwindCSS v4 + Lucide Icons
- **Database:** Embedded SQLite (`sqlx`), stored directly inside a user-selected local folder
- **Spreadsheets:** Native `.xlsx` import & export in Rust (`calamine`, `rust_xlsxwriter`)

## Documentation

- Architecture overview: [docs/architecture.md](docs/architecture.md)
- Project plan & roadmap: [docs/project-plan.md](docs/project-plan.md)
- Architecture Decision Record (ADR): [docs/adr/0001-local-first-tauri-sqlite.md](docs/adr/0001-local-first-tauri-sqlite.md)
- Domain glossary: [GLOSSARY.md](GLOSSARY.md)
- Release history: [CHANGELOG.md](CHANGELOG.md)

## Key Features

- **3 Workspaces with Resizable Sidebar:** Switch smoothly between *Warehouse & Stock*, *Products & SKUs*, and *Cashflow & Finance*, with keyboard shortcuts (`⌘/Ctrl+K`, `⌘/Ctrl+1..6`, `⌘/Ctrl+B`, `⌘/Ctrl+,`, `/`, `N`, `?`).
- **Interactive Profit Dashboard:** Animated profit-margin health gauge, revenue/profit vs. batch bar charts, cashflow breakdown donut, stock status alerts, and a built-in boutique margin guide.
- **Taobao / 1688 Import Batches:** Track batches, sub-batches, multiple transit tracking parcels, wait times, multi-voucher discounts, FX conversion fees, weight-based transit shipping allocation, and bulk spreadsheet-style order/SKU entry grids.
- **Inventory & Immutable Stock Ledger:** Separate *SKU Inventory* and *Stock Ledger* tabs, clickable per-SKU history modal, margin indicators, low-stock alerts, and persistent resizable/reorderable table columns.
- **Offline Retail POS & Printable Invoices:** Fast SKU picker, customer quick-create, automatic promotion discounts, payment method tracking, real-time profit preview, atomic stock deduction, and clean printable invoices.
- **CRM, Promotions & Optional Attachments:** Manage repeat customers, percentage/fixed promotions, and optional product photos or payment receipts stored locally.
- **Cashflow Ledger & Custom Formula Calculator:** Track manual income/expenses alongside auto-linked sales/import entries, and create custom math formulas that apply directly to SKU prices or order fees.
- **Excel / Google Sheets Import & Export:** 3-step `.xlsx` importer with preview, row mapping, auto-backup before commit, duplicate protection, and `.xlsx` export.
- **Full Theme Customization & Bilingual UI:** Light/Dark/System modes, 6 curated surface palettes, independent Light/Dark custom color pickers, compact/comfortable table density, spotlight onboarding coach marks, and instant English / Vietnamese switching.

## Project Structure

```text
emxinhhouse/
├── .github/workflows/       # CI verification & multi-platform release builds
├── docs/                    # Architecture, project plan, ADRs, and agent guides
├── scripts/                 # Custom macOS Retina DMG packager (diskutil image)
├── src/                     # Frontend: React 19 + TypeScript + TailwindCSS v4
│   ├── components/ui/       # Shared primitives (Sidebar, Input, Select, DateTimePicker, TableControls, CoachMarks, ...)
│   ├── features/            # Domain views (dashboard, batches, purchase-orders, products, inventory, sales, customers, promotions, cashflow, calculator, imports, attachments, settings)
│   ├── lib/                 # Tauri IPC wrapper, i18n, theme, preferences, table layout, formula engine
│   └── styles/              # Single-source-of-truth semantic color tokens (globals.css)
├── src-tauri/               # Backend Rust (Tauri v2 Modular Monolith)
│   ├── capabilities/        # Tauri v2 permissions
│   ├── installer/           # 2x Retina macOS DMG & Windows NSIS artwork
│   ├── migrations/          # SQLite schema migrations (0001..0006)
│   └── src/
│       ├── db/              # SQLite pool, migration runner, repository helpers
│       ├── domain/          # Exact integer money types (Vnd, CnyFen) & domain errors
│       └── modules/         # attachments, batches, calculator, cashflow, customers, imports, inventory, products, promotions, purchase_orders, sales, storage
├── CHANGELOG.md
├── GLOSSARY.md
├── package.json
├── tsconfig.json
└── vite.config.ts
```

## Local Data Directory

All application data lives inside a single folder chosen by the user (for example `~/EmXinhHouse/` on macOS or `D:\EmXinhHouse\` on Windows), making manual backups as simple as copying one folder:

```text
EmXinhHouse/
├── data/inventory.db        # Primary SQLite database
├── backups/                 # Periodic & pre-import SQLite backups
├── attachments/             # Optional product photos, bills, and defect images
└── exports/                 # Exported Excel (.xlsx) reports
```

## Development Prerequisites

- **Node.js** 24 LTS & **pnpm** (`12.18.0`)
- **Rust** (`stable`) & Tauri v2 native toolchains:
  - **macOS:** Xcode Command Line Tools (`xcode-select --install`)
  - **Windows:** Microsoft C++ Build Tools + WebView2 Runtime

## Development Commands

```sh
# Install frontend dependencies
pnpm install

# Run the desktop app in dev mode (starts Vite + Rust backend + SQLite)
pnpm tauri dev

# Type-check & build frontend
pnpm typecheck
pnpm build

# Check, lint & test Rust backend
cargo test --manifest-path src-tauri/Cargo.toml
cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings

# Build installers (.dmg on macOS via custom Retina packager, .exe/.msi on Windows)
pnpm build:dmg               # macOS Apple Silicon DMG
pnpm tauri build             # Platform-native Tauri bundle
```

## Installing Pre-release Builds on macOS

Pre-release macOS builds are ad-hoc signed rather than Apple Developer notarized. After dragging **emxinh.house.app** into **Applications**, clear the browser quarantine attribute once in Terminal before opening the app:

```sh
xattr -cr /Applications/emxinh.house.app
```
