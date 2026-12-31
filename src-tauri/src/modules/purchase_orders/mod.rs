//! Shop purchase orders, discounts/vouchers, exchange rate, cost allocation, and shipping split.

use serde::{Deserialize, Serialize};
use sqlx::{FromRow, SqlitePool};

use crate::domain::pricing::{
    self, ItemCostInput, OrderPricingSummary, WeightAllocation,
};
use crate::domain::AppError;
use crate::modules::{inventory, products};

const VALID_STATUSES: [&str; 4] = ["ordered", "in_transit", "received", "cancelled"];
const VALID_DISCOUNT_TYPES: [&str; 3] = ["voucher", "shipping", "other"];
const VALID_ITEM_STATUSES: [&str; 4] = ["ok", "defective", "missing", "cancelled"];

#[derive(Debug, Clone, Serialize, FromRow)]
pub struct PurchaseOrder {
    pub id: i64,
    pub batch_id: i64,
    pub tracking_code_id: Option<i64>,
    pub shop_order_code: Option<String>,
    pub shop_name: Option<String>,
    pub status: String,
    pub paid_vnd: i64,
    pub payment_fee_vnd: i64,
    pub domestic_shipping_cny_fen: i64,
    pub transit_shipping_cny_fen: i64,
    pub transit_shipping_vnd: i64,
    pub weight_g: Option<i64>,
    pub weight_share_bps: Option<i64>,
    pub seller_note: Option<String>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, FromRow)]
pub struct OrderDiscount {
    pub id: i64,
    pub order_id: i64,
    pub discount_type: String,
    pub amount_cny_fen: i64,
    pub note: Option<String>,
}

