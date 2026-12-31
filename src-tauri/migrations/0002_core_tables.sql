-- Core schema for Em Xinh House (Local-first SQLite).
-- All monetary amounts are stored as INTEGER:
--   *_vnd     : whole Vietnamese đồng (i64)
--   *_cny_fen : Chinese yuan in fen, 1 CNY = 100 fen (i64)
-- Quantities are INTEGER; weight is stored in grams (weight_g) to avoid floats.

-- 1. Import batches (Đợt hàng nhập)
CREATE TABLE IF NOT EXISTS import_batches (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    batch_code TEXT NOT NULL UNIQUE,           -- e.g. "DOT-1", "DOT-2"
    sub_batch TEXT,                            -- optional sub-batch label e.g. "1-1", "6-2"
    platform TEXT NOT NULL DEFAULT 'taobao',   -- 'taobao' | '1688' | 'other'
    ordered_at TEXT,                           -- ISO-8601 datetime string
    received_at TEXT,                          -- ISO-8601 datetime string
    description TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 2. Transit tracking codes per batch (1-N), supporting weight-based shipping allocation
CREATE TABLE IF NOT EXISTS batch_tracking_codes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    batch_id INTEGER NOT NULL REFERENCES import_batches(id) ON DELETE CASCADE,
    tracking_code TEXT NOT NULL,
    first_kg_fee_cny_fen INTEGER,
    extra_kg_fee_cny_fen INTEGER,
    other_tax_cny_fen INTEGER,
    total_weight_g INTEGER,
    total_shipping_cny_fen INTEGER,
    total_shipping_vnd INTEGER,
    note TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE (batch_id, tracking_code)
);

-- 3. Shop purchase orders within a batch
CREATE TABLE IF NOT EXISTS purchase_orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    batch_id INTEGER NOT NULL REFERENCES import_batches(id) ON DELETE CASCADE,
    tracking_code_id INTEGER REFERENCES batch_tracking_codes(id) ON DELETE SET NULL,
    shop_order_code TEXT,
    shop_name TEXT,
    status TEXT NOT NULL DEFAULT 'ordered'
        CHECK (status IN ('ordered', 'in_transit', 'received', 'cancelled')),
    paid_vnd INTEGER NOT NULL DEFAULT 0,
    payment_fee_vnd INTEGER NOT NULL DEFAULT 0,
    domestic_shipping_cny_fen INTEGER NOT NULL DEFAULT 0,
    transit_shipping_cny_fen INTEGER NOT NULL DEFAULT 0,
    transit_shipping_vnd INTEGER NOT NULL DEFAULT 0,
    weight_g INTEGER,
    weight_share_bps INTEGER,                  -- basis points (10000 = 100.00%)
    seller_note TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_purchase_orders_batch_id ON purchase_orders(batch_id);
CREATE INDEX IF NOT EXISTS idx_purchase_orders_status ON purchase_orders(status);

-- 4. Discounts / vouchers per purchase order (replaces manual "=14.4+2.09" formulas)
CREATE TABLE IF NOT EXISTS order_discounts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER NOT NULL REFERENCES purchase_orders(id) ON DELETE CASCADE,
    discount_type TEXT NOT NULL DEFAULT 'voucher'
        CHECK (discount_type IN ('voucher', 'shipping', 'other')),
    amount_cny_fen INTEGER NOT NULL CHECK (amount_cny_fen >= 0),
    note TEXT
);

CREATE INDEX IF NOT EXISTS idx_order_discounts_order_id ON order_discounts(order_id);

