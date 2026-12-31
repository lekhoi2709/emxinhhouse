# Project Plan — emxinh.house

Last updated: 2026-12-31.

Status: **v0.3.x Pre-release** — All MVP Phases 1–5 plus CRM, promotions, attachments, interactive dashboard, and custom theming are implemented; currently in real-world boutique testing ahead of `v1.0.0`.

## 1. Product Goal

Provide a fast, **100% local desktop application** for **macOS** and **Windows** (built with **Tauri v2 + Rust + SQLite + React 19 + TypeScript + TailwindCSS v4**) that enables a personal boutique owner to:

1. Replace fragile manual Google Sheets for Taobao/1688 purchasing (eliminating merged-cell bugs, multi-variant single-row hacks, and hand-typed exchange rate / weight-shipping / unit-cost formulas).
2. Automatically maintain accurate stock levels per **Product × Color × Size (SKU)** with a full audit ledger.
3. Run fast **offline in-store retail sales** with printable invoices, customer profiles, promotions, and real-time profit visibility.
4. Import historical **Excel / Google Sheets (`.xlsx`)** workbooks safely via a preview-and-mapping flow and export clean `.xlsx` reports.
5. Keep all business data inside **one portable local folder** with built-in SQLite backups.

## 2. Completed Milestones

### Phase 1 — Local Desktop Foundation (`v0.1.0`)
- Scaffolded Tauri v2 + Rust Modular Monolith + React + TypeScript + TailwindCSS v4.
- Implemented user-selectable `data_root` folder management (`data/`, `backups/`, `attachments/`, `exports/`).
- Integrated embedded SQLite (`sqlx`) with automatic startup migrations, backup, and restore.
- Established exact integer currency domain types (`Vnd`, `CnyFen`) and repository helpers.

### Phase 2 — Import Batches, Shop Orders & Landed Costing (`v0.1.0`–`v0.2.0`)
- Full CRUD for import batches, sub-batches, multiple transit tracking codes, and automatic wait-time calculation.
- Shop purchase orders with statuses, multi-line vouchers/discounts, FX conversion fees, and domestic/transit shipping.
- Weight-based transit shipping allocator (1688 first-kg / extra-kg / tax tiers) with exact remainder reconciliation.
- Bulk order entry grid, bulk SKU matrix grid, and Sheet-2 overview parity.

### Phase 3 — Inventory Ledger & Offline Retail POS (`v0.1.0`–`v0.3.0`)
- Automatic transactional stock intake on `received` orders and reversal on cancellation.
- Split *SKU Inventory* & *Stock Ledger* tabs, profit-margin column, low-stock alerts, and clickable per-SKU history modal.
- Offline retail POS with fast SKU picker, live cost/profit preview, atomic stock deduction, void/restock workflow, and printable invoices (`HD-0001`).

### Phase 4 — Excel / Google Sheets `.xlsx` Import & Export (`v0.1.0`–`v0.2.0`)
- Native Rust `.xlsx` reader (`calamine`) supporting both legacy multi-sheet boutique workbooks and standard templates.
- 3-step import workflow: parse → preview & edit → transactional commit with pre-import auto-backup and duplicate tracking (`import_logs`).
- Native `.xlsx` exporter (`rust_xlsxwriter`) saving directly to `<data_root>/exports/`.

### Phase 5 — UX Polish, Finance, CRM & Packaging (`v0.2.0`–`v0.3.x`)
- 3-workspace navigation switcher (*Warehouse*, *Products*, *Finance*), fixed-viewport resizable/collapsible sidebar, command palette (`⌘K`), and global keyboard shortcuts.
- Cashflow ledger and custom formula calculator (directly applying computed outputs to SKU prices or order fees).
- Customer management, reusable promotions, and optional local photo/receipt attachments (`AttachmentGallery`).
- Interactive animated profit dashboard with boutique margin health guide and spotlight Coach Marks onboarding.
- Unified semantic Tailwind v4 color tokens, 6 curated Light/Dark surface palettes, independent Light/Dark custom color pickers, shadcn-style `Input`/`Select`/`DateTimePicker`, and persistent resizable/reorderable table columns.
- Automated GitHub Actions CI & Release workflows (Node 24 runtimes) producing ad-hoc signed 2× Retina macOS `.dmg` (`diskutil image`) and Windows `.exe` / `.msi` installers.

## 3. Road to `v1.0.0` (Pre-release Testing & Stabilization)

- Parallel real-world usage alongside existing spreadsheets to validate edge cases and ergonomics.
- Gather feedback on daily POS speed, import mapping edge cases, and cashflow reporting.
- Stabilize schema, backup ergonomics, and bilingual copy before cutting the first stable `v1.0.0` release.

## 4. Optional Post-`v1.0.0` Extensions

- **Local Wi-Fi Companion (LAN):** Embedded optional `axum` HTTP server + QR code pairing for quick mobile stock checks and POS entry on the home Wi-Fi network.
- **Additional Stock Outflow Flows:** Customer returns/exchanges, livestream/photo samples, and guided stocktake adjustments (already supported in `stock_movements`).
- **Advanced Analytics:** Monthly revenue/profit trends, slow-moving inventory insights, and supplier/platform performance comparisons.
- **Tauri v2 Mobile or PostgreSQL/Cloud** if the business grows to multi-location or multi-staff operations.

## 5. Key Risks & Mitigations

| Risk | Mitigation |
| --- | --- |
| Inconsistent legacy spreadsheets (merged cells, inline notes, custom formulas) | Mandatory 3-step Preview & Mapping screen before commit, plus automatic pre-import SQLite backup. |
| Rounding drift in VND/CNY allocations | Strictly integer money types (`i64`) with deterministic remainder distribution across lines. |
| Local-only data loss | Built-in SQLite backups in `<data_root>/backups/` and single-folder design for effortless USB/cloud copying. |
| Cross-OS packaging regressions | Automated GitHub Actions CI + multi-platform macOS/Windows release pipeline. |
