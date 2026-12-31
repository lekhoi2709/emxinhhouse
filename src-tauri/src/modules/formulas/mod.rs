//! User-defined calculation formulas (Calculator module) and direct "Apply to target" operations.

use serde::{Deserialize, Serialize};
use sqlx::{FromRow, SqlitePool};

use crate::domain::AppError;
use crate::modules::{cashflow, purchase_orders};

const VALID_SCOPES: [&str; 6] = [
    "standalone",
    "variant_sale_price",
    "order_payment_fee",
    "order_transit_shipping",
    "cashflow_expense",
    "cashflow_income",
];

#[derive(Debug, Clone, Serialize, FromRow)]
pub struct CustomFormula {
    pub id: i64,
    pub name: String,
    pub expression: String,
    pub description: Option<String>,
    pub target_scope: String,
    pub unit_label: String,
    pub variables_json: String,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Deserialize)]
pub struct SaveFormulaInput {
    pub name: String,
    pub expression: String,
    pub description: Option<String>,
    pub target_scope: String,
    pub unit_label: Option<String>,
    pub variables_json: String,
}

#[derive(Debug, Clone, Deserialize)]
pub struct ApplyFormulaResultInput {
    pub target_scope: String,
    pub result_value: i64,
    pub target_ids: Vec<i64>,
    pub note: Option<String>,
}

fn validate_scope(scope: &str) -> Result<String, AppError> {
    let s = scope.trim().to_lowercase();
    if VALID_SCOPES.contains(&s.as_str()) {
        Ok(s)
    } else {
        Err(AppError::Validation(format!(
            "Phạm vi áp dụng không hợp lệ: {scope}"
        )))
    }
}

pub async fn list_formulas(pool: &SqlitePool) -> Result<Vec<CustomFormula>, AppError> {
    let rows = sqlx::query_as::<_, CustomFormula>(
        r#"
        SELECT id, name, expression, description, target_scope, unit_label, variables_json, created_at, updated_at
        FROM custom_formulas
        ORDER BY id ASC
        "#,
    )
    .fetch_all(pool)
    .await?;
    Ok(rows)
}

pub async fn create_formula(
    pool: &SqlitePool,
    input: SaveFormulaInput,
) -> Result<CustomFormula, AppError> {
    let name = input.name.trim();
    let expr = input.expression.trim();
    if name.is_empty() {
        return Err(AppError::Validation("Tên công thức không được để trống".into()));
    }
    if expr.is_empty() {
        return Err(AppError::Validation("Biểu thức công thức không được để trống".into()));
    }
    let scope = validate_scope(&input.target_scope)?;
    let unit = input
        .unit_label
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or("₫");

    let id = sqlx::query_scalar::<_, i64>(
        r#"
        INSERT INTO custom_formulas (name, expression, description, target_scope, unit_label, variables_json)
        VALUES (?, ?, ?, ?, ?, ?)
        RETURNING id
        "#,
    )
    .bind(name)
    .bind(expr)
    .bind(input.description.as_deref().map(str::trim).filter(|s| !s.is_empty()))
    .bind(scope)
    .bind(unit)
    .bind(&input.variables_json)
    .fetch_one(pool)
    .await?;

    get_formula(pool, id).await
}

pub async fn get_formula(pool: &SqlitePool, id: i64) -> Result<CustomFormula, AppError> {
    sqlx::query_as::<_, CustomFormula>(
        "SELECT id, name, expression, description, target_scope, unit_label, variables_json, created_at, updated_at FROM custom_formulas WHERE id = ?",
    )
    .bind(id)
    .fetch_optional(pool)
    .await?
    .ok_or_else(|| AppError::NotFound(format!("Không tìm thấy công thức #{id}")))
}

