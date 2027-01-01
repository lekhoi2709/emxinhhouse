//! Offline retail sales at the shop.
//! Handles atomic inventory deduction, cost snapshotting, profit reporting, and voiding with stock restoration.

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};
use sqlx::{FromRow, SqlitePool};

use crate::domain::AppError;
use crate::modules::promotions;

#[derive(Debug, Clone, Deserialize)]
pub struct SaleItemInput {
    pub variant_id: i64,
    pub qty: i64,
    pub unit_sale_price_vnd: i64,
}

#[derive(Debug, Clone, Deserialize)]
pub struct CreateSaleInput {
    pub sold_at: Option<String>,
    pub discount_vnd: Option<i64>,
    pub customer_id: Option<i64>,
    pub promotion_id: Option<i64>,
    pub payment_method: Option<String>,
    pub note: Option<String>,
    pub items: Vec<SaleItemInput>,
}

#[derive(Debug, Clone, Serialize, FromRow)]
pub struct SaleOrderSummary {
    pub id: i64,
    pub invoice_code: Option<String>,
    pub sold_at: String,
    pub total_vnd: i64,
    pub discount_vnd: i64,
    pub payment_method: String,
    pub customer_id: Option<i64>,
    pub customer_name: Option<String>,
    pub customer_phone: Option<String>,
    pub promotion_id: Option<i64>,
    pub promotion_name: Option<String>,
    pub note: Option<String>,
    pub status: String,
    pub item_count: i64,
    pub total_qty: i64,
    pub total_cost_vnd: i64,
    pub profit_vnd: i64,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct SalesReportSummary {
    pub order_count: usize,
    pub total_qty: i64,
    pub total_revenue_vnd: i64,
    pub total_cost_vnd: i64,
    pub total_profit_vnd: i64,
}

#[derive(Debug, Clone, Serialize)]
pub struct SalesListResponse {
    pub orders: Vec<SaleOrderSummary>,
    pub summary: SalesReportSummary,
}

#[derive(Debug, Clone, Serialize, FromRow)]
pub struct SaleOrderItemView {
    pub id: i64,
    pub sales_order_id: i64,
    pub variant_id: i64,
    pub product_name: String,
    pub color: String,
    pub size: String,
    pub qty: i64,
    pub unit_sale_price_vnd: i64,
    pub unit_cost_vnd_snapshot: i64,
    pub line_total_vnd: i64,
    pub line_cost_vnd: i64,
    pub line_profit_vnd: i64,
}

#[derive(Debug, Clone, Serialize)]
pub struct SaleOrderDetail {
    pub order: SaleOrderSummary,
    pub items: Vec<SaleOrderItemView>,
}

/// Creates a completed offline retail sale order in a single atomic SQLite transaction:
/// - Validates positive quantities, non-negative prices, and discount <= subtotal.
/// - Atomically deducts `product_variants.stock_qty` with `WHERE stock_qty >= ?` to prevent overselling.
/// - Snapshots `last_unit_cost_vnd` on each sale item for accurate historical profit.
/// - Appends `SALE_OFFLINE` entries to `stock_movements`.
pub async fn create_sale(
    pool: &SqlitePool,
    input: CreateSaleInput,
) -> Result<SaleOrderDetail, AppError> {
    if input.items.is_empty() {
        return Err(AppError::Validation(
            "Phiếu bán phải có ít nhất 1 sản phẩm".into(),
        ));
    }

    let discount_vnd = input.discount_vnd.unwrap_or(0);
    if discount_vnd < 0 {
        return Err(AppError::Validation(
            "Giảm giá không được là số âm".into(),
        ));
    }

    // Validate line items and compute subtotal safely in i128
    let mut subtotal_i128: i128 = 0;
    let mut qty_by_variant: BTreeMap<i64, i64> = BTreeMap::new();

    for it in &input.items {
        if it.qty <= 0 {
            return Err(AppError::Validation("Số lượng bán phải lớn hơn 0".into()));
        }
        if it.unit_sale_price_vnd < 0 {
            return Err(AppError::Validation("Giá bán không được âm".into()));
        }
        subtotal_i128 += (it.qty as i128) * (it.unit_sale_price_vnd as i128);
        *qty_by_variant.entry(it.variant_id).or_insert(0) += it.qty;
    }

    let subtotal_vnd = i64::try_from(subtotal_i128)
        .map_err(|_| AppError::Validation("Tổng tiền đơn hàng vượt giới hạn cho phép".into()))?;

    // Compute promotion discount if promotion_id is supplied and combine with manual discount
    let promo_discount_vnd = if let Some(pid) = input.promotion_id {
        let promo = promotions::get_promotion(pool, pid).await?;
        promotions::compute_discount_vnd(&promo, subtotal_vnd)
    } else {
        0
    };

    let effective_discount_vnd = (discount_vnd + promo_discount_vnd).min(subtotal_vnd);
    let total_vnd = subtotal_vnd - effective_discount_vnd;

    let payment_method = match input
        .payment_method
        .as_deref()
        .unwrap_or("cash")
        .trim()
        .to_lowercase()
        .as_str()
    {
        "transfer" => "transfer",
        "card" => "card",
        "other" => "other",
        _ => "cash",
    };

    let mut tx = pool.begin().await?;

    // Check and deduct stock atomically per unique variant first
    let mut cost_snapshots: BTreeMap<i64, i64> = BTreeMap::new();
    for (&variant_id, &total_qty) in &qty_by_variant {
        let info = sqlx::query_as::<_, (String, String, String, i64, Option<i64>)>(
            r#"
            SELECT p.name, v.color, v.size, v.stock_qty, v.last_unit_cost_vnd
            FROM product_variants v
            JOIN products p ON p.id = v.product_id
            WHERE v.id = ?
            "#,
        )
        .bind(variant_id)
        .fetch_optional(&mut *tx)
        .await?
        .ok_or_else(|| AppError::NotFound(format!("Không tìm thấy SKU #{variant_id}")))?;

        let (name, color, size, current_stock, last_cost) = info;
        if current_stock < total_qty {
            return Err(AppError::Validation(format!(
                "Không đủ tồn kho cho '{name}' ({color}/{size}): cần bán {total_qty}, hiện chỉ còn {current_stock}."
            )));
        }

        let res = sqlx::query(
            "UPDATE product_variants SET stock_qty = stock_qty - ?, updated_at = datetime('now') WHERE id = ? AND stock_qty >= ?",
        )
        .bind(total_qty)
        .bind(variant_id)
        .bind(total_qty)
        .execute(&mut *tx)
        .await?;

        if res.rows_affected() == 0 {
            return Err(AppError::Validation(format!(
                "Tồn kho của '{name}' ({color}/{size}) vừa thay đổi và không còn đủ {total_qty}."
            )));
        }

        cost_snapshots.insert(variant_id, last_cost.unwrap_or(0));
    }

    let sold_at = input
        .sold_at
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty());

