//! Current inventory balances, stock movement ledger, and idempotent PO stock synchronization.

use std::collections::{BTreeMap, HashMap};

use serde::Serialize;
use sqlx::{FromRow, Sqlite, SqlitePool, Transaction};

use crate::domain::AppError;

#[derive(Debug, Clone, Serialize, FromRow)]
pub struct InventoryItem {
    pub variant_id: i64,
    pub product_id: i64,
    pub product_name: String,
    pub category: Option<String>,
    pub sku_code: Option<String>,
    pub color: String,
    pub size: String,
    pub stock_qty: i64,
    pub last_unit_cost_vnd: Option<i64>,
    pub default_sale_price_vnd: Option<i64>,
    pub inventory_value_vnd: i64,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct InventorySummary {
    pub total_skus: usize,
    pub total_units: i64,
    pub total_value_vnd: i64,
    pub low_stock_count: usize,
    pub out_of_stock_count: usize,
}

#[derive(Debug, Clone, Serialize)]
pub struct InventoryResponse {
    pub items: Vec<InventoryItem>,
    pub summary: InventorySummary,
}

#[derive(Debug, Clone, Serialize, FromRow)]
pub struct StockMovementView {
    pub id: i64,
    pub variant_id: i64,
    pub product_name: String,
    pub color: String,
    pub size: String,
    pub movement_type: String,
    pub reason: String,
    pub qty_delta: i64,
    pub unit_cost_vnd: Option<i64>,
    pub ref_type: Option<String>,
    pub ref_id: Option<i64>,
    pub note: Option<String>,
    pub created_at: String,
}

/// Lists SKU inventory with optional search and stock filter (`all` | `in_stock` | `low_stock` | `out_of_stock`).
/// Returns items and reconciled summary totals in one pass.
pub async fn list_inventory(
    pool: &SqlitePool,
    search: Option<&str>,
    stock_filter: Option<&str>,
    low_stock_threshold: Option<i64>,
) -> Result<InventoryResponse, AppError> {
    let trimmed = search.unwrap_or("").trim();
    let pattern = format!("%{trimmed}%");
    let filter = stock_filter.unwrap_or("all").trim().to_lowercase();
    let low_thresh = low_stock_threshold.unwrap_or(3).max(1);

    let rows = sqlx::query_as::<_, InventoryItem>(
        r#"
        SELECT
            v.id AS variant_id,
            v.product_id,
            p.name AS product_name,
            p.category,
            v.sku_code,
            v.color,
            v.size,
            v.stock_qty,
            v.last_unit_cost_vnd,
            v.default_sale_price_vnd,
            (v.stock_qty * COALESCE(v.last_unit_cost_vnd, 0)) AS inventory_value_vnd,
            v.updated_at
        FROM product_variants v
        JOIN products p ON p.id = v.product_id
        WHERE (
            ? = ''
            OR p.name LIKE ?
            OR v.color LIKE ?
            OR v.size LIKE ?
            OR COALESCE(v.sku_code, '') LIKE ?
        )
        AND (
            ? = 'all'
            OR (? = 'in_stock' AND v.stock_qty > 0)
            OR (? = 'low_stock' AND v.stock_qty > 0 AND v.stock_qty <= ?)
            OR (? = 'out_of_stock' AND v.stock_qty <= 0)
        )
        ORDER BY v.stock_qty DESC, p.name ASC, v.color ASC, v.size ASC
        "#,
    )
    .bind(trimmed)
    .bind(&pattern)
    .bind(&pattern)
    .bind(&pattern)
    .bind(&pattern)
    .bind(&filter)
    .bind(&filter)
    .bind(&filter)
    .bind(low_thresh)
    .bind(&filter)
    .fetch_all(pool)
    .await?;

    let mut total_units: i64 = 0;
    let mut total_value_vnd: i64 = 0;
    let mut low_stock_count: usize = 0;
    let mut out_of_stock_count: usize = 0;

    for item in &rows {
        total_units += item.stock_qty;
        total_value_vnd += item.inventory_value_vnd;
        if item.stock_qty <= 0 {
            out_of_stock_count += 1;
        } else if item.stock_qty <= low_thresh {
            low_stock_count += 1;
        }
    }

    let summary = InventorySummary {
        total_skus: rows.len(),
        total_units,
        total_value_vnd,
        low_stock_count,
        out_of_stock_count,
    };

    Ok(InventoryResponse {
        items: rows,
        summary,
    })
}

/// Lists immutable stock movement ledger entries (newest first), optionally scoped to one SKU.
pub async fn list_stock_movements(
    pool: &SqlitePool,
    variant_id: Option<i64>,
    limit: Option<i64>,
) -> Result<Vec<StockMovementView>, AppError> {
    let lim = limit.unwrap_or(100).clamp(1, 500);

    let rows = sqlx::query_as::<_, StockMovementView>(
        r#"
        SELECT
            m.id,
            m.variant_id,
            p.name AS product_name,
            v.color,
            v.size,
            m.movement_type,
            m.reason,
            m.qty_delta,
            m.unit_cost_vnd,
            m.ref_type,
            m.ref_id,
            m.note,
            m.created_at
        FROM stock_movements m
        JOIN product_variants v ON v.id = m.variant_id
        JOIN products p ON p.id = v.product_id
        WHERE (? IS NULL OR m.variant_id = ?)
        ORDER BY m.created_at DESC, m.id DESC
        LIMIT ?
        "#,
    )
    .bind(variant_id)
    .bind(variant_id)
    .bind(lim)
    .fetch_all(pool)
    .await?;

    Ok(rows)
}

/// Reconciles `product_variants.stock_qty` and `stock_movements` for a purchase order
/// inside an open SQLite transaction.
///
/// Rules:
/// - When `force_zero` is true (e.g. before deleting the order) or `order.status != 'received'`,
///   the desired imported quantity for every variant from this order is `0`.
/// - When `order.status == 'received'`, only items with `item_status = 'ok'` contribute to
///   sellable `stock_qty` (`defective`, `missing`, `cancelled` do not inflate sellable stock).
/// - Computes `delta = desired - already_recorded` per `variant_id`.
/// - Prevents negative stock if reversing units that were already sold.
pub async fn sync_purchase_order_stock(
    tx: &mut Transaction<'_, Sqlite>,
    order_id: i64,
    force_zero: bool,
) -> Result<(), AppError> {
    let status: Option<String> =
        sqlx::query_scalar("SELECT status FROM purchase_orders WHERE id = ?")
            .bind(order_id)
            .fetch_optional(&mut **tx)
            .await?;

    let is_received = !force_zero && status.as_deref() == Some("received");

    // Desired sellable quantities & representative unit cost per variant_id
    let mut desired: BTreeMap<i64, (i64, Option<i64>)> = BTreeMap::new();
    if is_received {
        let items = sqlx::query_as::<_, (i64, i64, Option<i64>)>(
            r#"
            SELECT variant_id, qty, allocated_cost_vnd_net
            FROM purchase_order_items
            WHERE order_id = ? AND item_status = 'ok'
            "#,
        )
        .bind(order_id)
        .fetch_all(&mut **tx)
        .await?;

        for (variant_id, qty, alloc_net) in items {
            let unit_cost = alloc_net.map(|c| c / qty.max(1));
            let entry = desired.entry(variant_id).or_insert((0, unit_cost));
            entry.0 += qty;
            if entry.1.is_none() {
                entry.1 = unit_cost;
            }
        }
    }

    // Currently recorded net movements for this purchase order
    let recorded_rows = sqlx::query_as::<_, (i64, i64)>(
        r#"
        SELECT variant_id, COALESCE(SUM(qty_delta), 0)
        FROM stock_movements
        WHERE ref_type = 'purchase_order' AND ref_id = ?
        GROUP BY variant_id
        "#,
    )
    .bind(order_id)
    .fetch_all(&mut **tx)
    .await?;

    let recorded: HashMap<i64, i64> = recorded_rows.into_iter().collect();

    // Collect union of all affected variant_ids in deterministic order
    let mut all_variants: BTreeMap<i64, (i64, Option<i64>)> = desired;
    for &variant_id in recorded.keys() {
        all_variants.entry(variant_id).or_insert((0, None));
    }

    for (variant_id, (want_qty, unit_cost)) in all_variants {
        let have_qty = recorded.get(&variant_id).copied().unwrap_or(0);
        let delta = want_qty - have_qty;
        if delta == 0 {
            continue;
        }

        if delta > 0 {
            sqlx::query(
                "UPDATE product_variants SET stock_qty = stock_qty + ?, updated_at = datetime('now') WHERE id = ?",
            )
            .bind(delta)
            .bind(variant_id)
            .execute(&mut **tx)
            .await?;

            sqlx::query(
                r#"
                INSERT INTO stock_movements (
                    variant_id, movement_type, reason, qty_delta, unit_cost_vnd, ref_type, ref_id, note
                )
                VALUES (?, 'in', 'IMPORT', ?, ?, 'purchase_order', ?, ?)
                "#,
            )
            .bind(variant_id)
            .bind(delta)
            .bind(unit_cost)
            .bind(order_id)
            .bind(format!("Nhập kho từ đơn shop #{order_id}"))
            .execute(&mut **tx)
            .await?;
        } else {
            let reduce = -delta;
            let res = sqlx::query(
                "UPDATE product_variants SET stock_qty = stock_qty - ?, updated_at = datetime('now') WHERE id = ? AND stock_qty >= ?",
            )
            .bind(reduce)
            .bind(variant_id)
            .bind(reduce)
            .execute(&mut **tx)
            .await?;

            if res.rows_affected() == 0 {
                let info = sqlx::query_as::<_, (String, String, String, i64)>(
                    r#"
                    SELECT p.name, v.color, v.size, v.stock_qty
                    FROM product_variants v
                    JOIN products p ON p.id = v.product_id
                    WHERE v.id = ?
                    "#,
                )
                .bind(variant_id)
                .fetch_optional(&mut **tx)
                .await?;

                let detail = match info {
                    Some((name, color, size, cur)) => format!(
                        "Không thể giảm/hủy nhập kho cho '{name}' ({color}/{size}): cần trừ {reduce} nhưng tồn hiện tại chỉ còn {cur} (có thể đã xuất bán)."
                    ),
                    None => format!(
                        "Không thể trừ {reduce} sản phẩm cho SKU #{variant_id} vì tồn kho không đủ."
                    ),
                };
                return Err(AppError::Validation(detail));
            }

            sqlx::query(
                r#"
                INSERT INTO stock_movements (
                    variant_id, movement_type, reason, qty_delta, unit_cost_vnd, ref_type, ref_id, note
                )
                VALUES (?, 'out', 'CANCEL_ORDER', ?, ?, 'purchase_order', ?, ?)
                "#,
            )
            .bind(variant_id)
            .bind(delta)
            .bind(unit_cost)
            .bind(order_id)
            .bind(format!("Điều chỉnh/hủy nhập kho đơn shop #{order_id}"))
            .execute(&mut **tx)
            .await?;
        }
    }

    Ok(())
}
