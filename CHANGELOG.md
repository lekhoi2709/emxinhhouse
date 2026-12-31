# Changelog

All notable changes to **emxinh.house** are documented in this file.
Pre-release builds (`v0.x.y`) are intended for boutique testing and feedback ahead of `v1.0.0`.

## [0.3.3] — 2026-12-31 (Pre-release)

### Fixed
- Always show the close (`X`) button on the Settings modal and allow dismissing via backdrop click, `Esc`, or `⌘/Ctrl + ,` even before a local data folder is configured.

## [0.3.2] — 2026-12-31 (Pre-release)

### Added
- **Signed In-App Check & Update (macOS & Windows):** Added `tauri-plugin-updater` backed by Ed25519 signing, a new *Updates* tab in Settings with manual update checks, live download progress bar, pre-release (`v0.x`) opt-in toggle, and one-click in-place update & restart.
- **Automated Signed Release Manifest:** Updated `.github/workflows/release.yml` to sign macOS `.app.tar.gz` and Windows NSIS `.exe` updater artifacts and generate a unified `latest.json` manifest on GitHub Releases.

## [0.3.1] — 2026-12-31 (Pre-release)

### Documentation & Release Pipeline
- Translated `README.md`, `GLOSSARY.md`, `docs/architecture.md`, `docs/project-plan.md`, and `docs/adr/0001-local-first-tauri-sqlite.md` to English and synced them with the current v0.3 architecture.
- Rewrote the automated GitHub Release notes template in English with auto-generated commit changelogs (`generate_release_notes: true`) and automatic `Pre-release` marking for `v0.*` tags.
- Fixed nested Windows installer globs (`release-artifacts/**/*.exe`, `release-artifacts/**/*.msi`) and allowed partial release publishing if one OS build is skipped.
- Migrated `scripts/build-macos-dmg.sh` to modern macOS 26 `diskutil image` + `diskutil eject` (zero deprecation warnings, with `hdiutil` fallback on older macOS).
- Upgraded GitHub Actions workflows to Node 24-native action runtimes (`checkout@v6`, `setup-node@v6`, `pnpm/action-setup@v5`, `upload-artifact@v6`, `download-artifact@v7`, `action-gh-release@v3`).

## [0.3.0] — 2026-12-31 (Pre-release)

### Added
- **Interactive Profit Dashboard:** Animated profit-margin health gauge, toggleable revenue/profit vs. batch bar charts, cashflow donut chart, stock health bar, and a built-in boutique margin guide.
- **Spotlight Coach Marks Onboarding:** Interactive first-run guided tour pointing at real UI anchors (reopenable anytime from Settings or `⌘K`).
- **CRM, Promotions & Printable Invoices:** Manage repeat customers, create reusable percentage/fixed promotions, quick-create customers during POS checkout, and print clean invoices (`HD-0001`).
- **Optional Local Attachments:** Attach product cover photos, batch receipts, order defect photos, and transfer bills locally with lightbox preview.
- **Persistent Resizable & Reorderable Table Columns:** Drag column edges to resize, drag headers to reorder, toggle visibility, and persist layouts per table.
- **Inventory & Ledger Split Tabs:** Separated *SKU Inventory* (with live profit margin %) and *Stock Ledger* tabs, plus a clickable per-SKU history modal.
- **Unified Semantic Color Palette & Custom Theme Editor:** Single-source-of-truth Tailwind v4 tokens, 6 curated Light/Dark surface palettes (*Default*, *Blush*, *Cream*, *Matcha*, *Sky*, *Lavender*), and independent Light/Dark custom color pickers.
- **shadcn-style Form Controls:** Added unified `Input`, `Select`, and `DateTimePicker` components and fixed viewport sidebar height.

### Fixed
- Eliminated table text/number wrapping with non-breaking spaces and `whitespace-nowrap`.
- Fixed POS SKU picker bottom spacing and symmetrical checkout form alignment.
- Fixed remaining dark-mode hover contrast and un-themed surface/select controls across all views.

## [0.2.1] — 2026-12-31 (Pre-release)

### Fixed
- Unified branding to `emxinh.house` across installers, window titles, and sidebar.
- Added deep ad-hoc code signing (`codesign --force --deep --sign -`) in the macOS DMG bundler so Apple Silicon never reports the app bundle as modified/damaged.
- Regenerated crisp 2× Retina macOS DMG and minimal Windows NSIS installer artwork.

## [0.2.0] — 2026-12-31 (Pre-release)

### Added
- 3-workspace switcher (*Warehouse*, *Products*, *Finance*), collapsible/resizable sidebar, command palette (`⌘K`), and global keyboard shortcuts.
- Cashflow ledger and custom formula calculator with direct application to SKU prices and order fees.
- Sheet-2 batch summary overview, bulk order entry grid, bulk SKU matrix grid, and customizable settings modal.

## [0.1.0] — 2026-12-31 (Pre-release)

### Added
- Initial local-first desktop app with Tauri v2, Rust Modular Monolith, embedded SQLite (`sqlx`), and React + TypeScript + TailwindCSS.
- Core modules: import batches, shop purchase orders, weight-based transit shipping allocation, products/SKUs, inventory ledger, offline retail POS, `.xlsx` import/export, bilingual VI/EN UI, Light/Dark themes, and local backup/restore.