    let sales_order_id = if let Some(ts) = sold_at {
        sqlx::query_scalar::<_, i64>(
            r#"
            INSERT INTO sales_orders (
                sold_at, total_vnd, discount_vnd, customer_id, promotion_id, payment_method, note, status
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, 'completed')
            RETURNING id
            "#,
        )
        .bind(ts)
        .bind(total_vnd)
        .bind(effective_discount_vnd)
        .bind(input.customer_id)
        .bind(input.promotion_id)
        .bind(payment_method)
        .bind(input.note.as_deref().map(str::trim).filter(|s| !s.is_empty()))
        .fetch_one(&mut *tx)
        .await?
    } else {
        sqlx::query_scalar::<_, i64>(
            r#"
            INSERT INTO sales_orders (
                total_vnd, discount_vnd, customer_id, promotion_id, payment_method, note, status
            )
            VALUES (?, ?, ?, ?, ?, ?, 'completed')
            RETURNING id
            "#,
        )
        .bind(total_vnd)
        .bind(effective_discount_vnd)
        .bind(input.customer_id)
        .bind(input.promotion_id)
        .bind(payment_method)
        .bind(input.note.as_deref().map(str::trim).filter(|s| !s.is_empty()))
        .fetch_one(&mut *tx)
        .await?
    };

