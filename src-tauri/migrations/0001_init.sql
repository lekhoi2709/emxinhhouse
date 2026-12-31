-- Initial SQLite pragmas and schema foundation (Stage 1).
-- Core tables will be added incrementally as each module is implemented.

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS app_meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
