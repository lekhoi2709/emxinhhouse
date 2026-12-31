//! Import batches, sub-batches, and transit tracking codes.

use serde::{Deserialize, Serialize};
use sqlx::{FromRow, SqlitePool};

use crate::domain::AppError;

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
            first_kg_fee_cny_fen, extra_kg_fee_cny_fen, other_tax_cny_fen,
            total_weight_g, total_shipping_cny_fen, total_shipping_vnd, note
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        RETURNING id
        "#,
    )
    .bind(input.batch_id)
    .bind(code)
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