    // Assign human-readable invoice code (e.g. HD-0001)
    let invoice_code = format!("HD-{sales_order_id:04}");
    sqlx::query("UPDATE sales_orders SET invoice_code = ? WHERE id = ?")
        .bind(&invoice_code)
        .bind(sales_order_id)
        .execute(&mut *tx)
        .await?;

    for it in &input.items {
        let unit_cost = cost_snapshots.get(&it.variant_id).copied().unwrap_or(0);
        sqlx::query(
            r#"
            INSERT INTO sales_order_items (
                sales_order_id, variant_id, qty, unit_sale_price_vnd, unit_cost_vnd_snapshot
            )
            VALUES (?, ?, ?, ?, ?)
            "#,
        )
        .bind(sales_order_id)
        .bind(it.variant_id)
        .bind(it.qty)
        .bind(it.unit_sale_price_vnd)
        .bind(unit_cost)
        .execute(&mut *tx)
        .await?;

        sqlx::query(
            r#"
            INSERT INTO stock_movements (
                variant_id, movement_type, reason, qty_delta, unit_cost_vnd, ref_type, ref_id, note
            )
            VALUES (?, 'out', 'SALE_OFFLINE', ?, ?, 'sales_order', ?, ?)
            "#,
        )
        .bind(it.variant_id)
        .bind(-it.qty)
        .bind(unit_cost)
        .bind(sales_order_id)
        .bind(format!("Bán lẻ offline phiếu #{sales_order_id}"))
        .execute(&mut *tx)
        .await?;
    }

    tx.commit().await?;
    get_sale_detail(pool, sales_order_id).await
}

/// Voids a completed sale order, restores SKU stock atomically, and logs compensating movements.
pub async fn void_sale(
    pool: &SqlitePool,
    sales_order_id: i64,
    reason_note: Option<&str>,
) -> Result<SaleOrderDetail, AppError> {
    let mut tx = pool.begin().await?;

    let status: Option<String> =
        sqlx::query_scalar("SELECT status FROM sales_orders WHERE id = ?")
            .bind(sales_order_id)
            .fetch_optional(&mut *tx)
            .await?;

    match status.as_deref() {
        None => {
            return Err(AppError::NotFound(format!(
                "Không tìm thấy phiếu bán #{sales_order_id}"
            )));
        }
        Some("voided") => {
            return Err(AppError::Validation(format!(
                "Phiếu bán #{sales_order_id} đã được hủy trước đó"
            )));
        }
        _ => {}
    }

    let items = sqlx::query_as::<_, (i64, i64, i64)>(
        "SELECT variant_id, qty, unit_cost_vnd_snapshot FROM sales_order_items WHERE sales_order_id = ?",
    )
    .bind(sales_order_id)
    .fetch_all(&mut *tx)
    .await?;

    let note_text = reason_note
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(|s| format!("Hủy phiếu bán #{sales_order_id}: {s}"))
        .unwrap_or_else(|| format!("Hủy phiếu bán #{sales_order_id} — hoàn kho"));

    sqlx::query("UPDATE sales_orders SET status = 'voided' WHERE id = ?")
        .bind(sales_order_id)
        .execute(&mut *tx)
        .await?;

    for (variant_id, qty, unit_cost) in items {
        sqlx::query(
            "UPDATE product_variants SET stock_qty = stock_qty + ?, updated_at = datetime('now') WHERE id = ?",
        )
        .bind(qty)
        .bind(variant_id)
        .execute(&mut *tx)
        .await?;

        sqlx::query(
            r#"
            INSERT INTO stock_movements (
                variant_id, movement_type, reason, qty_delta, unit_cost_vnd, ref_type, ref_id, note
            )
            VALUES (?, 'in', 'RETURN_CUSTOMER', ?, ?, 'sales_order', ?, ?)
            "#,
        )
        .bind(variant_id)
        .bind(qty)
        .bind(unit_cost)
        .bind(sales_order_id)
        .bind(&note_text)
        .execute(&mut *tx)
        .await?;
    }

    tx.commit().await?;
    get_sale_detail(pool, sales_order_id).await
}

