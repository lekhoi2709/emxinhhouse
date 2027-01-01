//! Product catalog and SKU variants (product × color × size).

use serde::{Deserialize, Serialize};
use sqlx::{FromRow, SqlitePool};

use crate::domain::AppError;

#[derive(Debug, Clone, Serialize, FromRow)]
pub struct Product {
    pub id: i64,
    pub name: String,
    pub category: Option<String>,
    pub description: Option<String>,
    pub cover_image_path: Option<String>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, FromRow)]
pub struct ProductVariant {
    pub id: i64,
    pub product_id: i64,
    pub sku_code: Option<String>,
    pub color: String,
    pub size: String,
    pub stock_qty: i64,
    pub default_sale_price_vnd: Option<i64>,
    pub last_unit_cost_vnd: Option<i64>,
    pub image_path: Option<String>,
    pub note: Option<String>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct ProductWithVariants {
    pub product: Product,
    pub variants: Vec<ProductVariant>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct CreateProductInput {
    pub name: String,
    pub category: Option<String>,
    pub description: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct CreateVariantInput {
    pub product_id: i64,
    pub sku_code: Option<String>,
    pub color: Option<String>,
    pub size: Option<String>,
    pub default_sale_price_vnd: Option<i64>,
    pub note: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct UpdateVariantInput {
    pub sku_code: Option<String>,
    pub color: Option<String>,
    pub size: Option<String>,
    pub default_sale_price_vnd: Option<i64>,
    pub note: Option<String>,
}

pub async fn list_products(
    pool: &SqlitePool,
    search: Option<&str>,
) -> Result<Vec<ProductWithVariants>, AppError> {
    let pattern = format!("%{}%", search.unwrap_or("").trim());
    let products = sqlx::query_as::<_, Product>(
        r#"
        SELECT id, name, category, description, cover_image_path, created_at, updated_at
        FROM products
        WHERE name LIKE ?
        ORDER BY name ASC, id DESC
        "#,
    )
    .bind(&pattern)
    .fetch_all(pool)
    .await?;

    let all_variants = sqlx::query_as::<_, ProductVariant>(
        r#"
        SELECT
            id, product_id, sku_code, color, size, stock_qty,
            default_sale_price_vnd, last_unit_cost_vnd, image_path,
            note, created_at, updated_at
        FROM product_variants
        ORDER BY color ASC, size ASC, id ASC
        "#,
    )
    .fetch_all(pool)
    .await?;

    let result = products
        .into_iter()
        .map(|product| {
            let variants = all_variants
                .iter()
                .filter(|v| v.product_id == product.id)
                .cloned()
                .collect();
            ProductWithVariants { product, variants }
        })
        .collect();

    Ok(result)
}

pub async fn create_product(
    pool: &SqlitePool,
    input: CreateProductInput,
) -> Result<Product, AppError> {
    let name = input.name.trim();
    if name.is_empty() {
        return Err(AppError::Validation("Tên sản phẩm không được để trống".into()));
    }

    let id = sqlx::query_scalar::<_, i64>(
        "INSERT INTO products (name, category, description) VALUES (?, ?, ?) RETURNING id",
    )
    .bind(name)
    .bind(input.category.as_deref().map(str::trim).filter(|s| !s.is_empty()))
    .bind(input.description.as_deref().map(str::trim).filter(|s| !s.is_empty()))
    .fetch_one(pool)
    .await?;

    sqlx::query_as::<_, Product>(
        "SELECT id, name, category, description, cover_image_path, created_at, updated_at FROM products WHERE id = ?",
    )
    .bind(id)
    .fetch_one(pool)
    .await
    .map_err(Into::into)
}

pub async fn create_variant(
    pool: &SqlitePool,
    input: CreateVariantInput,
) -> Result<ProductVariant, AppError> {
    let color = input.color.as_deref().unwrap_or("").trim().to_string();
    let size = {
        let s = input.size.as_deref().unwrap_or("").trim();
        if s.is_empty() {
            "Freesize".to_string()
        } else {
            s.to_string()
        }
    };

    let id = sqlx::query_scalar::<_, i64>(
        r#"
        INSERT INTO product_variants (product_id, sku_code, color, size, default_sale_price_vnd, note)
        VALUES (?, ?, ?, ?, ?, ?)
        RETURNING id
        "#,
    )
    .bind(input.product_id)
    .bind(input.sku_code.as_deref().map(str::trim).filter(|s| !s.is_empty()))
    .bind(color)
    .bind(size)
    .bind(input.default_sale_price_vnd)
    .bind(input.note)
    .fetch_one(pool)
    .await?;

    get_variant(pool, id).await
}

pub async fn get_variant(pool: &SqlitePool, id: i64) -> Result<ProductVariant, AppError> {
    sqlx::query_as::<_, ProductVariant>(
        r#"
        SELECT
            id, product_id, sku_code, color, size, stock_qty,
            default_sale_price_vnd, last_unit_cost_vnd, image_path,
            note, created_at, updated_at
        FROM product_variants
        WHERE id = ?
        "#,
    )
    .bind(id)
    .fetch_optional(pool)
    .await?
    .ok_or_else(|| AppError::NotFound(format!("Không tìm thấy biến thể SKU #{id}")))
}

pub async fn update_variant(
    pool: &SqlitePool,
    id: i64,
    input: UpdateVariantInput,
) -> Result<ProductVariant, AppError> {
    let current = get_variant(pool, id).await?;

    sqlx::query(
        r#"
        UPDATE product_variants
        SET sku_code = ?,
            color = ?,
            size = ?,
            default_sale_price_vnd = ?,
            note = ?,
            updated_at = datetime('now')
        WHERE id = ?
        "#,
    )
    .bind(input.sku_code.or(current.sku_code))
    .bind(input.color.unwrap_or(current.color))
    .bind(input.size.unwrap_or(current.size))
    .bind(input.default_sale_price_vnd.or(current.default_sale_price_vnd))
    .bind(input.note.or(current.note))
    .bind(id)
    .execute(pool)
    .await?;

    get_variant(pool, id).await
}

#[derive(Debug, Clone, Deserialize)]
pub struct BulkUpdateSalePriceInput {
    pub variant_ids: Vec<i64>,
    /// `"margin"` (target profit margin % on sale price: cost / (1 - pct/100)),
    /// `"markup"` (cost * (1 + pct/100)), or `"fixed"` (direct VND price).
    pub mode: String,
    pub value: f64,
    /// Rounding increment in VND (e.g. 1000 rounds to nearest 1.000₫; <= 1 disables rounding).
    pub round_step_vnd: Option<i64>,
}

/// Updates `default_sale_price_vnd` across multiple variants in a single SQLite transaction.
/// In `margin` / `markup` mode, variants without a positive `last_unit_cost_vnd` are safely skipped.
pub async fn bulk_update_variant_prices(
    pool: &SqlitePool,
    input: BulkUpdateSalePriceInput,
) -> Result<usize, AppError> {
    if input.variant_ids.is_empty() {
        return Err(AppError::Validation(
            "Vui lòng chọn ít nhất 1 biến thể SKU".into(),
        ));
    }

    let mode = input.mode.trim().to_lowercase();
    if !matches!(mode.as_str(), "margin" | "markup" | "fixed") {
        return Err(AppError::Validation(
            "Chế độ gán giá phải là 'margin', 'markup' hoặc 'fixed'".into(),
        ));
    }
    if !input.value.is_finite() || input.value < 0.0 {
        return Err(AppError::Validation("Giá trị phải là số không âm".into()));
    }
    if mode == "margin" && input.value >= 95.0 {
        return Err(AppError::Validation(
            "Biên lợi nhuận mục tiêu phải nhỏ hơn 95%".into(),
        ));
    }

    let step = input.round_step_vnd.unwrap_or(1000);
    let mut tx = pool.begin().await?;
    let mut updated: usize = 0;

    for variant_id in &input.variant_ids {
        let cost_opt: Option<Option<i64>> =
            sqlx::query_scalar("SELECT last_unit_cost_vnd FROM product_variants WHERE id = ?")
                .bind(variant_id)
                .fetch_optional(&mut *tx)
                .await?;

        let Some(last_cost) = cost_opt else {
            continue;
        };

        let raw_price: f64 = match mode.as_str() {
            "fixed" => input.value,
            "margin" => {
                let Some(cost) = last_cost.filter(|&c| c > 0) else {
                    continue;
                };
                (cost as f64) / (1.0 - input.value / 100.0)
            }
            "markup" => {
                let Some(cost) = last_cost.filter(|&c| c > 0) else {
                    continue;
                };
                (cost as f64) * (1.0 + input.value / 100.0)
            }
            _ => continue,
        };

        let final_price = if step > 1 {
            ((raw_price / (step as f64)).round() as i64 * step).max(0)
        } else {
            (raw_price.round() as i64).max(0)
        };

        let res = sqlx::query(
            "UPDATE product_variants SET default_sale_price_vnd = ?, updated_at = datetime('now') WHERE id = ?",
        )
        .bind(final_price)
        .bind(variant_id)
        .execute(&mut *tx)
        .await?;

        if res.rows_affected() > 0 {
            updated += 1;
        }
    }

    tx.commit().await?;
    Ok(updated)
}

pub async fn delete_variant(pool: &SqlitePool, id: i64) -> Result<(), AppError> {
    let res = sqlx::query("DELETE FROM product_variants WHERE id = ?")
        .bind(id)
        .execute(pool)
        .await?;
    if res.rows_affected() == 0 {
        return Err(AppError::NotFound(format!("Không tìm thấy biến thể SKU #{id}")));
    }
    Ok(())
}

/// Finds an existing product/variant by (name, color, size) or creates them automatically.
pub async fn find_or_create_variant(
    pool: &SqlitePool,
    product_name: &str,
    color: Option<&str>,
    size: Option<&str>,
) -> Result<ProductVariant, AppError> {
    let name = product_name.trim();
    if name.is_empty() {
        return Err(AppError::Validation("Tên sản phẩm không được để trống".into()));
    }

    let norm_color = color.unwrap_or("").trim();
    let norm_size = {
        let s = size.unwrap_or("").trim();
        if s.is_empty() { "Freesize" } else { s }
    };

    let product_id = match sqlx::query_scalar::<_, i64>(
        "SELECT id FROM products WHERE LOWER(name) = LOWER(?) LIMIT 1",
    )
    .bind(name)
    .fetch_optional(pool)
    .await?
    {
        Some(id) => id,
        None => {
            sqlx::query_scalar::<_, i64>(
                "INSERT INTO products (name) VALUES (?) RETURNING id",
            )
            .bind(name)
            .fetch_one(pool)
            .await?
        }
    };

    if let Some(existing) = sqlx::query_as::<_, ProductVariant>(
        r#"
        SELECT
            id, product_id, sku_code, color, size, stock_qty,
            default_sale_price_vnd, last_unit_cost_vnd, image_path,
            note, created_at, updated_at
        FROM product_variants
        WHERE product_id = ? AND LOWER(color) = LOWER(?) AND LOWER(size) = LOWER(?)
        LIMIT 1
        "#,
    )
    .bind(product_id)
    .bind(norm_color)
    .bind(norm_size)
    .fetch_optional(pool)
    .await?
    {
        return Ok(existing);
    }

    create_variant(
        pool,
        CreateVariantInput {
            product_id,
            sku_code: None,
            color: Some(norm_color.to_string()),
            size: Some(norm_size.to_string()),
            default_sale_price_vnd: None,
            note: None,
        },
    )
    .await
}
