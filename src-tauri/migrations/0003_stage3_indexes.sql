-- Stage 3 performance indexes for inventory queries, stock ledger, and sales history.

CREATE INDEX IF NOT EXISTS idx_product_variants_stock_qty
    ON product_variants(stock_qty);

CREATE INDEX IF NOT EXISTS idx_stock_movements_created_at
    ON stock_movements(created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_stock_movements_variant_created
    ON stock_movements(variant_id, created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_sales_orders_sold_at_status
    ON sales_orders(status, sold_at DESC, id DESC);
