-- Boutique operational calendar events (shop events, promotions, holidays, import reminders).

CREATE TABLE IF NOT EXISTS calendar_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'shop_event'
        CHECK (category IN ('shop_event', 'promotion', 'holiday', 'import_order', 'restock', 'reminder')),
    start_date TEXT NOT NULL,                  -- YYYY-MM-DD
    end_date TEXT,                             -- optional YYYY-MM-DD for multi-day events
    start_time TEXT,                           -- optional HH:MM
    end_time TEXT,                             -- optional HH:MM
    all_day INTEGER NOT NULL DEFAULT 1,
    color TEXT,                                -- optional hex/token override
    location TEXT,                             -- optional channel/place e.g. TikTok Live, Studio
    note TEXT,
    is_done INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_calendar_events_dates ON calendar_events(start_date, end_date);
CREATE INDEX IF NOT EXISTS idx_calendar_events_category ON calendar_events(category);