#[derive(Debug, Clone, Deserialize)]
pub struct ReturnOrExchangeSaleItemInput {
    pub sales_order_id: i64,
    pub sale_item_id: i64,
    pub return_qty: i64,
    /// If `Some(variant_id)`, swaps the returned item with the replacement SKU (e.g. size exchange).
    /// If `None`, performs a partial item return & refund adjustment.
    pub exchange_variant_id: Option<i64>,
    pub exchange_unit_price_vnd: Option<i64>,
    pub note: Option<String>,
}

/// Processes a partial item return or direct size/color exchange on a completed sale order.
/// Restores returned stock, deducts exchanged stock (if any), recalculates order totals/profit,
/// and records immutable `stock_movements` entries in a single atomic transaction.
pub async fn return_or_exchange_sale_item(
    pool: &SqlitePool,
    input: ReturnOrExchangeSaleItemInput,
) -> Result<SaleOrderDetail, AppError> {
    if input.return_qty <= 0 {
        return Err(AppError::Validation(
            "Số lượng đổi/trả phải lớn hơn 0".into(),
        ));
    }

    let mut tx = pool.begin().await?;

    let order_row = sqlx::query_as::<_, (String, i64)>(
        "SELECT status, discount_vnd FROM sales_orders WHERE id = ?",
    )
    .bind(input.sales_order_id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(|| {
        AppError::NotFound(format!("Không tìm thấy phiếu bán #{}", input.sales_order_id))
    })?;

    if order_row.0 != "completed" {
        return Err(AppError::Validation(
            "Chỉ có thể đổi/trả hàng trên phiếu bán đang hoàn tất".into(),
        ));
    }
    let current_discount = order_row.1;

    let item_row = sqlx::query_as::<_, (i64, i64, i64, i64)>(
        r#"
        SELECT variant_id, qty, unit_sale_price_vnd, unit_cost_vnd_snapshot
        FROM sales_order_items
        WHERE id = ? AND sales_order_id = ?
        "#,
    )
    .bind(input.sale_item_id)
    .bind(input.sales_order_id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(|| AppError::NotFound("Không tìm thấy dòng sản phẩm trong phiếu bán".into()))?;

    let (orig_variant_id, orig_qty, orig_price, orig_cost) = item_row;
    if input.return_qty > orig_qty {
        return Err(AppError::Validation(format!(
            "Số lượng đổi/trả ({}) vượt quá số lượng đã mua ({orig_qty})",
            input.return_qty
        )));
    }

    if input.exchange_variant_id == Some(orig_variant_id) {
        return Err(AppError::Validation(
            "Vui lòng chọn biến thể (màu/size) khác với sản phẩm đang đổi".into(),
        ));
    }

    let custom_note = input
        .note
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty());

    // 1. Restore returned units to original variant
    sqlx::query(
        "UPDATE product_variants SET stock_qty = stock_qty + ?, updated_at = datetime('now') WHERE id = ?",
    )
    .bind(input.return_qty)
    .bind(orig_variant_id)
    .execute(&mut *tx)
    .await?;

    let return_note = match (input.exchange_variant_id, custom_note) {
        (Some(_), Some(n)) => format!("Khách đổi hàng phiếu #{}: {n}", input.sales_order_id),
        (Some(_), None) => format!("Khách đổi size/mẫu phiếu #{} — nhập lại kho", input.sales_order_id),
        (None, Some(n)) => format!("Khách trả hàng phiếu #{}: {n}", input.sales_order_id),
        (None, None) => format!("Khách trả hàng phiếu #{} — nhập lại kho", input.sales_order_id),
    };

    sqlx::query(
        r#"
        INSERT INTO stock_movements (
            variant_id, movement_type, reason, qty_delta, unit_cost_vnd, ref_type, ref_id, note
        )
        VALUES (?, 'in', 'RETURN_CUSTOMER', ?, ?, 'sales_order', ?, ?)
        "#,
    )
    .bind(orig_variant_id)
    .bind(input.return_qty)
    .bind(orig_cost)
    .bind(input.sales_order_id)
    .bind(&return_note)
    .execute(&mut *tx)
    .await?;

    // 2. Reduce or remove original sale line
    if input.return_qty == orig_qty {
        sqlx::query("DELETE FROM sales_order_items WHERE id = ?")
            .bind(input.sale_item_id)
            .execute(&mut *tx)
            .await?;
    } else {
        sqlx::query("UPDATE sales_order_items SET qty = qty - ? WHERE id = ?")
            .bind(input.return_qty)
            .bind(input.sale_item_id)
            .execute(&mut *tx)
            .await?;
    }

    // 3. If exchanging for another SKU, atomically deduct new SKU stock and append sale line
    if let Some(new_variant_id) = input.exchange_variant_id {
        let new_info = sqlx::query_as::<_, (String, String, String, i64, Option<i64>, Option<i64>)>(
            r#"
            SELECT p.name, v.color, v.size, v.stock_qty, v.last_unit_cost_vnd, v.default_sale_price_vnd
            FROM product_variants v
            JOIN products p ON p.id = v.product_id
            WHERE v.id = ?
            "#,
        )
        .bind(new_variant_id)
        .fetch_optional(&mut *tx)
        .await?
        .ok_or_else(|| AppError::NotFound(format!("Không tìm thấy SKU đổi #{new_variant_id}")))?;

        let (ex_name, ex_color, ex_size, ex_stock, ex_cost, ex_default_price) = new_info;
        if ex_stock < input.return_qty {
            return Err(AppError::Validation(format!(
                "Không đủ tồn kho cho '{}' ({}/{}) để đổi: cần {}, hiện còn {ex_stock}.",
                ex_name, ex_color, ex_size, input.return_qty
            )));
        }

        let res = sqlx::query(
            "UPDATE product_variants SET stock_qty = stock_qty - ?, updated_at = datetime('now') WHERE id = ? AND stock_qty >= ?",
        )
        .bind(input.return_qty)
        .bind(new_variant_id)
        .bind(input.return_qty)
        .execute(&mut *tx)
        .await?;

        if res.rows_affected() == 0 {
            return Err(AppError::Validation(format!(
                "Tồn kho '{}' ({}/{}) vừa thay đổi và không đủ để đổi.",
                ex_name, ex_color, ex_size
            )));
        }

        let ex_unit_price = input
            .exchange_unit_price_vnd
            .unwrap_or_else(|| ex_default_price.unwrap_or(orig_price))
            .max(0);
        let ex_unit_cost = ex_cost.unwrap_or(0);

        sqlx::query(
            r#"
            INSERT INTO sales_order_items (
                sales_order_id, variant_id, qty, unit_sale_price_vnd, unit_cost_vnd_snapshot
            )
            VALUES (?, ?, ?, ?, ?)
            "#,
        )
        .bind(input.sales_order_id)
        .bind(new_variant_id)
        .bind(input.return_qty)
        .bind(ex_unit_price)
        .bind(ex_unit_cost)
        .execute(&mut *tx)
        .await?;

        let out_note = match custom_note {
            Some(n) => format!("Xuất đổi hàng phiếu #{}: {n}", input.sales_order_id),
            None => format!("Xuất đổi size/mẫu phiếu #{}", input.sales_order_id),
        };

        sqlx::query(
            r#"
            INSERT INTO stock_movements (
                variant_id, movement_type, reason, qty_delta, unit_cost_vnd, ref_type, ref_id, note
            )
            VALUES (?, 'out', 'SALE_OFFLINE', ?, ?, 'sales_order', ?, ?)
            "#,
        )
        .bind(new_variant_id)
        .bind(-input.return_qty)
        .bind(ex_unit_cost)
        .bind(input.sales_order_id)
        .bind(&out_note)
        .execute(&mut *tx)
        .await?;
    }

    // 4. Recompute order subtotal, discount, total, and void automatically if 0 items remain
    let (remaining_count, new_subtotal): (i64, i64) = sqlx::query_as(
        r#"
        SELECT COUNT(*), COALESCE(SUM(qty * unit_sale_price_vnd), 0)
        FROM sales_order_items
        WHERE sales_order_id = ?
        "#,
    )
    .bind(input.sales_order_id)
    .fetch_one(&mut *tx)
    .await?;

    if remaining_count == 0 {
        sqlx::query("UPDATE sales_orders SET status = 'voided', total_vnd = 0, discount_vnd = 0 WHERE id = ?")
            .bind(input.sales_order_id)
            .execute(&mut *tx)
            .await?;
    } else {
        let effective_discount = current_discount.min(new_subtotal).max(0);
        let new_total = (new_subtotal - effective_discount).max(0);
        sqlx::query("UPDATE sales_orders SET total_vnd = ?, discount_vnd = ? WHERE id = ?")
            .bind(new_total)
            .bind(effective_discount)
            .bind(input.sales_order_id)
            .execute(&mut *tx)
            .await?;
    }

    tx.commit().await?;
    get_sale_detail(pool, input.sales_order_id).await
}

/// Lists offline retail sales with pre-aggregated cost/profit and reconciled report totals.
pub async fn list_sales(
    pool: &SqlitePool,
    status_filter: Option<&str>,
    limit: Option<i64>,
    date_from: Option<&str>,
    date_to: Option<&str>,
) -> Result<SalesListResponse, AppError> {
    let filter = status_filter.unwrap_or("all").trim().to_lowercase();
    let lim = limit.unwrap_or(100).clamp(1, 500);
    let from_clean = date_from.map(str::trim).filter(|s| !s.is_empty());
    let to_clean = date_to.map(str::trim).filter(|s| !s.is_empty());

    let orders = sqlx::query_as::<_, SaleOrderSummary>(
        r#"
        SELECT
            so.id,
            COALESCE(so.invoice_code, printf('HD-%04d', so.id)) AS invoice_code,
            so.sold_at,
            so.total_vnd,
            so.discount_vnd,
            COALESCE(so.payment_method, 'cash') AS payment_method,
            so.customer_id,
            c.name AS customer_name,
            c.phone AS customer_phone,
            so.promotion_id,
            pr.name AS promotion_name,
            so.note,
            so.status,
            COUNT(soi.id) AS item_count,
            COALESCE(SUM(soi.qty), 0) AS total_qty,
            COALESCE(SUM(soi.qty * soi.unit_cost_vnd_snapshot), 0) AS total_cost_vnd,
            (so.total_vnd - COALESCE(SUM(soi.qty * soi.unit_cost_vnd_snapshot), 0)) AS profit_vnd,
            so.created_at
        FROM sales_orders so
        LEFT JOIN sales_order_items soi ON soi.sales_order_id = so.id
        LEFT JOIN customers c ON c.id = so.customer_id
        LEFT JOIN promotions pr ON pr.id = so.promotion_id
        WHERE (? = 'all' OR so.status = ?)
          AND (? IS NULL OR substr(so.sold_at, 1, 10) >= ?)
          AND (? IS NULL OR substr(so.sold_at, 1, 10) <= ?)
        GROUP BY so.id
        ORDER BY so.sold_at DESC, so.id DESC
        LIMIT ?
        "#,
    )
    .bind(&filter)
    .bind(&filter)
    .bind(from_clean)
    .bind(from_clean)
    .bind(to_clean)
    .bind(to_clean)
    .bind(lim)
    .fetch_all(pool)
    .await?;

    // Reconciled totals exclude voided orders so revenue/profit are never overstated.
    let mut order_count: usize = 0;
    let mut total_qty: i64 = 0;
    let mut total_revenue_vnd: i64 = 0;
    let mut total_cost_vnd: i64 = 0;

    for o in &orders {
        if o.status == "completed" {
            order_count += 1;
            total_qty += o.total_qty;
            total_revenue_vnd += o.total_vnd;
            total_cost_vnd += o.total_cost_vnd;
        }
    }

    let summary = SalesReportSummary {
        order_count,
        total_qty,
        total_revenue_vnd,
        total_cost_vnd,
        total_profit_vnd: total_revenue_vnd - total_cost_vnd,
    };

    Ok(SalesListResponse { orders, summary })
}

pub async fn get_sale_detail(
    pool: &SqlitePool,
    sales_order_id: i64,
) -> Result<SaleOrderDetail, AppError> {
    let order = sqlx::query_as::<_, SaleOrderSummary>(
        r#"
        SELECT
            so.id,
            COALESCE(so.invoice_code, printf('HD-%04d', so.id)) AS invoice_code,
            so.sold_at,
            so.total_vnd,
            so.discount_vnd,
            COALESCE(so.payment_method, 'cash') AS payment_method,
            so.customer_id,
            c.name AS customer_name,
            c.phone AS customer_phone,
            so.promotion_id,
            pr.name AS promotion_name,
            so.note,
            so.status,
            COUNT(soi.id) AS item_count,
            COALESCE(SUM(soi.qty), 0) AS total_qty,
            COALESCE(SUM(soi.qty * soi.unit_cost_vnd_snapshot), 0) AS total_cost_vnd,
            (so.total_vnd - COALESCE(SUM(soi.qty * soi.unit_cost_vnd_snapshot), 0)) AS profit_vnd,
            so.created_at
        FROM sales_orders so
        LEFT JOIN sales_order_items soi ON soi.sales_order_id = so.id
        LEFT JOIN customers c ON c.id = so.customer_id
        LEFT JOIN promotions pr ON pr.id = so.promotion_id
        WHERE so.id = ?
        GROUP BY so.id
        "#,
    )
    .bind(sales_order_id)
    .fetch_optional(pool)
    .await?
    .ok_or_else(|| AppError::NotFound(format!("Không tìm thấy phiếu bán #{sales_order_id}")))?;

    let items = sqlx::query_as::<_, SaleOrderItemView>(
        r#"
        SELECT
            soi.id,
            soi.sales_order_id,
            soi.variant_id,
            p.name AS product_name,
            v.color,
            v.size,
            soi.qty,
            soi.unit_sale_price_vnd,
            soi.unit_cost_vnd_snapshot,
            (soi.qty * soi.unit_sale_price_vnd) AS line_total_vnd,
            (soi.qty * soi.unit_cost_vnd_snapshot) AS line_cost_vnd,
            (soi.qty * (soi.unit_sale_price_vnd - soi.unit_cost_vnd_snapshot)) AS line_profit_vnd
        FROM sales_order_items soi
        JOIN product_variants v ON v.id = soi.variant_id
        JOIN products p ON p.id = v.product_id
        WHERE soi.sales_order_id = ?
        ORDER BY soi.id ASC
        "#,
    )
    .bind(sales_order_id)
    .fetch_all(pool)
    .await?;

    Ok(SaleOrderDetail { order, items })
}
