# ADR 0001: Local-first Desktop App with Tauri v2, Rust, React, and SQLite

- **Status:** Accepted
- **Date:** 2026-12-31

## Context

**emxinh.house** is a personal at-home fashion boutique that previously tracked import orders manually in Google Sheets. The shop owner needs a **100% local desktop application** that opens and runs immediately on both **macOS** and **Windows**, storing all data (database, photos, receipts, exports, and backups) inside a single user-selected folder on the computer.

## Decision

1. **Desktop Shell & Backend:** Use **Tauri v2** + **Rust** structured as a **Modular Monolith** (single native binary, no microservices).
2. **Frontend:** Use **React + TypeScript + Vite + TailwindCSS**.
3. **Database:** Use embedded **SQLite** via `sqlx`, stored at `<data_root>/data/inventory.db`, kept behind repository helpers so the storage adapter can be swapped later if needed.
4. **Files & Backups:** Store all business data inside a user-chosen `data_root` directory (`data/`, `backups/`, `attachments/`, `exports/`), with automatic SQLite backups before major imports and on demand.
5. **Monetary Precision:** Never use floating-point types (`f32`/`f64`) for currency; represent VND as integer đồng (`i64`) and CNY as integer `fen` (`i64`, 1 CNY = 100 fen) with explicit rounding and remainder allocation.

## Why SQLite Instead of PostgreSQL

- **Zero-setup:** No PostgreSQL server installation, Docker runtime, background daemon, ports, or credentials to configure on a personal laptop.
- **Portable backups:** A single `.db` file inside one folder makes backing up or moving machines a simple folder copy.
- **Local performance:** Sub-millisecond local reads/writes and full ACID transactions are more than sufficient for a personal boutique.

## Consequences & Evolution Paths

- **Home Wi-Fi (LAN) phone access:** An optional embedded HTTP server (`axum`) can be enabled inside the Tauri backend to serve phones on the local network against the same SQLite database.
- **Standalone mobile app:** Tauri v2 supports compiling iOS and Android targets from the same React + Rust codebase.
- **Multi-user / Cloud scaling:** If simultaneous remote writes across multiple devices are ever required, only the repository layer needs a PostgreSQL adapter — domain modules remain unchanged.