-- 5. Products (parent design/model) & SKU variants (product × color × size)
CREATE TABLE IF NOT EXISTS products (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    category TEXT,
    description TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS product_variants (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    sku_code TEXT UNIQUE,
    color TEXT NOT NULL DEFAULT '',
    size TEXT NOT NULL DEFAULT 'Freesize',
    stock_qty INTEGER NOT NULL DEFAULT 0,
    default_sale_price_vnd INTEGER,
    last_unit_cost_vnd INTEGER,
    image_path TEXT,
    note TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE (product_id, color, size)
);

CREATE INDEX IF NOT EXISTS idx_product_variants_product_id ON product_variants(product_id);

-- 6. Individual SKU lines inside a purchase order
CREATE TABLE IF NOT EXISTS purchase_order_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER NOT NULL REFERENCES purchase_orders(id) ON DELETE CASCADE,
    variant_id INTEGER NOT NULL REFERENCES product_variants(id) ON DELETE RESTRICT,
    qty INTEGER NOT NULL CHECK (qty > 0),
    unit_price_cny_fen INTEGER NOT NULL DEFAULT 0,
    unit_discounted_cny_fen INTEGER NOT NULL DEFAULT 0,
    allocated_cost_vnd_original INTEGER,
    allocated_cost_vnd_net INTEGER,
    item_status TEXT NOT NULL DEFAULT 'ok'
        CHECK (item_status IN ('ok', 'defective', 'missing', 'cancelled')),
    quality_note TEXT
);

CREATE INDEX IF NOT EXISTS idx_po_items_order_id ON purchase_order_items(order_id);
CREATE INDEX IF NOT EXISTS idx_po_items_variant_id ON purchase_order_items(variant_id);

-- 7. Offline retail sales orders (MVP export flow)
CREATE TABLE IF NOT EXISTS sales_orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    sold_at TEXT NOT NULL DEFAULT (datetime('now')),
    total_vnd INTEGER NOT NULL DEFAULT 0,
    discount_vnd INTEGER NOT NULL DEFAULT 0,
    note TEXT,
    status TEXT NOT NULL DEFAULT 'completed'
        CHECK (status IN ('completed', 'voided')),
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS sales_order_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    sales_order_id INTEGER NOT NULL REFERENCES sales_orders(id) ON DELETE CASCADE,
    variant_id INTEGER NOT NULL REFERENCES product_variants(id) ON DELETE RESTRICT,
    qty INTEGER NOT NULL CHECK (qty > 0),
    unit_sale_price_vnd INTEGER NOT NULL CHECK (unit_sale_price_vnd >= 0),
    unit_cost_vnd_snapshot INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_sales_order_items_order_id ON sales_order_items(sales_order_id);
CREATE INDEX IF NOT EXISTS idx_sales_order_items_variant_id ON sales_order_items(variant_id);

-- 8. Immutable stock movement ledger (extensible reasons for future phases)
CREATE TABLE IF NOT EXISTS stock_movements (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    variant_id INTEGER NOT NULL REFERENCES product_variants(id) ON DELETE RESTRICT,
    movement_type TEXT NOT NULL CHECK (movement_type IN ('in', 'out')),
    reason TEXT NOT NULL CHECK (reason IN (
        'IMPORT',
        'CANCEL_ORDER',
        'SALE_OFFLINE',
        'RETURN_CUSTOMER',
        'SAMPLE_LIVE',
        'DAMAGED',
        'STOCKTAKE_ADJUST'
    )),
    qty_delta INTEGER NOT NULL CHECK (qty_delta != 0),
    unit_cost_vnd INTEGER,
    ref_type TEXT,                             -- e.g. 'purchase_order', 'sales_order'
    ref_id INTEGER,
    note TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_stock_movements_variant_id ON stock_movements(variant_id);
CREATE INDEX IF NOT EXISTS idx_stock_movements_ref ON stock_movements(ref_type, ref_id);

-- 9. Excel / Google Sheet import logs (prevents accidental duplicate imports)
CREATE TABLE IF NOT EXISTS import_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    file_name TEXT NOT NULL,
    file_hash TEXT NOT NULL,
    template_type TEXT NOT NULL,               -- 'legacy_gsheet' | 'standard'
    batches_imported INTEGER NOT NULL DEFAULT 0,
    orders_imported INTEGER NOT NULL DEFAULT 0,
    items_imported INTEGER NOT NULL DEFAULT 0,
    backup_file TEXT,
    imported_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_import_logs_hash ON import_logs(file_hash);

-- 10. File attachments stored under <data_root>/attachments/
CREATE TABLE IF NOT EXISTS attachments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    entity_type TEXT NOT NULL CHECK (entity_type IN ('batch', 'purchase_order', 'product', 'sales_order')),
    entity_id INTEGER NOT NULL,
    relative_path TEXT NOT NULL,
    original_name TEXT NOT NULL,
    mime_type TEXT,
    size_bytes INTEGER,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_attachments_entity ON attachments(entity_type, entity_id);
