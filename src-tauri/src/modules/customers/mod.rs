//! Local customer directory with live purchase statistics from completed sales orders.

use serde::{Deserialize, Serialize};
use sqlx::{FromRow, SqlitePool};

use crate::domain::AppError;

#[derive(Debug, Clone, Serialize, FromRow)]
pub struct CustomerSummary {
    pub id: i64,
    pub name: String,
    pub phone: Option<String>,
    pub social_handle: Option<String>,
    pub address: Option<String>,
    pub note: Option<String>,
    pub order_count: i64,
    pub total_spent_vnd: i64,
    pub last_order_at: Option<String>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Deserialize)]
pub struct SaveCustomerInput {
    pub name: String,
    pub phone: Option<String>,
    pub social_handle: Option<String>,
    pub address: Option<String>,
    pub note: Option<String>,
}

fn clean_opt(opt: &Option<String>) -> Option<&str> {
    opt.as_deref().map(str::trim).filter(|s| !s.is_empty())
}

pub async fn list_customers(
    pool: &SqlitePool,
    search: Option<&str>,
) -> Result<Vec<CustomerSummary>, AppError> {
    let pattern = format!("%{}%", search.unwrap_or("").trim());
    let rows = sqlx::query_as::<_, CustomerSummary>(
        r#"
        SELECT
            c.id,
            c.name,
            c.phone,
            c.social_handle,
            c.address,
            c.note,
            COUNT(CASE WHEN so.status = 'completed' THEN so.id END) AS order_count,
            COALESCE(SUM(CASE WHEN so.status = 'completed' THEN so.total_vnd ELSE 0 END), 0) AS total_spent_vnd,
            MAX(CASE WHEN so.status = 'completed' THEN so.sold_at END) AS last_order_at,
            c.created_at,
            c.updated_at
        FROM customers c
        LEFT JOIN sales_orders so ON so.customer_id = c.id
        WHERE c.name LIKE ? OR COALESCE(c.phone, '') LIKE ? OR COALESCE(c.social_handle, '') LIKE ?
        GROUP BY c.id
        ORDER BY total_spent_vnd DESC, c.name ASC
        "#,
    )
    .bind(&pattern)
    .bind(&pattern)
    .bind(&pattern)
    .fetch_all(pool)
    .await?;
    Ok(rows)
}

pub async fn get_customer(pool: &SqlitePool, id: i64) -> Result<CustomerSummary, AppError> {
    sqlx::query_as::<_, CustomerSummary>(
        r#"
        SELECT
            c.id,
            c.name,
            c.phone,
            c.social_handle,
            c.address,
            c.note,
            COUNT(CASE WHEN so.status = 'completed' THEN so.id END) AS order_count,
            COALESCE(SUM(CASE WHEN so.status = 'completed' THEN so.total_vnd ELSE 0 END), 0) AS total_spent_vnd,
            MAX(CASE WHEN so.status = 'completed' THEN so.sold_at END) AS last_order_at,
            c.created_at,
            c.updated_at
        FROM customers c
        LEFT JOIN sales_orders so ON so.customer_id = c.id
        WHERE c.id = ?
        GROUP BY c.id
        "#,
    )
    .bind(id)
    .fetch_optional(pool)
    .await?
    .ok_or_else(|| AppError::NotFound(format!("Không tìm thấy khách hàng #{id}")))
}

pub async fn create_customer(
    pool: &SqlitePool,
    input: SaveCustomerInput,
) -> Result<CustomerSummary, AppError> {
    let name = input.name.trim();
    if name.is_empty() {
        return Err(AppError::Validation("Tên khách hàng không được để trống".into()));
    }

    let id = sqlx::query_scalar::<_, i64>(
        r#"
        INSERT INTO customers (name, phone, social_handle, address, note)
        VALUES (?, ?, ?, ?, ?)
        RETURNING id
        "#,
    )
    .bind(name)
    .bind(clean_opt(&input.phone))
    .bind(clean_opt(&input.social_handle))
    .bind(clean_opt(&input.address))
    .bind(clean_opt(&input.note))
    .fetch_one(pool)
    .await?;

    get_customer(pool, id).await
}

pub async fn update_customer(
    pool: &SqlitePool,
    id: i64,
    input: SaveCustomerInput,
) -> Result<CustomerSummary, AppError> {
    let name = input.name.trim();
    if name.is_empty() {
        return Err(AppError::Validation("Tên khách hàng không được để trống".into()));
    }

    let res = sqlx::query(
        r#"
        UPDATE customers
        SET name = ?,
            phone = ?,
            social_handle = ?,
            address = ?,
            note = ?,
            updated_at = datetime('now')
        WHERE id = ?
        "#,
    )
    .bind(name)
    .bind(clean_opt(&input.phone))
    .bind(clean_opt(&input.social_handle))
    .bind(clean_opt(&input.address))
    .bind(clean_opt(&input.note))
    .bind(id)
    .execute(pool)
    .await?;

    if res.rows_affected() == 0 {
        return Err(AppError::NotFound(format!("Không tìm thấy khách hàng #{id}")));
    }
    get_customer(pool, id).await
}

pub async fn delete_customer(pool: &SqlitePool, id: i64) -> Result<(), AppError> {
    let res = sqlx::query("DELETE FROM customers WHERE id = ?")
        .bind(id)
        .execute(pool)
        .await?;
    if res.rows_affected() == 0 {
        return Err(AppError::NotFound(format!("Không tìm thấy khách hàng #{id}")));
    }
    Ok(())
}
