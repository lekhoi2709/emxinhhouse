//! Shop purchase orders, discounts/vouchers, exchange rate, cost allocation, bulk entry, and shipping split.

use serde::{Deserialize, Serialize};
use sqlx::{FromRow, SqlitePool};

use crate::domain::pricing::{self, ItemCostInput, OrderPricingSummary, WeightAllocation};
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
    pub actual_weight_g: Option<i64>,
    pub dimensions_cm: Option<String>,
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
    pub product_id: i64,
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
    pub actual_weight_g: Option<i64>,
    pub dimensions_cm: Option<String>,
    pub seller_note: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct BulkOrderRowInput {
    pub tracking_code_id: Option<i64>,
    pub shop_order_code: Option<String>,
    pub shop_name: Option<String>,
    pub status: Option<String>,
    pub paid_vnd: i64,
    pub payment_fee_vnd: Option<i64>,
    pub domestic_shipping_cny_fen: Option<i64>,
    pub transit_shipping_cny_fen: Option<i64>,
    pub transit_shipping_vnd: Option<i64>,
    pub voucher_cny_fen: Option<i64>,
    pub weight_g: Option<i64>,
    pub product_name: Option<String>,
    pub color: Option<String>,
    pub size: Option<String>,
    pub qty: Option<i64>,
    pub unit_price_cny_fen: Option<i64>,
    pub unit_discounted_cny_fen: Option<i64>,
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
pub struct BulkOrderItemInput {
    pub product_name: String,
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
    pub product_id: Option<i64>,
    pub product_name: Option<String>,
    pub color: Option<String>,
    pub size: Option<String>,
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
            weight_g, actual_weight_g, dimensions_cm, weight_share_bps,
            seller_note, created_at, updated_at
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
            weight_g, actual_weight_g, dimensions_cm, weight_share_bps,
            seller_note, created_at, updated_at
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
            v.product_id, p.name AS product_name, v.color, v.size,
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
            weight_g, actual_weight_g, dimensions_cm, seller_note
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
    .bind(input.actual_weight_g)
    .bind(input.dimensions_cm.as_deref().map(str::trim).filter(|s| !s.is_empty()))
    .bind(input.seller_note)
    .fetch_one(pool)
    .await?;

    get_order_detail(pool, id).await
}

/// Bulk creates multiple shop orders (with optional initial SKU item & voucher) inside one atomic transaction.
pub async fn bulk_create_purchase_orders(
    pool: &SqlitePool,
    batch_id: i64,
    rows: Vec<BulkOrderRowInput>,
) -> Result<Vec<PurchaseOrder>, AppError> {
    if rows.is_empty() {
        return Err(AppError::Validation("Chưa có dòng đơn hàng nào để lưu".into()));
    }

    let mut tx = pool.begin().await?;
    let mut created_ids = Vec::with_capacity(rows.len());

    for row in rows {
        let status = validate_status(row.status.as_deref().unwrap_or("ordered"))?;

        let order_id = sqlx::query_scalar::<_, i64>(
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
        .bind(batch_id)
        .bind(row.tracking_code_id)
        .bind(row.shop_order_code.as_deref().map(str::trim).filter(|s| !s.is_empty()))
        .bind(row.shop_name.as_deref().map(str::trim).filter(|s| !s.is_empty()))
        .bind(&status)
        .bind(row.paid_vnd)
        .bind(row.payment_fee_vnd.unwrap_or(0))
        .bind(row.domestic_shipping_cny_fen.unwrap_or(0))
        .bind(row.transit_shipping_cny_fen.unwrap_or(0))
        .bind(row.transit_shipping_vnd.unwrap_or(0))
        .bind(row.weight_g)
        .bind(row.seller_note.as_deref().map(str::trim).filter(|s| !s.is_empty()))
        .fetch_one(&mut *tx)
        .await?;

        if let Some(voucher) = row.voucher_cny_fen.filter(|&v| v > 0) {
            sqlx::query(
                "INSERT INTO order_discounts (order_id, discount_type, amount_cny_fen, note) VALUES (?, 'voucher', ?, 'Nhập nhanh')",
            )
            .bind(order_id)
            .bind(voucher)
            .execute(&mut *tx)
            .await?;
        }

        if let Some(prod_name) = row.product_name.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
            let color = row.color.as_deref().unwrap_or("").trim();
            let size = {
                let s = row.size.as_deref().unwrap_or("").trim();
                if s.is_empty() { "Freesize" } else { s }
            };

            let product_id = match sqlx::query_scalar::<_, i64>(
                "SELECT id FROM products WHERE LOWER(name) = LOWER(?) LIMIT 1",
            )
            .bind(prod_name)
            .fetch_optional(&mut *tx)
            .await?
            {
                Some(id) => id,
                None => {
                    sqlx::query_scalar::<_, i64>(
                        "INSERT INTO products (name) VALUES (?) RETURNING id",
                    )
                    .bind(prod_name)
                    .fetch_one(&mut *tx)
                    .await?
                }
            };

            let variant_id = match sqlx::query_scalar::<_, i64>(
                "SELECT id FROM product_variants WHERE product_id = ? AND LOWER(color) = LOWER(?) AND LOWER(size) = LOWER(?) LIMIT 1",
            )
            .bind(product_id)
            .bind(color)
            .bind(size)
            .fetch_optional(&mut *tx)
            .await?
            {
                Some(id) => id,
                None => {
                    sqlx::query_scalar::<_, i64>(
                        "INSERT INTO product_variants (product_id, color, size) VALUES (?, ?, ?) RETURNING id",
                    )
                    .bind(product_id)
                    .bind(color)
                    .bind(size)
                    .fetch_one(&mut *tx)
                    .await?
                }
            };

            products::merge_product_catalog_options_conn(&mut *tx, product_id, color, size)
                .await?;

            let qty = row.qty.unwrap_or(1).max(1);
            let unit_orig = row.unit_price_cny_fen.unwrap_or(0);
            let unit_disc = row.unit_discounted_cny_fen.unwrap_or(unit_orig);
            let item_status = if status == "cancelled" { "cancelled" } else { "ok" };

            sqlx::query(
                r#"
                INSERT INTO purchase_order_items (
                    order_id, variant_id, qty, unit_price_cny_fen, unit_discounted_cny_fen, item_status
                )
                VALUES (?, ?, ?, ?, ?, ?)
                "#,
            )
            .bind(order_id)
            .bind(variant_id)
            .bind(qty)
            .bind(unit_orig)
            .bind(unit_disc)
            .bind(item_status)
            .execute(&mut *tx)
            .await?;
        }

        created_ids.push(order_id);
    }

    tx.commit().await?;

    for id in &created_ids {
        let _ = recalculate_order_costs(pool, *id).await?;
    }

    list_orders_by_batch(pool, batch_id).await
}

/// Duplicates an existing shop order (including discounts & SKU lines) as a fresh `ordered` draft.
pub async fn duplicate_purchase_order(
    pool: &SqlitePool,
    order_id: i64,
) -> Result<PurchaseOrderDetail, AppError> {
    let source = get_order_detail(pool, order_id).await?;
    let mut tx = pool.begin().await?;

    let new_order_id = sqlx::query_scalar::<_, i64>(
        r#"
        INSERT INTO purchase_orders (
            batch_id, tracking_code_id, shop_order_code, shop_name, status,
            paid_vnd, payment_fee_vnd, domestic_shipping_cny_fen,
            transit_shipping_cny_fen, transit_shipping_vnd,
            weight_g, actual_weight_g, dimensions_cm, seller_note
        )
        VALUES (?, ?, ?, ?, 'ordered', ?, ?, ?, ?, ?, ?, ?, ?, ?)
        RETURNING id
        "#,
    )
    .bind(source.order.batch_id)
    .bind(source.order.tracking_code_id)
    .bind(source.order.shop_order_code.map(|c| format!("{c}-copy")))
    .bind(source.order.shop_name)
    .bind(source.order.paid_vnd)
    .bind(source.order.payment_fee_vnd)
    .bind(source.order.domestic_shipping_cny_fen)
    .bind(source.order.transit_shipping_cny_fen)
    .bind(source.order.transit_shipping_vnd)
    .bind(source.order.weight_g)
    .bind(source.order.actual_weight_g)
    .bind(source.order.dimensions_cm)
    .bind(source.order.seller_note)
    .fetch_one(&mut *tx)
    .await?;

    for d in &source.discounts {
        sqlx::query(
            "INSERT INTO order_discounts (order_id, discount_type, amount_cny_fen, note) VALUES (?, ?, ?, ?)",
        )
        .bind(new_order_id)
        .bind(&d.discount_type)
        .bind(d.amount_cny_fen)
        .bind(&d.note)
        .execute(&mut *tx)
        .await?;
    }

    for it in &source.items {
        sqlx::query(
            r#"
            INSERT INTO purchase_order_items (
                order_id, variant_id, qty, unit_price_cny_fen, unit_discounted_cny_fen,
                item_status, quality_note
            )
            VALUES (?, ?, ?, ?, ?, ?, ?)
            "#,
        )
        .bind(new_order_id)
        .bind(it.variant_id)
        .bind(it.qty)
        .bind(it.unit_price_cny_fen)
        .bind(it.unit_discounted_cny_fen)
        .bind(&it.item_status)
        .bind(&it.quality_note)
        .execute(&mut *tx)
        .await?;
    }

    tx.commit().await?;
    recalculate_order_costs(pool, new_order_id).await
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
            actual_weight_g = ?,
            dimensions_cm = ?,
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
    .bind(input.actual_weight_g)
    .bind(input.dimensions_cm.as_deref().map(str::trim).filter(|s| !s.is_empty()))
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

/// Bulk inserts multiple SKU lines (e.g. a Color × Size matrix) into one purchase order
/// inside a single transaction, then recalculates allocated unit costs & inventory once.
pub async fn bulk_add_order_items(
    pool: &SqlitePool,
    order_id: i64,
    items: Vec<BulkOrderItemInput>,
) -> Result<PurchaseOrderDetail, AppError> {
    if items.is_empty() {
        return Err(AppError::Validation("Chưa có dòng SKU nào để thêm".into()));
    }
    let _ = get_order(pool, order_id).await?;

    let mut tx = pool.begin().await?;
    for it in items {
        let name = it.product_name.trim();
        if name.is_empty() || it.qty <= 0 {
            continue;
        }
        let color = it.color.as_deref().unwrap_or("").trim();
        let size = {
            let s = it.size.as_deref().unwrap_or("").trim();
            if s.is_empty() { "Freesize" } else { s }
        };

        let product_id = match sqlx::query_scalar::<_, i64>(
            "SELECT id FROM products WHERE LOWER(name) = LOWER(?) LIMIT 1",
        )
        .bind(name)
        .fetch_optional(&mut *tx)
        .await?
        {
            Some(id) => id,
            None => {
                sqlx::query_scalar::<_, i64>(
                    "INSERT INTO products (name) VALUES (?) RETURNING id",
                )
                .bind(name)
                .fetch_one(&mut *tx)
                .await?
            }
        };

        let variant_id = match sqlx::query_scalar::<_, i64>(
            "SELECT id FROM product_variants WHERE product_id = ? AND LOWER(color) = LOWER(?) AND LOWER(size) = LOWER(?) LIMIT 1",
        )
        .bind(product_id)
        .bind(color)
        .bind(size)
        .fetch_optional(&mut *tx)
        .await?
        {
            Some(id) => id,
            None => {
                sqlx::query_scalar::<_, i64>(
                    "INSERT INTO product_variants (product_id, color, size) VALUES (?, ?, ?) RETURNING id",
                )
                .bind(product_id)
                .bind(color)
                .bind(size)
                .fetch_one(&mut *tx)
                .await?
            }
        };

        products::merge_product_catalog_options_conn(&mut *tx, product_id, color, size).await?;

        let item_status = validate_item_status(it.item_status.as_deref().unwrap_or("ok"))?;
        let unit_disc = it.unit_discounted_cny_fen.unwrap_or(it.unit_price_cny_fen);

        sqlx::query(
            r#"
            INSERT INTO purchase_order_items (
                order_id, variant_id, qty, unit_price_cny_fen, unit_discounted_cny_fen,
                item_status, quality_note
            )
            VALUES (?, ?, ?, ?, ?, ?, ?)
            "#,
        )
        .bind(order_id)
        .bind(variant_id)
        .bind(it.qty)
        .bind(it.unit_price_cny_fen)
        .bind(unit_disc)
        .bind(item_status)
        .bind(it.quality_note)
        .execute(&mut *tx)
        .await?;
    }

    tx.commit().await?;
    recalculate_order_costs(pool, order_id).await
}

pub async fn update_order_item(
    pool: &SqlitePool,
    item_id: i64,
    input: UpdateOrderItemInput,
) -> Result<PurchaseOrderDetail, AppError> {
    let mut tx = pool.begin().await?;

    let row = sqlx::query_as::<_, (i64, i64, i64, String, String, i64, i64, i64, String, Option<String>)>(
        r#"
        SELECT
            i.order_id, i.variant_id, v.product_id, v.color, v.size,
            i.qty, i.unit_price_cny_fen, i.unit_discounted_cny_fen, i.item_status, i.quality_note
        FROM purchase_order_items i
        JOIN product_variants v ON v.id = i.variant_id
        WHERE i.id = ?
        "#,
    )
    .bind(item_id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(|| AppError::NotFound(format!("Không tìm thấy dòng sản phẩm #{item_id}")))?;

    let (
        order_id,
        cur_variant_id,
        cur_product_id,
        cur_color,
        cur_size,
        cur_qty,
        cur_price,
        cur_disc,
        cur_status,
        cur_note,
    ) = row;

    let qty = input.qty.unwrap_or(cur_qty);
    if qty <= 0 {
        return Err(AppError::Validation("Số lượng phải lớn hơn 0".into()));
    }
    let item_status = match input.item_status {
        Some(s) => validate_item_status(&s)?,
        None => cur_status,
    };

    let wants_reassign = input.product_id.is_some()
        || input.product_name.is_some()
        || input.color.is_some()
        || input.size.is_some();

    let next_variant_id = if wants_reassign {
        let target_product_id = if let Some(pid) = input.product_id {
            let exists: Option<i64> =
                sqlx::query_scalar("SELECT id FROM products WHERE id = ?")
                    .bind(pid)
                    .fetch_optional(&mut *tx)
                    .await?;
            exists.ok_or_else(|| {
                AppError::NotFound(format!("Không tìm thấy sản phẩm #{pid}"))
            })?
        } else if let Some(ref raw_name) = input.product_name {
            let trimmed = raw_name.trim();
            if trimmed.is_empty() {
                return Err(AppError::Validation(
                    "Tên sản phẩm không được để trống".into(),
                ));
            }
            match sqlx::query_scalar::<_, i64>(
                "SELECT id FROM products WHERE LOWER(name) = LOWER(?) LIMIT 1",
            )
            .bind(trimmed)
            .fetch_optional(&mut *tx)
            .await?
            {
                Some(id) => id,
                None => {
                    sqlx::query_scalar::<_, i64>(
                        "INSERT INTO products (name) VALUES (?) RETURNING id",
                    )
                    .bind(trimmed)
                    .fetch_one(&mut *tx)
                    .await?
                }
            }
        } else {
            cur_product_id
        };

        let target_color = input
            .color
            .as_deref()
            .map(str::trim)
            .unwrap_or(cur_color.as_str())
            .to_string();
        let target_size = match input.size.as_deref() {
            Some(s) => {
                let t = s.trim();
                if t.is_empty() {
                    "Freesize".to_string()
                } else {
                    t.to_string()
                }
            }
            None => cur_size.clone(),
        };

        if target_product_id == cur_product_id
            && target_color.to_lowercase() == cur_color.trim().to_lowercase()
            && target_size.to_lowercase() == cur_size.trim().to_lowercase()
        {
            cur_variant_id
        } else {
            let vid = match sqlx::query_scalar::<_, i64>(
                "SELECT id FROM product_variants WHERE product_id = ? AND LOWER(color) = LOWER(?) AND LOWER(size) = LOWER(?) LIMIT 1",
            )
            .bind(target_product_id)
            .bind(&target_color)
            .bind(&target_size)
            .fetch_optional(&mut *tx)
            .await?
            {
                Some(id) => id,
                None => {
                    sqlx::query_scalar::<_, i64>(
                        "INSERT INTO product_variants (product_id, color, size) VALUES (?, ?, ?) RETURNING id",
                    )
                    .bind(target_product_id)
                    .bind(&target_color)
                    .bind(&target_size)
                    .fetch_one(&mut *tx)
                    .await?
                }
            };
            products::merge_product_catalog_options_conn(
                &mut *tx,
                target_product_id,
                &target_color,
                &target_size,
            )
            .await?;
            vid
        }
    } else {
        cur_variant_id
    };

    sqlx::query(
        r#"
        UPDATE purchase_order_items
        SET variant_id = ?,
            qty = ?,
            unit_price_cny_fen = ?,
            unit_discounted_cny_fen = ?,
            item_status = ?,
            quality_note = ?
        WHERE id = ?
        "#,
    )
    .bind(next_variant_id)
    .bind(qty)
    .bind(input.unit_price_cny_fen.unwrap_or(cur_price))
    .bind(input.unit_discounted_cny_fen.unwrap_or(cur_disc))
    .bind(item_status)
    .bind(input.quality_note.or(cur_note))
    .bind(item_id)
    .execute(&mut *tx)
    .await?;

    recalculate_order_costs_in_tx(&mut tx, order_id).await?;
    tx.commit().await?;

    get_order_detail(pool, order_id).await
}

pub async fn delete_order_item(pool: &SqlitePool, item_id: i64) -> Result<PurchaseOrderDetail, AppError> {
    let mut tx = pool.begin().await?;
    let order_id = sqlx::query_scalar::<_, i64>(
        "SELECT order_id FROM purchase_order_items WHERE id = ?",
    )
    .bind(item_id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(|| AppError::NotFound(format!("Không tìm thấy dòng sản phẩm #{item_id}")))?;

    sqlx::query("DELETE FROM purchase_order_items WHERE id = ?")
        .bind(item_id)
        .execute(&mut *tx)
        .await?;

    recalculate_order_costs_in_tx(&mut tx, order_id).await?;
    tx.commit().await?;

    get_order_detail(pool, order_id).await
}

async fn recalculate_order_costs_in_tx(
    tx: &mut sqlx::Transaction<'_, sqlx::Sqlite>,
    order_id: i64,
) -> Result<(), AppError> {
    let order = sqlx::query_as::<_, PurchaseOrder>(
        r#"
        SELECT
            id, batch_id, tracking_code_id, shop_order_code, shop_name, status,
            paid_vnd, payment_fee_vnd, domestic_shipping_cny_fen,
            transit_shipping_cny_fen, transit_shipping_vnd,
            weight_g, actual_weight_g, dimensions_cm, weight_share_bps,
            seller_note, created_at, updated_at
        FROM purchase_orders
        WHERE id = ?
        "#,
    )
    .bind(order_id)
    .fetch_optional(&mut **tx)
    .await?
    .ok_or_else(|| AppError::NotFound(format!("Không tìm thấy đơn shop #{order_id}")))?;

    let discounts = sqlx::query_as::<_, OrderDiscount>(
        "SELECT id, order_id, discount_type, amount_cny_fen, note FROM order_discounts WHERE order_id = ? ORDER BY id ASC",
    )
    .bind(order_id)
    .fetch_all(&mut **tx)
    .await?;

    let items = sqlx::query_as::<_, PurchaseOrderItemView>(
        r#"
        SELECT
            i.id, i.order_id, i.variant_id,
            v.product_id, p.name AS product_name, v.color, v.size,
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
    .fetch_all(&mut **tx)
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

    let inputs: Vec<ItemCostInput> = items
        .iter()
        .map(|it| ItemCostInput {
            item_id: it.id,
            qty: it.qty,
            unit_price_cny_fen: it.unit_price_cny_fen,
            unit_discounted_cny_fen: it.unit_discounted_cny_fen,
        })
        .collect();

    let allocations = pricing::allocate_item_costs(
        pricing.total_cost_vnd,
        pricing.exchange_rate_effective_vnd,
        &inputs,
    );

    for (item, alloc) in items.iter().zip(allocations.iter()) {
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
        .execute(&mut **tx)
        .await?;

        if order.status != "cancelled" && item.item_status != "cancelled" {
            sqlx::query(
                "UPDATE product_variants SET last_unit_cost_vnd = ?, updated_at = datetime('now') WHERE id = ?",
            )
            .bind(alloc.unit_cost_vnd_net)
            .bind(item.variant_id)
            .execute(&mut **tx)
            .await?;
        }
    }

    inventory::sync_purchase_order_stock(tx, order_id, false).await?;
    Ok(())
}

/// Recomputes and persists allocated original & net VND costs for every SKU line in an order,
/// updates `product_variants.last_unit_cost_vnd`, and synchronizes inventory stock idempotently.
pub async fn recalculate_order_costs(
    pool: &SqlitePool,
    order_id: i64,
) -> Result<PurchaseOrderDetail, AppError> {
    let mut tx = pool.begin().await?;
    recalculate_order_costs_in_tx(&mut tx, order_id).await?;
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

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db;
    use crate::modules::batches::{self, CreateBatchInput};
    use crate::modules::products::CreateProductInput;

    #[tokio::test]
    async fn reassign_order_item_transfers_stock_and_rolls_back_when_insufficient() {
        let dir = std::env::temp_dir().join(format!(
            "emxinhhouse-reassign-test-{}",
            std::process::id()
        ));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let db_path = dir.join("po_test.sqlite");
        let pool = db::init_pool(&db_path).await.unwrap();

        let batch = batches::create_batch(
            &pool,
            CreateBatchInput {
                batch_code: "DOT-TEST".into(),
                sub_batch: None,
                platform: Some("taobao".into()),
                ordered_at: None,
                received_at: None,
                description: None,
            },
        )
        .await
        .unwrap();

        let p1 = products::create_product(
            &pool,
            CreateProductInput {
                name: "Áo A".into(),
                category: None,
                description: None,
                available_colors: None,
                available_sizes: None,
            },
        )
        .await
        .unwrap();
        let p2 = products::create_product(
            &pool,
            CreateProductInput {
                name: "Áo B".into(),
                category: None,
                description: None,
                available_colors: None,
                available_sizes: None,
            },
        )
        .await
        .unwrap();

        let detail = create_purchase_order(
            &pool,
            PurchaseOrderInput {
                batch_id: batch.id,
                tracking_code_id: None,
                shop_order_code: None,
                shop_name: Some("Shop 1".into()),
                status: Some("received".into()),
                paid_vnd: 400_000,
                payment_fee_vnd: Some(0),
                domestic_shipping_cny_fen: Some(0),
                transit_shipping_cny_fen: Some(0),
                transit_shipping_vnd: Some(0),
                weight_g: None,
                actual_weight_g: None,
                dimensions_cm: None,
                seller_note: None,
            },
        )
        .await
        .unwrap();

        let with_item = add_order_item(
            &pool,
            AddOrderItemInput {
                order_id: detail.order.id,
                variant_id: None,
                product_name: Some(p1.name.clone()),
                color: Some("Đen".into()),
                size: Some("M".into()),
                qty: 4,
                unit_price_cny_fen: 5000,
                unit_discounted_cny_fen: Some(5000),
                item_status: Some("ok".into()),
                quality_note: None,
            },
        )
        .await
        .unwrap();
        let item = &with_item.items[0];
        let old_variant_id = item.variant_id;
        assert_eq!(products::get_variant(&pool, old_variant_id).await.unwrap().stock_qty, 4);

        // Reassign item from Áo A (Đen/M) -> Áo B (Trắng/L)
        let reassigned = update_order_item(
            &pool,
            item.id,
            UpdateOrderItemInput {
                product_id: Some(p2.id),
                product_name: None,
                color: Some("Trắng".into()),
                size: Some("L".into()),
                qty: None,
                unit_price_cny_fen: None,
                unit_discounted_cny_fen: None,
                item_status: None,
                quality_note: None,
            },
        )
        .await
        .unwrap();
        let new_variant_id = reassigned.items[0].variant_id;
        assert_ne!(new_variant_id, old_variant_id);
        assert_eq!(reassigned.items[0].product_id, p2.id);
        assert_eq!(products::get_variant(&pool, old_variant_id).await.unwrap().stock_qty, 0);
        assert_eq!(products::get_variant(&pool, new_variant_id).await.unwrap().stock_qty, 4);

        // Simulate selling 2 units of new_variant_id -> only 2 left, so reassigning 4 units must fail & rollback
        sqlx::query("UPDATE product_variants SET stock_qty = 2 WHERE id = ?")
            .bind(new_variant_id)
            .execute(&pool)
            .await
            .unwrap();

        let err = update_order_item(
            &pool,
            item.id,
            UpdateOrderItemInput {
                product_id: Some(p1.id),
                product_name: None,
                color: Some("Đen".into()),
                size: Some("M".into()),
                qty: None,
                unit_price_cny_fen: None,
                unit_discounted_cny_fen: None,
                item_status: None,
                quality_note: None,
            },
        )
        .await;
        assert!(err.is_err());

        // Verify rollback kept item pointing at new_variant_id with stock untouched
        let after_fail = get_order_detail(&pool, detail.order.id).await.unwrap();
        assert_eq!(after_fail.items[0].variant_id, new_variant_id);
        assert_eq!(products::get_variant(&pool, new_variant_id).await.unwrap().stock_qty, 2);
        assert_eq!(products::get_variant(&pool, old_variant_id).await.unwrap().stock_qty, 0);
    }
}
