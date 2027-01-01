//! Cashflow management (Quản lý thu chi): combines manual income/expense entries
//! with automatic flows from offline retail sales and import purchase orders.

use serde::{Deserialize, Serialize};
use sqlx::{FromRow, SqlitePool};

use crate::domain::AppError;

#[derive(Debug, Clone, Serialize, FromRow)]
pub struct CashflowEntry {
    pub id: i64,
    pub entry_type: String,
    pub category: String,
    pub amount_vnd: i64,
    pub occurred_at: String,
    pub note: Option<String>,
    pub source: String, // 'manual' | 'sales_order' | 'purchase_order'
    pub ref_id: Option<i64>,
}

#[derive(Debug, Clone, Serialize)]
pub struct CashflowSummary {
    pub total_income_vnd: i64,
    pub total_expense_vnd: i64,
    pub net_cashflow_vnd: i64,
    pub sales_income_vnd: i64,
    pub purchase_expense_vnd: i64,
    pub manual_income_vnd: i64,
    pub manual_expense_vnd: i64,
}

#[derive(Debug, Clone, Serialize)]
pub struct CashflowResponse {
    pub entries: Vec<CashflowEntry>,
    pub summary: CashflowSummary,
}

#[derive(Debug, Clone, Deserialize)]
pub struct CreateCashflowInput {
    pub entry_type: String,
    pub category: Option<String>,
    pub amount_vnd: i64,
    pub occurred_at: Option<String>,
    pub note: Option<String>,
}

pub async fn list_cashflow(
    pool: &SqlitePool,
    entry_type_filter: Option<&str>,
    source_filter: Option<&str>,
    date_from: Option<&str>,
    date_to: Option<&str>,
) -> Result<CashflowResponse, AppError> {
    let type_f = entry_type_filter.unwrap_or("all").trim().to_lowercase();
    let src_f = source_filter.unwrap_or("all").trim().to_lowercase();
    let from_clean = date_from.map(str::trim).filter(|s| !s.is_empty());
    let to_clean = date_to.map(str::trim).filter(|s| !s.is_empty());

    let rows = sqlx::query_as::<_, CashflowEntry>(
        r#"
        SELECT id, entry_type, category, amount_vnd, occurred_at, note, source, ref_id
        FROM (
            SELECT
                id,
                entry_type,
                category,
                amount_vnd,
                occurred_at,
                note,
                'manual' AS source,
                NULL AS ref_id
            FROM cashflow_entries

            UNION ALL

            SELECT
                -id AS id,
                'income' AS entry_type,
                'sales_offline' AS category,
                total_vnd AS amount_vnd,
                sold_at AS occurred_at,
                COALESCE(note, 'Phiếu bán lẻ #' || id) AS note,
                'sales_order' AS source,
                id AS ref_id
            FROM sales_orders
            WHERE status = 'completed'

            UNION ALL

            SELECT
                -(1000000000 + id) AS id,
                'expense' AS entry_type,
                'import_goods' AS category,
                (paid_vnd + transit_shipping_vnd) AS amount_vnd,
                created_at AS occurred_at,
                COALESCE(shop_name, 'Đơn nhập') || COALESCE(' · #' || shop_order_code, '') AS note,
                'purchase_order' AS source,
                id AS ref_id
            FROM purchase_orders
            WHERE status != 'cancelled' AND (paid_vnd + transit_shipping_vnd) > 0
        ) combined
        WHERE (? = 'all' OR entry_type = ?)
          AND (? = 'all' OR source = ?)
          AND (? IS NULL OR substr(occurred_at, 1, 10) >= ?)
          AND (? IS NULL OR substr(occurred_at, 1, 10) <= ?)
        ORDER BY occurred_at DESC, id DESC
        LIMIT 500
        "#,
    )
    .bind(&type_f)
    .bind(&type_f)
    .bind(&src_f)
    .bind(&src_f)
    .bind(from_clean)
    .bind(from_clean)
    .bind(to_clean)
    .bind(to_clean)
    .fetch_all(pool)
    .await?;

    let mut total_income_vnd: i64 = 0;
    let mut total_expense_vnd: i64 = 0;
    let mut sales_income_vnd: i64 = 0;
    let mut purchase_expense_vnd: i64 = 0;
    let mut manual_income_vnd: i64 = 0;
    let mut manual_expense_vnd: i64 = 0;

    for e in &rows {
        if e.entry_type == "income" {
            total_income_vnd += e.amount_vnd;
            if e.source == "sales_order" {
                sales_income_vnd += e.amount_vnd;
            } else {
                manual_income_vnd += e.amount_vnd;
            }
        } else {
            total_expense_vnd += e.amount_vnd;
            if e.source == "purchase_order" {
                purchase_expense_vnd += e.amount_vnd;
            } else {
                manual_expense_vnd += e.amount_vnd;
            }
        }
    }

    Ok(CashflowResponse {
        entries: rows,
        summary: CashflowSummary {
            total_income_vnd,
            total_expense_vnd,
            net_cashflow_vnd: total_income_vnd - total_expense_vnd,
            sales_income_vnd,
            purchase_expense_vnd,
            manual_income_vnd,
            manual_expense_vnd,
        },
    })
}