pub async fn update_formula(
    pool: &SqlitePool,
    id: i64,
    input: SaveFormulaInput,
) -> Result<CustomFormula, AppError> {
    let name = input.name.trim();
    let expr = input.expression.trim();
    if name.is_empty() || expr.is_empty() {
        return Err(AppError::Validation(
            "Tên và biểu thức công thức không được để trống".into(),
        ));
    }
    let scope = validate_scope(&input.target_scope)?;
    let unit = input
        .unit_label
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or("₫");

    let res = sqlx::query(
        r#"
        UPDATE custom_formulas
        SET name = ?,
            expression = ?,
            description = ?,
            target_scope = ?,
            unit_label = ?,
            variables_json = ?,
            updated_at = datetime('now')
        WHERE id = ?
        "#,
    )
    .bind(name)
    .bind(expr)
    .bind(input.description.as_deref().map(str::trim).filter(|s| !s.is_empty()))
    .bind(scope)
    .bind(unit)
    .bind(&input.variables_json)
    .bind(id)
    .execute(pool)
    .await?;

    if res.rows_affected() == 0 {
        return Err(AppError::NotFound(format!("Không tìm thấy công thức #{id}")));
    }
    get_formula(pool, id).await
}

pub async fn delete_formula(pool: &SqlitePool, id: i64) -> Result<(), AppError> {
    let res = sqlx::query("DELETE FROM custom_formulas WHERE id = ?")
        .bind(id)
        .execute(pool)
        .await?;
    if res.rows_affected() == 0 {
        return Err(AppError::NotFound(format!("Không tìm thấy công thức #{id}")));
    }
    Ok(())
}

/// Applies a calculated integer result directly to the chosen domain entity(ies).
pub async fn apply_formula_result(
    pool: &SqlitePool,
    input: ApplyFormulaResultInput,
) -> Result<usize, AppError> {
    let scope = validate_scope(&input.target_scope)?;
    if input.result_value < 0 {
        return Err(AppError::Validation("Giá trị áp dụng không được âm".into()));
    }

    match scope.as_str() {
        "variant_sale_price" => {
            if input.target_ids.is_empty() {
                return Err(AppError::Validation("Vui lòng chọn ít nhất 1 SKU để áp dụng".into()));
            }
            let mut tx = pool.begin().await?;
            let mut updated = 0usize;
            for vid in &input.target_ids {
                let res = sqlx::query(
                    "UPDATE product_variants SET default_sale_price_vnd = ?, updated_at = datetime('now') WHERE id = ?",
                )
                .bind(input.result_value)
                .bind(vid)
                .execute(&mut *tx)
                .await?;
                updated += res.rows_affected() as usize;
            }
            tx.commit().await?;
            Ok(updated)
        }
        "order_payment_fee" => {
            if input.target_ids.is_empty() {
                return Err(AppError::Validation("Vui lòng chọn ít nhất 1 đơn shop".into()));
            }
            let mut updated = 0usize;
            for oid in &input.target_ids {
                let res = sqlx::query(
                    "UPDATE purchase_orders SET payment_fee_vnd = ?, updated_at = datetime('now') WHERE id = ?",
                )
                .bind(input.result_value)
                .bind(oid)
                .execute(pool)
                .await?;
                if res.rows_affected() > 0 {
                    let _ = purchase_orders::recalculate_order_costs(pool, *oid).await?;
                    updated += 1;
                }
            }
            Ok(updated)
        }
        "order_transit_shipping" => {
            if input.target_ids.is_empty() {
                return Err(AppError::Validation("Vui lòng chọn ít nhất 1 đơn shop".into()));
            }
            let mut updated = 0usize;
            for oid in &input.target_ids {
                let res = sqlx::query(
                    "UPDATE purchase_orders SET transit_shipping_vnd = ?, updated_at = datetime('now') WHERE id = ?",
                )
                .bind(input.result_value)
                .bind(oid)
                .execute(pool)
                .await?;
                if res.rows_affected() > 0 {
                    let _ = purchase_orders::recalculate_order_costs(pool, *oid).await?;
                    updated += 1;
                }
            }
            Ok(updated)
        }
        "cashflow_expense" | "cashflow_income" => {
            let entry_type = if scope == "cashflow_income" {
                "income"
            } else {
                "expense"
            };
            cashflow::create_cashflow_entry(
                pool,
                cashflow::CreateCashflowInput {
                    entry_type: entry_type.to_string(),
                    category: Some("calculator".to_string()),
                    amount_vnd: input.result_value,
                    occurred_at: None,
                    note: input.note.or_else(|| Some("Từ máy tính công thức".into())),
                },
            )
            .await?;
            Ok(1)
        }
        _ => Ok(0),
    }
}
