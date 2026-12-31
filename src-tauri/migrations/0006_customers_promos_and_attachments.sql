-- Customers, Promotions, Sales Invoice metadata, and Product Cover Images.

CREATE TABLE IF NOT EXISTS customers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    phone TEXT,
    social_handle TEXT,
    address TEXT,
    note TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_customers_phone ON customers(phone);
CREATE INDEX IF NOT EXISTS idx_customers_name ON customers(name);

CREATE TABLE IF NOT EXISTS promotions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    code TEXT,
    discount_type TEXT NOT NULL DEFAULT 'percent'
        CHECK (discount_type IN ('percent', 'fixed_vnd')),
    discount_value INTEGER NOT NULL CHECK (discount_value >= 0),
    min_order_vnd INTEGER NOT NULL DEFAULT 0 CHECK (min_order_vnd >= 0),
    active INTEGER NOT NULL DEFAULT 1,
    starts_at TEXT,
    ends_at TEXT,
    note TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_promotions_active ON promotions(active);

ALTER TABLE sales_orders ADD COLUMN customer_id INTEGER REFERENCES customers(id) ON DELETE SET NULL;
ALTER TABLE sales_orders ADD COLUMN promotion_id INTEGER REFERENCES promotions(id) ON DELETE SET NULL;
ALTER TABLE sales_orders ADD COLUMN invoice_code TEXT;
ALTER TABLE sales_orders ADD COLUMN payment_method TEXT NOT NULL DEFAULT 'cash';

ALTER TABLE products ADD COLUMN cover_image_path TEXT;