#[derive(Debug, Clone, Serialize, FromRow)]
pub struct PurchaseOrderItemView {
    pub id: i64,
    pub order_id: i64,
    pub variant_id: i64,
    pub product_name: String,
    pub color: String,
    pub size: String,
    pub qty: i64,
    pub unit_price_cny_fen: i64,
    pub unit_discounted_cny_fen: i64,
    pub allocated_cost_vnd_original: Option<i64>,
    pub allocated_cost_vnd_net: Option<i64>,
    pub item_status: String,
    pub quality_note: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct PurchaseOrderDetail {
    pub order: PurchaseOrder,
    pub discounts: Vec<OrderDiscount>,
    pub items: Vec<PurchaseOrderItemView>,
    pub pricing: OrderPricingSummary,
}

#[derive(Debug, Clone, Deserialize)]
pub struct PurchaseOrderInput {
    pub batch_id: i64,
    pub tracking_code_id: Option<i64>,
    pub shop_order_code: Option<String>,
    pub shop_name: Option<String>,
    pub status: Option<String>,
    pub paid_vnd: i64,
    pub payment_fee_vnd: Option<i64>,
    pub domestic_shipping_cny_fen: Option<i64>,
    pub transit_shipping_cny_fen: Option<i64>,
    pub transit_shipping_vnd: Option<i64>,
    pub weight_g: Option<i64>,
    pub seller_note: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct OrderDiscountInput {
    pub discount_type: String,
    pub amount_cny_fen: i64,
    pub note: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct AddOrderItemInput {
    pub order_id: i64,
    /// Either provide an existing `variant_id`, or provide `product_name` (+ optional color/size)
    /// to automatically find/create the product and SKU variant.
    pub variant_id: Option<i64>,
    pub product_name: Option<String>,
    pub color: Option<String>,
    pub size: Option<String>,
    pub qty: i64,
    pub unit_price_cny_fen: i64,
    pub unit_discounted_cny_fen: Option<i64>,
    pub item_status: Option<String>,
    pub quality_note: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct UpdateOrderItemInput {
    pub qty: Option<i64>,
    pub unit_price_cny_fen: Option<i64>,
    pub unit_discounted_cny_fen: Option<i64>,
    pub item_status: Option<String>,
    pub quality_note: Option<String>,
}

fn validate_status(status: &str) -> Result<String, AppError> {
    let s = status.trim().to_lowercase();
    if VALID_STATUSES.contains(&s.as_str()) {
        Ok(s)
    } else {
        Err(AppError::Validation(format!(
            "Trạng thái đơn không hợp lệ: {status}"
        )))
    }
}

fn validate_item_status(status: &str) -> Result<String, AppError> {
    let s = status.trim().to_lowercase();
    if VALID_ITEM_STATUSES.contains(&s.as_str()) {
        Ok(s)
    } else {
        Err(AppError::Validation(format!(
            "Trạng thái sản phẩm không hợp lệ: {status}"
        )))
    }
}

pub async fn list_orders_by_batch(
    pool: &SqlitePool,
    batch_id: i64,
) -> Result<Vec<PurchaseOrder>, AppError> {
    let rows = sqlx::query_as::<_, PurchaseOrder>(
        r#"
        SELECT
            id, batch_id, tracking_code_id, shop_order_code, shop_name, status,
            paid_vnd, payment_fee_vnd, domestic_shipping_cny_fen,
            transit_shipping_cny_fen, transit_shipping_vnd,
            weight_g, weight_share_bps, seller_note, created_at, updated_at
        FROM purchase_orders
        WHERE batch_id = ?
        ORDER BY id ASC
        "#,
    )
    .bind(batch_id)
    .fetch_all(pool)
    .await?;

    Ok(rows)
}

pub async fn get_order(pool: &SqlitePool, order_id: i64) -> Result<PurchaseOrder, AppError> {
    sqlx::query_as::<_, PurchaseOrder>(
        r#"
        SELECT
            id, batch_id, tracking_code_id, shop_order_code, shop_name, status,
            paid_vnd, payment_fee_vnd, domestic_shipping_cny_fen,
            transit_shipping_cny_fen, transit_shipping_vnd,
            weight_g, weight_share_bps, seller_note, created_at, updated_at
        FROM purchase_orders
        WHERE id = ?
        "#,
    )
    .bind(order_id)
    .fetch_optional(pool)
    .await?
    .ok_or_else(|| AppError::NotFound(format!("Không tìm thấy đơn shop #{order_id}")))
}

pub async fn get_order_detail(
    pool: &SqlitePool,
    order_id: i64,
) -> Result<PurchaseOrderDetail, AppError> {
    let order = get_order(pool, order_id).await?;

    let discounts = sqlx::query_as::<_, OrderDiscount>(
        "SELECT id, order_id, discount_type, amount_cny_fen, note FROM order_discounts WHERE order_id = ? ORDER BY id ASC",
    )
    .bind(order_id)
    .fetch_all(pool)
    .await?;

    let items = sqlx::query_as::<_, PurchaseOrderItemView>(
        r#"
        SELECT
            i.id, i.order_id, i.variant_id,
            p.name AS product_name, v.color, v.size,
            i.qty, i.unit_price_cny_fen, i.unit_discounted_cny_fen,
            i.allocated_cost_vnd_original, i.allocated_cost_vnd_net,
            i.item_status, i.quality_note
        FROM purchase_order_items i
        JOIN product_variants v ON v.id = i.variant_id
        JOIN products p ON p.id = v.product_id
        WHERE i.order_id = ?
        ORDER BY i.id ASC
        "#,
    )
    .bind(order_id)
    .fetch_all(pool)
    .await?;

    let items_gross: i64 = items
        .iter()
        .map(|i| i.unit_price_cny_fen.saturating_mul(i.qty))
        .sum();
    let items_disc: i64 = items
        .iter()
        .map(|i| {
            let unit = if i.unit_discounted_cny_fen > 0 {
                i.unit_discounted_cny_fen
            } else {
                i.unit_price_cny_fen
            };
            unit.saturating_mul(i.qty)
        })
        .sum();
    let total_discount: i64 = discounts.iter().map(|d| d.amount_cny_fen).sum();

    let pricing = pricing::compute_order_pricing(
        order.paid_vnd,
        order.payment_fee_vnd,
        items_gross,
        items_disc,
        total_discount,
        order.domestic_shipping_cny_fen,
        order.transit_shipping_cny_fen,
        order.transit_shipping_vnd,
    );

    Ok(PurchaseOrderDetail {
        order,
        discounts,
        items,
        pricing,
    })
}

pub async fn create_purchase_order(
    pool: &SqlitePool,
    input: PurchaseOrderInput,
) -> Result<PurchaseOrderDetail, AppError> {
    let status = validate_status(input.status.as_deref().unwrap_or("ordered"))?;

    let id = sqlx::query_scalar::<_, i64>(
        r#"
        INSERT INTO purchase_orders (
            batch_id, tracking_code_id, shop_order_code, shop_name, status,
            paid_vnd, payment_fee_vnd, domestic_shipping_cny_fen,
            transit_shipping_cny_fen, transit_shipping_vnd,
            weight_g, seller_note
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        RETURNING id
        "#,
    )
    .bind(input.batch_id)
    .bind(input.tracking_code_id)
    .bind(input.shop_order_code.as_deref().map(str::trim).filter(|s| !s.is_empty()))
    .bind(input.shop_name.as_deref().map(str::trim).filter(|s| !s.is_empty()))
    .bind(status)
    .bind(input.paid_vnd)
    .bind(input.payment_fee_vnd.unwrap_or(0))
    .bind(input.domestic_shipping_cny_fen.unwrap_or(0))
    .bind(input.transit_shipping_cny_fen.unwrap_or(0))
    .bind(input.transit_shipping_vnd.unwrap_or(0))
    .bind(input.weight_g)
    .bind(input.seller_note)
    .fetch_one(pool)
    .await?;

    get_order_detail(pool, id).await
}

pub async fn update_purchase_order(
    pool: &SqlitePool,
    order_id: i64,
    input: PurchaseOrderInput,
) -> Result<PurchaseOrderDetail, AppError> {
    let status = validate_status(input.status.as_deref().unwrap_or("ordered"))?;

    let res = sqlx::query(
        r#"
        UPDATE purchase_orders
        SET tracking_code_id = ?,
            shop_order_code = ?,
            shop_name = ?,
            status = ?,
            paid_vnd = ?,
            payment_fee_vnd = ?,
            domestic_shipping_cny_fen = ?,
            transit_shipping_cny_fen = ?,
            transit_shipping_vnd = ?,
            weight_g = ?,
            seller_note = ?,
            updated_at = datetime('now')
        WHERE id = ?
        "#,
    )
    .bind(input.tracking_code_id)
    .bind(input.shop_order_code.as_deref().map(str::trim).filter(|s| !s.is_empty()))
    .bind(input.shop_name.as_deref().map(str::trim).filter(|s| !s.is_empty()))
    .bind(status)
    .bind(input.paid_vnd)
    .bind(input.payment_fee_vnd.unwrap_or(0))
    .bind(input.domestic_shipping_cny_fen.unwrap_or(0))
    .bind(input.transit_shipping_cny_fen.unwrap_or(0))
    .bind(input.transit_shipping_vnd.unwrap_or(0))
    .bind(input.weight_g)
    .bind(input.seller_note)
    .bind(order_id)
    .execute(pool)
    .await?;

    if res.rows_affected() == 0 {
        return Err(AppError::NotFound(format!("Không tìm thấy đơn shop #{order_id}")));
    }

    recalculate_order_costs(pool, order_id).await
}

pub async fn delete_purchase_order(pool: &SqlitePool, order_id: i64) -> Result<(), AppError> {
    let mut tx = pool.begin().await?;
    // Reverse any imported stock before deleting the order (fails if already sold).
    inventory::sync_purchase_order_stock(&mut tx, order_id, true).await?;

    let res = sqlx::query("DELETE FROM purchase_orders WHERE id = ?")
        .bind(order_id)
        .execute(&mut *tx)
        .await?;
    if res.rows_affected() == 0 {
        return Err(AppError::NotFound(format!("Không tìm thấy đơn shop #{order_id}")));
    }
    tx.commit().await?;
    Ok(())
}

pub async fn replace_order_discounts(
    pool: &SqlitePool,
    order_id: i64,
    discounts: Vec<OrderDiscountInput>,
) -> Result<PurchaseOrderDetail, AppError> {
    // Ensure order exists first
    let _ = get_order(pool, order_id).await?;

    let mut tx = pool.begin().await?;
    sqlx::query("DELETE FROM order_discounts WHERE order_id = ?")
        .bind(order_id)
        .execute(&mut *tx)
        .await?;

    for d in discounts {
        let dtype = d.discount_type.trim().to_lowercase();
        if !VALID_DISCOUNT_TYPES.contains(&dtype.as_str()) {
            return Err(AppError::Validation(format!(
                "Loại giảm giá không hợp lệ: {}",
                d.discount_type
            )));
        }
        if d.amount_cny_fen < 0 {
            return Err(AppError::Validation("Số tiền giảm giá không được âm".into()));
        }

        sqlx::query(
            "INSERT INTO order_discounts (order_id, discount_type, amount_cny_fen, note) VALUES (?, ?, ?, ?)",
        )
        .bind(order_id)
        .bind(dtype)
        .bind(d.amount_cny_fen)
        .bind(d.note)
        .execute(&mut *tx)
        .await?;
    }

    tx.commit().await?;
    recalculate_order_costs(pool, order_id).await
}

pub async fn add_order_item(
    pool: &SqlitePool,
    input: AddOrderItemInput,
) -> Result<PurchaseOrderDetail, AppError> {
    if input.qty <= 0 {
        return Err(AppError::Validation("Số lượng phải lớn hơn 0".into()));
    }

    let variant_id = match input.variant_id {
        Some(id) => id,
        None => {
            let name = input
                .product_name
                .as_deref()
                .ok_or_else(|| {
                    AppError::Validation("Cần chọn biến thể SKU hoặc nhập tên sản phẩm".into())
                })?;
            products::find_or_create_variant(
                pool,
                name,
                input.color.as_deref(),
                input.size.as_deref(),
            )
            .await?
            .id
        }
    };

    let item_status = validate_item_status(input.item_status.as_deref().unwrap_or("ok"))?;
    let unit_disc = input
        .unit_discounted_cny_fen
        .unwrap_or(input.unit_price_cny_fen);

    sqlx::query(
        r#"
        INSERT INTO purchase_order_items (
            order_id, variant_id, qty, unit_price_cny_fen, unit_discounted_cny_fen,
            item_status, quality_note
        )
        VALUES (?, ?, ?, ?, ?, ?, ?)
        "#,
    )
    .bind(input.order_id)
    .bind(variant_id)
    .bind(input.qty)
    .bind(input.unit_price_cny_fen)
    .bind(unit_disc)
    .bind(item_status)
    .bind(input.quality_note)
    .execute(pool)
    .await?;

    recalculate_order_costs(pool, input.order_id).await
}

pub async fn update_order_item(
    pool: &SqlitePool,
    item_id: i64,
    input: UpdateOrderItemInput,
) -> Result<PurchaseOrderDetail, AppError> {
    let row = sqlx::query_as::<_, (i64, i64, i64, i64, String, Option<String>)>(
        r#"
        SELECT order_id, qty, unit_price_cny_fen, unit_discounted_cny_fen, item_status, quality_note
        FROM purchase_order_items
        WHERE id = ?
        "#,
    )
    .bind(item_id)
    .fetch_optional(pool)
    .await?
    .ok_or_else(|| AppError::NotFound(format!("Không tìm thấy dòng sản phẩm #{item_id}")))?;

    let (order_id, cur_qty, cur_price, cur_disc, cur_status, cur_note) = row;
    let qty = input.qty.unwrap_or(cur_qty);
    if qty <= 0 {
        return Err(AppError::Validation("Số lượng phải lớn hơn 0".into()));
    }
    let item_status = match input.item_status {
        Some(s) => validate_item_status(&s)?,
        None => cur_status,
    };

    sqlx::query(
        r#"
        UPDATE purchase_order_items
        SET qty = ?,
            unit_price_cny_fen = ?,
            unit_discounted_cny_fen = ?,
            item_status = ?,
            quality_note = ?
        WHERE id = ?
        "#,
    )
    .bind(qty)
    .bind(input.unit_price_cny_fen.unwrap_or(cur_price))
    .bind(input.unit_discounted_cny_fen.unwrap_or(cur_disc))
    .bind(item_status)
    .bind(input.quality_note.or(cur_note))
    .bind(item_id)
    .execute(pool)
    .await?;

    recalculate_order_costs(pool, order_id).await
}

pub async fn delete_order_item(pool: &SqlitePool, item_id: i64) -> Result<PurchaseOrderDetail, AppError> {
    let order_id = sqlx::query_scalar::<_, i64>(
        "SELECT order_id FROM purchase_order_items WHERE id = ?",
    )
    .bind(item_id)
    .fetch_optional(pool)
    .await?
    .ok_or_else(|| AppError::NotFound(format!("Không tìm thấy dòng sản phẩm #{item_id}")))?;

    sqlx::query("DELETE FROM purchase_order_items WHERE id = ?")
        .bind(item_id)
        .execute(pool)
        .await?;

    recalculate_order_costs(pool, order_id).await
}

/// Recomputes and persists allocated original & net VND costs for every SKU line in an order,
/// and updates `product_variants.last_unit_cost_vnd` for non-cancelled orders.
pub async fn recalculate_order_costs(
    pool: &SqlitePool,
    order_id: i64,
) -> Result<PurchaseOrderDetail, AppError> {
    let detail = get_order_detail(pool, order_id).await?;
    let inputs: Vec<ItemCostInput> = detail
        .items
        .iter()
        .map(|it| ItemCostInput {
            item_id: it.id,
            qty: it.qty,
            unit_price_cny_fen: it.unit_price_cny_fen,
            unit_discounted_cny_fen: it.unit_discounted_cny_fen,
        })
        .collect();

    let allocations = pricing::allocate_item_costs(
        detail.pricing.total_cost_vnd,
        detail.pricing.exchange_rate_effective_vnd,
        &inputs,
    );

    let mut tx = pool.begin().await?;
    for (item, alloc) in detail.items.iter().zip(allocations.iter()) {
        sqlx::query(
            r#"
            UPDATE purchase_order_items
            SET allocated_cost_vnd_original = ?,
                allocated_cost_vnd_net = ?
            WHERE id = ?
            "#,
        )
        .bind(alloc.allocated_cost_vnd_original)
        .bind(alloc.allocated_cost_vnd_net)
        .bind(alloc.item_id)
        .execute(&mut *tx)
        .await?;

        if detail.order.status != "cancelled" && item.item_status != "cancelled" {
            sqlx::query(
                "UPDATE product_variants SET last_unit_cost_vnd = ?, updated_at = datetime('now') WHERE id = ?",
            )
            .bind(alloc.unit_cost_vnd_net)
            .bind(item.variant_id)
            .execute(&mut *tx)
            .await?;
        }
    }
    // Synchronize sellable stock & ledger idempotently with order status ('received' vs others).
    inventory::sync_purchase_order_stock(&mut tx, order_id, false).await?;
    tx.commit().await?;

    get_order_detail(pool, order_id).await
}

/// Splits a tracking package's total transit shipping across all linked non-cancelled orders
/// proportionally by `weight_g`, persists the shares, and recalculates each order's item costs.
pub async fn allocate_tracking_shipping(
    pool: &SqlitePool,
    tracking_code_id: i64,
) -> Result<Vec<WeightAllocation>, AppError> {
    let tracking = crate::modules::batches::get_tracking_code(pool, tracking_code_id).await?;
    let total_cny = tracking.total_shipping_cny_fen.unwrap_or(0);
    let total_vnd = tracking.total_shipping_vnd.unwrap_or(0);

    let rows = sqlx::query_as::<_, (i64, i64)>(
        r#"
        SELECT id, COALESCE(weight_g, 0)
        FROM purchase_orders
        WHERE tracking_code_id = ? AND status != 'cancelled'
        ORDER BY id ASC
        "#,
    )
    .bind(tracking_code_id)
    .fetch_all(pool)
    .await?;

    if rows.is_empty() {
        return Err(AppError::Validation(
            "Chưa có đơn hàng nào gắn với mã tổng trung chuyển này".into(),
        ));
    }

    let allocations = pricing::allocate_weight_shipping(total_cny, total_vnd, &rows);

    let mut tx = pool.begin().await?;
    for a in &allocations {
        sqlx::query(
            r#"
            UPDATE purchase_orders
            SET weight_share_bps = ?,
                transit_shipping_cny_fen = ?,
                transit_shipping_vnd = ?,
                updated_at = datetime('now')
            WHERE id = ?
            "#,
        )
        .bind(a.weight_share_bps)
        .bind(a.transit_shipping_cny_fen)
        .bind(a.transit_shipping_vnd)
        .bind(a.order_id)
        .execute(&mut *tx)
        .await?;
    }
    tx.commit().await?;

    for a in &allocations {
        let _ = recalculate_order_costs(pool, a.order_id).await?;
    }

    Ok(allocations)
}
