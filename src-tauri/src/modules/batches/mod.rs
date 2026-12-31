//! Import batches, sub-batches, transit tracking codes, and full Sheet-2 style overview.

use serde::{Deserialize, Serialize};
use sqlx::{FromRow, SqlitePool};

use crate::domain::{pricing, AppError};

#[derive(Debug, Clone, Serialize, FromRow)]
pub struct BatchSummary {
    pub id: i64,
    pub batch_code: String,
    pub sub_batch: Option<String>,
    pub platform: String,
    pub ordered_at: Option<String>,
    pub received_at: Option<String>,
    pub description: Option<String>,
    pub order_count: i64,
    pub total_paid_vnd: i64,
    pub total_transit_shipping_vnd: i64,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, FromRow)]
pub struct ImportBatch {
    pub id: i64,
    pub batch_code: String,
    pub sub_batch: Option<String>,
    pub platform: String,
    pub ordered_at: Option<String>,
    pub received_at: Option<String>,
    pub description: Option<String>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, FromRow)]
pub struct TrackingCode {
    pub id: i64,
    pub batch_id: i64,
    pub tracking_code: String,
    pub sub_batch: Option<String>,
    pub ordered_at: Option<String>,
    pub received_at: Option<String>,
    pub description: Option<String>,
    pub first_kg_fee_cny_fen: Option<i64>,
    pub extra_kg_fee_cny_fen: Option<i64>,
    pub other_tax_cny_fen: Option<i64>,
    pub total_weight_g: Option<i64>,
    pub total_shipping_cny_fen: Option<i64>,
    pub total_shipping_vnd: Option<i64>,
    pub note: Option<String>,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct BatchDetail {
    pub batch: ImportBatch,
    pub tracking_codes: Vec<TrackingCode>,
}

/// Full summary row matching the user's Google Sheet 2 (per batch / sub-batch tracking package).
#[derive(Debug, Clone, Serialize)]
pub struct BatchOverviewRow {
    pub batch_id: i64,
    pub tracking_id: Option<i64>,
    pub batch_code: String,
    pub sub_batch: Option<String>,
    pub tracking_code: Option<String>,
    pub description: Option<String>,
    pub ordered_at: Option<String>,
    pub received_at: Option<String>,
    pub platform: String,
    pub shop_count: i64,
    pub total_item_qty: i64,
    pub total_paid_vnd: i64,
    pub total_payment_fee_vnd: i64,
    pub net_order_cny_fen: i64,
    pub net_paid_vnd: i64,
    pub exchange_rate_base_vnd: i64,
    pub exchange_rate_effective_vnd: i64,
    pub items_gross_cny_fen: i64,
    pub items_gross_vnd: i64,
    pub items_discounted_cny_fen: i64,
    pub items_discounted_vnd: i64,
    pub discount_ship_cny_fen: i64,
    pub discount_voucher_cny_fen: i64,
    pub domestic_shipping_cny_fen: i64,
    pub transit_shipping_cny_fen: i64,
    pub transit_shipping_vnd: i64,
}

#[derive(Debug, Clone, FromRow)]
struct RawOverviewRow {
    batch_id: i64,
    tracking_id: Option<i64>,
    batch_code: String,
    sub_batch: Option<String>,
    tracking_code: Option<String>,
    description: Option<String>,
    ordered_at: Option<String>,
    received_at: Option<String>,
    platform: String,
    shop_count: i64,
    total_item_qty: i64,
    total_paid_vnd: i64,
    total_payment_fee_vnd: i64,
    items_gross_cny_fen: i64,
    items_discounted_cny_fen: i64,
    discount_ship_cny_fen: i64,
    discount_voucher_cny_fen: i64,
    domestic_shipping_cny_fen: i64,
    transit_shipping_cny_fen: i64,
    transit_shipping_vnd: i64,
}

#[derive(Debug, Clone, Deserialize)]
pub struct CreateBatchInput {
    pub batch_code: String,
    pub sub_batch: Option<String>,
    pub platform: Option<String>,
    pub ordered_at: Option<String>,
    pub received_at: Option<String>,
    pub description: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct UpdateBatchInput {
    pub batch_code: Option<String>,
    pub sub_batch: Option<String>,
    pub platform: Option<String>,
    pub ordered_at: Option<String>,
    pub received_at: Option<String>,
    pub description: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct TrackingCodeInput {
    pub batch_id: i64,
    pub tracking_code: String,
    pub sub_batch: Option<String>,
    pub ordered_at: Option<String>,
    pub received_at: Option<String>,
    pub description: Option<String>,
    pub first_kg_fee_cny_fen: Option<i64>,
    pub extra_kg_fee_cny_fen: Option<i64>,
    pub other_tax_cny_fen: Option<i64>,
    pub total_weight_g: Option<i64>,
    pub total_shipping_cny_fen: Option<i64>,
    pub total_shipping_vnd: Option<i64>,
    pub note: Option<String>,
}

pub async fn list_batches(pool: &SqlitePool) -> Result<Vec<BatchSummary>, AppError> {
    let rows = sqlx::query_as::<_, BatchSummary>(
        r#"
        SELECT
            b.id,
            b.batch_code,
            b.sub_batch,
            b.platform,
            b.ordered_at,
            b.received_at,
            b.description,
            COUNT(po.id) AS order_count,
            COALESCE(SUM(CASE WHEN po.status != 'cancelled' THEN po.paid_vnd ELSE 0 END), 0) AS total_paid_vnd,
            COALESCE(SUM(CASE WHEN po.status != 'cancelled' THEN po.transit_shipping_vnd ELSE 0 END), 0) AS total_transit_shipping_vnd,
            b.created_at,
            b.updated_at
        FROM import_batches b
        LEFT JOIN purchase_orders po ON po.batch_id = b.id
        GROUP BY b.id
        ORDER BY b.id DESC
        "#,
    )
    .fetch_all(pool)
    .await?;

    Ok(rows)
}

/// Returns a Sheet-2 style overview table: one row per transit tracking package (or per batch if
/// a batch has no tracking codes yet), with fully reconciled shop counts, item quantities, FX rates,
/// clothing cost, vouchers, and shipping totals.
pub async fn list_batch_overview(pool: &SqlitePool) -> Result<Vec<BatchOverviewRow>, AppError> {
    let raw_rows = sqlx::query_as::<_, RawOverviewRow>(
        r#"
        WITH item_agg AS (
            SELECT
                order_id,
                COALESCE(SUM(qty), 0) AS qty_sum,
                COALESCE(SUM(qty * unit_price_cny_fen), 0) AS gross_cny,
                COALESCE(SUM(qty * CASE WHEN unit_discounted_cny_fen > 0 THEN unit_discounted_cny_fen ELSE unit_price_cny_fen END), 0) AS disc_cny
            FROM purchase_order_items
            WHERE item_status != 'cancelled'
            GROUP BY order_id
        ),
        disc_agg AS (
            SELECT
                order_id,
                COALESCE(SUM(CASE WHEN discount_type = 'shipping' THEN amount_cny_fen ELSE 0 END), 0) AS ship_disc,
                COALESCE(SUM(CASE WHEN discount_type != 'shipping' THEN amount_cny_fen ELSE 0 END), 0) AS voucher_disc
            FROM order_discounts
            GROUP BY order_id
        )
        SELECT
            b.id AS batch_id,
            tc.id AS tracking_id,
            b.batch_code,
            COALESCE(tc.sub_batch, b.sub_batch) AS sub_batch,
            tc.tracking_code,
            COALESCE(tc.description, b.description) AS description,
            COALESCE(tc.ordered_at, b.ordered_at) AS ordered_at,
            COALESCE(tc.received_at, b.received_at) AS received_at,
            b.platform,
            COUNT(CASE WHEN po.status != 'cancelled' THEN po.id END) AS shop_count,
            COALESCE(SUM(CASE WHEN po.status != 'cancelled' THEN COALESCE(ia.qty_sum, 0) ELSE 0 END), 0) AS total_item_qty,
            COALESCE(SUM(CASE WHEN po.status != 'cancelled' THEN po.paid_vnd ELSE 0 END), 0) AS total_paid_vnd,
            COALESCE(SUM(CASE WHEN po.status != 'cancelled' THEN po.payment_fee_vnd ELSE 0 END), 0) AS total_payment_fee_vnd,
            COALESCE(SUM(CASE WHEN po.status != 'cancelled' THEN COALESCE(ia.gross_cny, 0) ELSE 0 END), 0) AS items_gross_cny_fen,
            COALESCE(SUM(CASE WHEN po.status != 'cancelled' THEN COALESCE(ia.disc_cny, 0) ELSE 0 END), 0) AS items_discounted_cny_fen,
            COALESCE(SUM(CASE WHEN po.status != 'cancelled' THEN COALESCE(da.ship_disc, 0) ELSE 0 END), 0) AS discount_ship_cny_fen,
            COALESCE(SUM(CASE WHEN po.status != 'cancelled' THEN COALESCE(da.voucher_disc, 0) ELSE 0 END), 0) AS discount_voucher_cny_fen,
            COALESCE(SUM(CASE WHEN po.status != 'cancelled' THEN po.domestic_shipping_cny_fen ELSE 0 END), 0) AS domestic_shipping_cny_fen,
            COALESCE(SUM(CASE WHEN po.status != 'cancelled' THEN po.transit_shipping_cny_fen ELSE 0 END), 0) AS transit_shipping_cny_fen,
            COALESCE(SUM(CASE WHEN po.status != 'cancelled' THEN po.transit_shipping_vnd ELSE 0 END), 0) AS transit_shipping_vnd
        FROM import_batches b
        LEFT JOIN batch_tracking_codes tc ON tc.batch_id = b.id
        LEFT JOIN purchase_orders po ON po.batch_id = b.id
            AND (
                (tc.id IS NOT NULL AND po.tracking_code_id = tc.id)
                OR (tc.id IS NULL)
            )
        LEFT JOIN item_agg ia ON ia.order_id = po.id
        LEFT JOIN disc_agg da ON da.order_id = po.id
        GROUP BY b.id, tc.id
        ORDER BY b.id ASC, tc.id ASC
        "#,
    )
    .fetch_all(pool)
    .await?;

    let rows = raw_rows
        .into_iter()
        .map(|r| {
            let total_discount = r.discount_ship_cny_fen + r.discount_voucher_cny_fen;
            let p = pricing::compute_order_pricing(
                r.total_paid_vnd,
                r.total_payment_fee_vnd,
                r.items_gross_cny_fen,
                r.items_discounted_cny_fen,
                total_discount,
                r.domestic_shipping_cny_fen,
                r.transit_shipping_cny_fen,
                r.transit_shipping_vnd,
            );
            let items_gross_vnd = if p.exchange_rate_base_vnd > 0 {
                pricing::div_round_half_up(
                    r.items_gross_cny_fen as i128 * p.exchange_rate_base_vnd as i128,
                    100,
                )
            } else {
                0
            };
            let items_discounted_vnd = if p.exchange_rate_base_vnd > 0 {
                pricing::div_round_half_up(
                    r.items_discounted_cny_fen as i128 * p.exchange_rate_base_vnd as i128,
                    100,
                )
            } else {
                0
            };

            BatchOverviewRow {
                batch_id: r.batch_id,
                tracking_id: r.tracking_id,
                batch_code: r.batch_code,
                sub_batch: r.sub_batch,
                tracking_code: r.tracking_code,
                description: r.description,
                ordered_at: r.ordered_at,
                received_at: r.received_at,
                platform: r.platform,
                shop_count: r.shop_count,
                total_item_qty: r.total_item_qty,
                total_paid_vnd: r.total_paid_vnd,
                total_payment_fee_vnd: r.total_payment_fee_vnd,
                net_order_cny_fen: p.net_order_cny_fen,
                net_paid_vnd: p.net_paid_vnd,
                exchange_rate_base_vnd: p.exchange_rate_base_vnd,
                exchange_rate_effective_vnd: p.exchange_rate_effective_vnd,
                items_gross_cny_fen: r.items_gross_cny_fen,
                items_gross_vnd,
                items_discounted_cny_fen: r.items_discounted_cny_fen,
                items_discounted_vnd,
                discount_ship_cny_fen: r.discount_ship_cny_fen,
                discount_voucher_cny_fen: r.discount_voucher_cny_fen,
                domestic_shipping_cny_fen: r.domestic_shipping_cny_fen,
                transit_shipping_cny_fen: r.transit_shipping_cny_fen,
                transit_shipping_vnd: r.transit_shipping_vnd,
            }
        })
        .collect();

    Ok(rows)
}

pub async fn get_batch_detail(pool: &SqlitePool, batch_id: i64) -> Result<BatchDetail, AppError> {
    let batch = sqlx::query_as::<_, ImportBatch>(
        "SELECT id, batch_code, sub_batch, platform, ordered_at, received_at, description, created_at, updated_at FROM import_batches WHERE id = ?",
    )
    .bind(batch_id)
    .fetch_optional(pool)
    .await?
    .ok_or_else(|| AppError::NotFound(format!("Không tìm thấy đợt hàng #{batch_id}")))?;

    let tracking_codes = sqlx::query_as::<_, TrackingCode>(
        r#"
        SELECT
            id, batch_id, tracking_code,
            sub_batch, ordered_at, received_at, description,
            first_kg_fee_cny_fen, extra_kg_fee_cny_fen, other_tax_cny_fen,
            total_weight_g, total_shipping_cny_fen, total_shipping_vnd,
            note, created_at
        FROM batch_tracking_codes
        WHERE batch_id = ?
        ORDER BY id ASC
        "#,
    )
    .bind(batch_id)
    .fetch_all(pool)
    .await?;

    Ok(BatchDetail {
        batch,
        tracking_codes,
    })
}

pub async fn create_batch(
    pool: &SqlitePool,
    input: CreateBatchInput,
) -> Result<ImportBatch, AppError> {
    let code = input.batch_code.trim();
    if code.is_empty() {
        return Err(AppError::Validation("Mã đợt hàng không được để trống".into()));
    }

    let platform = input
        .platform
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or("taobao")
        .to_lowercase();

    let id = sqlx::query_scalar::<_, i64>(
        r#"
        INSERT INTO import_batches (batch_code, sub_batch, platform, ordered_at, received_at, description)
        VALUES (?, ?, ?, ?, ?, ?)
        RETURNING id
        "#,
    )
    .bind(code)
    .bind(input.sub_batch.as_deref().map(str::trim).filter(|s| !s.is_empty()))
    .bind(platform)
    .bind(input.ordered_at.as_deref().map(str::trim).filter(|s| !s.is_empty()))
    .bind(input.received_at.as_deref().map(str::trim).filter(|s| !s.is_empty()))
    .bind(input.description.as_deref().map(str::trim).filter(|s| !s.is_empty()))
    .fetch_one(pool)
    .await?;

    Ok(get_batch_detail(pool, id).await?.batch)
}

pub async fn update_batch(
    pool: &SqlitePool,
    batch_id: i64,
    input: UpdateBatchInput,
) -> Result<ImportBatch, AppError> {
    let current = get_batch_detail(pool, batch_id).await?.batch;

    let batch_code = input
        .batch_code
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or(&current.batch_code);
    let platform = input
        .platform
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or(&current.platform);

    sqlx::query(
        r#"
        UPDATE import_batches
        SET batch_code = ?,
            sub_batch = ?,
            platform = ?,
            ordered_at = ?,
            received_at = ?,
            description = ?,
            updated_at = datetime('now')
        WHERE id = ?
        "#,
    )
    .bind(batch_code)
    .bind(input.sub_batch.or(current.sub_batch))
    .bind(platform.to_lowercase())
    .bind(input.ordered_at.or(current.ordered_at))
    .bind(input.received_at.or(current.received_at))
    .bind(input.description.or(current.description))
    .bind(batch_id)
    .execute(pool)
    .await?;

    Ok(get_batch_detail(pool, batch_id).await?.batch)
}

pub async fn delete_batch(pool: &SqlitePool, batch_id: i64) -> Result<(), AppError> {
    let mut tx = pool.begin().await?;
    let order_ids: Vec<i64> =
        sqlx::query_scalar("SELECT id FROM purchase_orders WHERE batch_id = ?")
            .bind(batch_id)
            .fetch_all(&mut *tx)
            .await?;

    for order_id in order_ids {
        crate::modules::inventory::sync_purchase_order_stock(&mut tx, order_id, true).await?;
    }

    let res = sqlx::query("DELETE FROM import_batches WHERE id = ?")
        .bind(batch_id)
        .execute(&mut *tx)
        .await?;
    if res.rows_affected() == 0 {
        return Err(AppError::NotFound(format!("Không tìm thấy đợt hàng #{batch_id}")));
    }
    tx.commit().await?;
    Ok(())
}

pub async fn add_tracking_code(
    pool: &SqlitePool,
    input: TrackingCodeInput,
) -> Result<TrackingCode, AppError> {
    let code = input.tracking_code.trim();
    if code.is_empty() {
        return Err(AppError::Validation(
            "Mã tổng trung chuyển không được để trống".into(),
        ));
    }

    let id = sqlx::query_scalar::<_, i64>(
        r#"
        INSERT INTO batch_tracking_codes (
            batch_id, tracking_code,
            sub_batch, ordered_at, received_at, description,
            first_kg_fee_cny_fen, extra_kg_fee_cny_fen, other_tax_cny_fen,
            total_weight_g, total_shipping_cny_fen, total_shipping_vnd, note
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        RETURNING id
        "#,
    )
    .bind(input.batch_id)
    .bind(code)
    .bind(input.sub_batch.as_deref().map(str::trim).filter(|s| !s.is_empty()))
    .bind(input.ordered_at.as_deref().map(str::trim).filter(|s| !s.is_empty()))
    .bind(input.received_at.as_deref().map(str::trim).filter(|s| !s.is_empty()))
    .bind(input.description.as_deref().map(str::trim).filter(|s| !s.is_empty()))
    .bind(input.first_kg_fee_cny_fen)
    .bind(input.extra_kg_fee_cny_fen)
    .bind(input.other_tax_cny_fen)
    .bind(input.total_weight_g)
    .bind(input.total_shipping_cny_fen)
    .bind(input.total_shipping_vnd)
    .bind(input.note)
    .fetch_one(pool)
    .await?;

    get_tracking_code(pool, id).await
}

pub async fn get_tracking_code(pool: &SqlitePool, id: i64) -> Result<TrackingCode, AppError> {
    sqlx::query_as::<_, TrackingCode>(
        r#"
        SELECT
            id, batch_id, tracking_code,
            sub_batch, ordered_at, received_at, description,
            first_kg_fee_cny_fen, extra_kg_fee_cny_fen, other_tax_cny_fen,
            total_weight_g, total_shipping_cny_fen, total_shipping_vnd,
            note, created_at
        FROM batch_tracking_codes
        WHERE id = ?
        "#,
    )
    .bind(id)
    .fetch_optional(pool)
    .await?
    .ok_or_else(|| AppError::NotFound(format!("Không tìm thấy mã trung chuyển #{id}")))
}

pub async fn update_tracking_code(
    pool: &SqlitePool,
    id: i64,
    input: TrackingCodeInput,
) -> Result<TrackingCode, AppError> {
    let code = input.tracking_code.trim();
    if code.is_empty() {
        return Err(AppError::Validation(
            "Mã tổng trung chuyển không được để trống".into(),
        ));
    }

    let res = sqlx::query(
        r#"
        UPDATE batch_tracking_codes
        SET tracking_code = ?,
            sub_batch = ?,
            ordered_at = ?,
            received_at = ?,
            description = ?,
            first_kg_fee_cny_fen = ?,
            extra_kg_fee_cny_fen = ?,
            other_tax_cny_fen = ?,
            total_weight_g = ?,
            total_shipping_cny_fen = ?,
            total_shipping_vnd = ?,
            note = ?
        WHERE id = ?
        "#,
    )
    .bind(code)
    .bind(input.sub_batch.as_deref().map(str::trim).filter(|s| !s.is_empty()))
    .bind(input.ordered_at.as_deref().map(str::trim).filter(|s| !s.is_empty()))
    .bind(input.received_at.as_deref().map(str::trim).filter(|s| !s.is_empty()))
    .bind(input.description.as_deref().map(str::trim).filter(|s| !s.is_empty()))
    .bind(input.first_kg_fee_cny_fen)
    .bind(input.extra_kg_fee_cny_fen)
    .bind(input.other_tax_cny_fen)
    .bind(input.total_weight_g)
    .bind(input.total_shipping_cny_fen)
    .bind(input.total_shipping_vnd)
    .bind(input.note)
    .bind(id)
    .execute(pool)
    .await?;

    if res.rows_affected() == 0 {
        return Err(AppError::NotFound(format!("Không tìm thấy mã trung chuyển #{id}")));
    }

    get_tracking_code(pool, id).await
}

pub async fn delete_tracking_code(pool: &SqlitePool, id: i64) -> Result<(), AppError> {
    let res = sqlx::query("DELETE FROM batch_tracking_codes WHERE id = ?")
        .bind(id)
        .execute(pool)
        .await?;
    if res.rows_affected() == 0 {
        return Err(AppError::NotFound(format!("Không tìm thấy mã trung chuyển #{id}")));
    }
    Ok(())
}
