-- Cashflow management (Quản lý thu chi) & user-defined Custom Formulas (Calculator module).

CREATE TABLE IF NOT EXISTS cashflow_entries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    entry_type TEXT NOT NULL CHECK (entry_type IN ('income', 'expense')),
    category TEXT NOT NULL DEFAULT 'other',
    amount_vnd INTEGER NOT NULL CHECK (amount_vnd >= 0),
    occurred_at TEXT NOT NULL DEFAULT (datetime('now')),
    note TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_cashflow_occurred_at
    ON cashflow_entries(occurred_at DESC, id DESC);

CREATE TABLE IF NOT EXISTS custom_formulas (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    expression TEXT NOT NULL,
    description TEXT,
    target_scope TEXT NOT NULL DEFAULT 'standalone'
        CHECK (target_scope IN (
            'standalone',
            'variant_sale_price',
            'order_payment_fee',
            'order_transit_shipping',
            'cashflow_expense',
            'cashflow_income'
        )),
    unit_label TEXT NOT NULL DEFAULT '₫',
    variables_json TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Seed practical boutique formulas on first migration (user can edit, clone, or delete any of them).
INSERT INTO custom_formulas (name, expression, description, target_scope, unit_label, variables_json)
SELECT
    'Định giá bán theo % lợi nhuận',
    'round(unit_cost * (1 + margin_pct / 100) / 1000) * 1000',
    'Tính giá bán lẻ làm tròn nghìn đồng từ giá vốn thực và biên lợi nhuận mong muốn.',
    'variant_sale_price',
    '₫',
    '[{"key":"unit_cost","label":"Giá vốn (₫)","defaultValue":200000},{"key":"margin_pct","label":"% Lợi nhuận","defaultValue":45}]'
WHERE NOT EXISTS (SELECT 1 FROM custom_formulas);

INSERT INTO custom_formulas (name, expression, description, target_scope, unit_label, variables_json)
SELECT
    'Tính ship 1688 theo cân nặng',
    'first_kg + max(0, ceil(weight_kg) - 1) * extra_kg + tax',
    'Tổng ship trung chuyển (¥) gồm kg đầu, các kg thêm làm tròn lên và thuế/phí khác.',
    'standalone',
    '¥',
    '[{"key":"weight_kg","label":"Tổng cân (kg)","defaultValue":6.5},{"key":"first_kg","label":"Kg đầu (¥)","defaultValue":7.5},{"key":"extra_kg","label":"Kg thêm (¥)","defaultValue":8},{"key":"tax","label":"Thuế khác (¥)","defaultValue":0.5}]'
WHERE (SELECT COUNT(*) FROM custom_formulas) = 1;

INSERT INTO custom_formulas (name, expression, description, target_scope, unit_label, variables_json)
SELECT
    'Tính phí chuyển đổi ngoại tệ',
    'round(paid_vnd * fee_pct / (100 + fee_pct))',
    'Tách phí thanh toán thẻ/Alipay (₫) từ tổng tiền VND thực trả.',
    'order_payment_fee',
    '₫',
    '[{"key":"paid_vnd","label":"Tiền thực trả (₫)","defaultValue":500000},{"key":"fee_pct","label":"% Phí CĐ","defaultValue":3}]'
WHERE (SELECT COUNT(*) FROM custom_formulas) = 2;

INSERT INTO custom_formulas (name, expression, description, target_scope, unit_label, variables_json)
SELECT
    'Cân nặng quy đổi thể tích (kg)',
    'round((length_cm * width_cm * height_cm / 6000) * 1000) / 1000',
    'Tính cân quy đổi từ kích thước kiện hàng (D × R × C / 6000).',
    'standalone',
    'kg',
    '[{"key":"length_cm","label":"Dài (cm)","defaultValue":52},{"key":"width_cm","label":"Rộng (cm)","defaultValue":46},{"key":"height_cm","label":"Cao (cm)","defaultValue":11}]'
WHERE (SELECT COUNT(*) FROM custom_formulas) = 3;