pub async fn create_cashflow_entry(
    pool: &SqlitePool,
    input: CreateCashflowInput,
) -> Result<CashflowEntry, AppError> {
    let etype = input.entry_type.trim().to_lowercase();
    if etype != "income" && etype != "expense" {
        return Err(AppError::Validation(
            "Loại thu/chi phải là 'income' hoặc 'expense'".into(),
        ));
    }
    if input.amount_vnd <= 0 {
        return Err(AppError::Validation("Số tiền phải lớn hơn 0".into()));
    }

    let category = input
        .category
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or("other");
    let occurred = input
        .occurred_at
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty());

    let id = if let Some(ts) = occurred {
        sqlx::query_scalar::<_, i64>(
            r#"
            INSERT INTO cashflow_entries (entry_type, category, amount_vnd, occurred_at, note)
            VALUES (?, ?, ?, ?, ?)
            RETURNING id
            "#,
        )
        .bind(&etype)
        .bind(category)
        .bind(input.amount_vnd)
        .bind(ts)
        .bind(input.note.as_deref().map(str::trim).filter(|s| !s.is_empty()))
        .fetch_one(pool)
        .await?
    } else {
        sqlx::query_scalar::<_, i64>(
            r#"
            INSERT INTO cashflow_entries (entry_type, category, amount_vnd, note)
            VALUES (?, ?, ?, ?)
            RETURNING id
            "#,
        )
        .bind(&etype)
        .bind(category)
        .bind(input.amount_vnd)
        .bind(input.note.as_deref().map(str::trim).filter(|s| !s.is_empty()))
        .fetch_one(pool)
        .await?
    };

    sqlx::query_as::<_, CashflowEntry>(
        "SELECT id, entry_type, category, amount_vnd, occurred_at, note, 'manual' AS source, NULL AS ref_id FROM cashflow_entries WHERE id = ?",
    )
    .bind(id)
    .fetch_one(pool)
    .await
    .map_err(Into::into)
}

pub async fn delete_cashflow_entry(pool: &SqlitePool, id: i64) -> Result<(), AppError> {
    if id <= 0 {
        return Err(AppError::Validation(
            "Chỉ có thể xoá các khoản thu/chi thủ công (khoản tự động lấy từ đơn bán/nhập).".into(),
        ));
    }
    let res = sqlx::query("DELETE FROM cashflow_entries WHERE id = ?")
        .bind(id)
        .execute(pool)
        .await?;
    if res.rows_affected() == 0 {
        return Err(AppError::NotFound(format!("Không tìm thấy khoản thu/chi #{id}")));
    }
    Ok(())
}
