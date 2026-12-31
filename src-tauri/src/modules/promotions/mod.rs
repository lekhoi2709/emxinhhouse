//! Boutique promotions & discount campaigns (percentage or fixed VND off).

use serde::{Deserialize, Serialize};
use sqlx::{FromRow, SqlitePool};

use crate::domain::AppError;

#[derive(Debug, Clone, Serialize, FromRow)]
pub struct Promotion {
    pub id: i64,
    pub name: String,
    pub code: Option<String>,
    pub discount_type: String,
    pub discount_value: i64,
    pub min_order_vnd: i64,
    pub active: bool,
    pub starts_at: Option<String>,
    pub ends_at: Option<String>,
    pub note: Option<String>,
    pub usage_count: i64,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Deserialize)]
pub struct SavePromotionInput {
    pub name: String,
    pub code: Option<String>,
    pub discount_type: String,
    pub discount_value: i64,
    pub min_order_vnd: Option<i64>,
    pub active: Option<bool>,
    pub starts_at: Option<String>,
    pub ends_at: Option<String>,
    pub note: Option<String>,
}

fn clean_opt(opt: &Option<String>) -> Option<&str> {
    opt.as_deref().map(str::trim).filter(|s| !s.is_empty())
}

fn validate_promo(input: &SavePromotionInput) -> Result<String, AppError> {
    if input.name.trim().is_empty() {
        return Err(AppError::Validation("Tên chương trình không được để trống".into()));
    }
    let dtype = input.discount_type.trim().to_lowercase();
    if dtype != "percent" && dtype != "fixed_vnd" {
        return Err(AppError::Validation(
            "Loại giảm giá phải là 'percent' hoặc 'fixed_vnd'".into(),
        ));
    }
    if input.discount_value < 0 {
        return Err(AppError::Validation("Mức giảm giá không được âm".into()));
    }
    if dtype == "percent" && input.discount_value > 100 {
        return Err(AppError::Validation("Phần trăm giảm giá tối đa 100%".into()));
    }
    if input.min_order_vnd.unwrap_or(0) < 0 {
        return Err(AppError::Validation("Đơn tối thiểu không được âm".into()));
    }
    Ok(dtype)
}

/// Computes integer VND discount for a given promotion and subtotal.
pub fn compute_discount_vnd(promo: &Promotion, subtotal_vnd: i64) -> i64 {
    if !promo.active || subtotal_vnd < promo.min_order_vnd || subtotal_vnd <= 0 {
        return 0;
    }
    let raw = match promo.discount_type.as_str() {
        "percent" => ((subtotal_vnd as i128) * (promo.discount_value as i128) / 100) as i64,
        "fixed_vnd" => promo.discount_value,
        _ => 0,
    };
    raw.clamp(0, subtotal_vnd)
}

pub async fn list_promotions(
    pool: &SqlitePool,
    active_only: bool,
) -> Result<Vec<Promotion>, AppError> {
    let rows = sqlx::query_as::<_, Promotion>(
        r#"
        SELECT
            p.id,
            p.name,
            p.code,
            p.discount_type,
            p.discount_value,
            p.min_order_vnd,
            (p.active != 0) AS active,
            p.starts_at,
            p.ends_at,
            p.note,
            COUNT(CASE WHEN so.status = 'completed' THEN so.id END) AS usage_count,
            p.created_at,
            p.updated_at
        FROM promotions p
        LEFT JOIN sales_orders so ON so.promotion_id = p.id
        WHERE (? = 0 OR p.active != 0)
        GROUP BY p.id
        ORDER BY p.active DESC, p.id DESC
        "#,
    )
    .bind(if active_only { 1 } else { 0 })
    .fetch_all(pool)
    .await?;
    Ok(rows)
}

pub async fn get_promotion(pool: &SqlitePool, id: i64) -> Result<Promotion, AppError> {
    sqlx::query_as::<_, Promotion>(
        r#"
        SELECT
            p.id,
            p.name,
            p.code,
            p.discount_type,
            p.discount_value,
            p.min_order_vnd,
            (p.active != 0) AS active,
            p.starts_at,
            p.ends_at,
            p.note,
            COUNT(CASE WHEN so.status = 'completed' THEN so.id END) AS usage_count,
            p.created_at,
            p.updated_at
        FROM promotions p
        LEFT JOIN sales_orders so ON so.promotion_id = p.id
        WHERE p.id = ?
        GROUP BY p.id
        "#,
    )
    .bind(id)
    .fetch_optional(pool)
    .await?
    .ok_or_else(|| AppError::NotFound(format!("Không tìm thấy khuyến mãi #{id}")))
}

pub async fn create_promotion(
    pool: &SqlitePool,
    input: SavePromotionInput,
) -> Result<Promotion, AppError> {
    let dtype = validate_promo(&input)?;
    let id = sqlx::query_scalar::<_, i64>(
        r#"
        INSERT INTO promotions (
            name, code, discount_type, discount_value, min_order_vnd, active, starts_at, ends_at, note
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        RETURNING id
        "#,
    )
    .bind(input.name.trim())
    .bind(clean_opt(&input.code))
    .bind(dtype)
    .bind(input.discount_value)
    .bind(input.min_order_vnd.unwrap_or(0))
    .bind(if input.active.unwrap_or(true) { 1 } else { 0 })
    .bind(clean_opt(&input.starts_at))
    .bind(clean_opt(&input.ends_at))
    .bind(clean_opt(&input.note))
    .fetch_one(pool)
    .await?;

    get_promotion(pool, id).await
}

pub async fn update_promotion(
    pool: &SqlitePool,
    id: i64,
    input: SavePromotionInput,
) -> Result<Promotion, AppError> {
    let dtype = validate_promo(&input)?;
    let res = sqlx::query(
        r#"
        UPDATE promotions
        SET name = ?,
            code = ?,
            discount_type = ?,
            discount_value = ?,
            min_order_vnd = ?,
            active = ?,
            starts_at = ?,
            ends_at = ?,
            note = ?,
            updated_at = datetime('now')
        WHERE id = ?
        "#,
    )
    .bind(input.name.trim())
    .bind(clean_opt(&input.code))
    .bind(dtype)
    .bind(input.discount_value)
    .bind(input.min_order_vnd.unwrap_or(0))
    .bind(if input.active.unwrap_or(true) { 1 } else { 0 })
    .bind(clean_opt(&input.starts_at))
    .bind(clean_opt(&input.ends_at))
    .bind(clean_opt(&input.note))
    .bind(id)
    .execute(pool)
    .await?;

    if res.rows_affected() == 0 {
        return Err(AppError::NotFound(format!("Không tìm thấy khuyến mãi #{id}")));
    }
    get_promotion(pool, id).await
}

pub async fn toggle_promotion(pool: &SqlitePool, id: i64, active: bool) -> Result<Promotion, AppError> {
    let res = sqlx::query(
        "UPDATE promotions SET active = ?, updated_at = datetime('now') WHERE id = ?",
    )
    .bind(if active { 1 } else { 0 })
    .bind(id)
    .execute(pool)
    .await?;
    if res.rows_affected() == 0 {
        return Err(AppError::NotFound(format!("Không tìm thấy khuyến mãi #{id}")));
    }
    get_promotion(pool, id).await
}

pub async fn delete_promotion(pool: &SqlitePool, id: i64) -> Result<(), AppError> {
    let res = sqlx::query("DELETE FROM promotions WHERE id = ?")
        .bind(id)
        .execute(pool)
        .await?;
    if res.rows_affected() == 0 {
        return Err(AppError::NotFound(format!("Không tìm thấy khuyến mãi #{id}")));
    }
    Ok(())
}
