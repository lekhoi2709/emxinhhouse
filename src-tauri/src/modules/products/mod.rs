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
    pub available_colors: Option<String>,
    pub available_sizes: Option<String>,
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
    pub available_colors: Option<String>,
    pub available_sizes: Option<String>,
}

/// Splits comma/semicolon/newline-separated option lists, trims, deduplicates case-insensitively
/// while preserving insertion order, and joins with `", "`.
pub fn normalize_option_list(raw: Option<&str>) -> Option<String> {
    let input = raw?;
    let mut seen: Vec<String> = Vec::new();
    let mut out: Vec<String> = Vec::new();
    for part in input.split(|c| c == ',' || c == ';' || c == '\n') {
        let trimmed = part.trim();
        if trimmed.is_empty() {
            continue;
        }
        let lower = trimmed.to_lowercase();
        if !seen.contains(&lower) {
            seen.push(lower);
            out.push(trimmed.to_string());
        }
    }
    if out.is_empty() {
        None
    } else {
        Some(out.join(", "))
    }
}

/// Merges incoming variant color/size tokens into an existing comma-separated catalog list.
pub fn merge_option_list(existing: Option<&str>, incoming: &str) -> Option<String> {
    let mut combined = String::new();
    if let Some(ex) = existing {
        combined.push_str(ex);
    }
    if !incoming.trim().is_empty() {
        if !combined.is_empty() {
            combined.push_str(", ");
        }
        combined.push_str(incoming);
    }
    normalize_option_list(Some(&combined))
}

/// Ensures any imported or added variant's color & size are registered on its parent product's
/// `available_colors` and `available_sizes` catalog fields.
pub async fn merge_product_catalog_options_conn(
    conn: &mut sqlx::SqliteConnection,
    product_id: i64,
    color: &str,
    size: &str,
) -> Result<(), AppError> {
    if color.trim().is_empty() && size.trim().is_empty() {
        return Ok(());
    }
    let current: Option<(Option<String>, Option<String>)> = sqlx::query_as(
        "SELECT available_colors, available_sizes FROM products WHERE id = ?",
    )
    .bind(product_id)
    .fetch_optional(&mut *conn)
    .await?;

    let Some((cur_colors, cur_sizes)) = current else {
        return Ok(());
    };

    let next_colors = merge_option_list(cur_colors.as_deref(), color);
    let next_sizes = merge_option_list(cur_sizes.as_deref(), size);

    if next_colors != cur_colors || next_sizes != cur_sizes {
        sqlx::query(
            "UPDATE products SET available_colors = ?, available_sizes = ?, updated_at = datetime('now') WHERE id = ?",
        )
        .bind(next_colors)
        .bind(next_sizes)
        .bind(product_id)
        .execute(&mut *conn)
        .await?;
    }
    Ok(())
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
        SELECT id, name, category, description, available_colors, available_sizes, cover_image_path, created_at, updated_at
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
        "INSERT INTO products (name, category, description, available_colors, available_sizes) VALUES (?, ?, ?, ?, ?) RETURNING id",
    )
    .bind(name)
    .bind(input.category.as_deref().map(str::trim).filter(|s| !s.is_empty()))
    .bind(input.description.as_deref().map(str::trim).filter(|s| !s.is_empty()))
    .bind(normalize_option_list(input.available_colors.as_deref()))
    .bind(normalize_option_list(input.available_sizes.as_deref()))
    .fetch_one(pool)
    .await?;

    sqlx::query_as::<_, Product>(
        "SELECT id, name, category, description, available_colors, available_sizes, cover_image_path, created_at, updated_at FROM products WHERE id = ?",
    )
    .bind(id)
    .fetch_one(pool)
    .await
    .map_err(Into::into)
}

pub async fn update_product(
    pool: &SqlitePool,
    id: i64,
    input: CreateProductInput,
) -> Result<Product, AppError> {
    let name = input.name.trim();
    if name.is_empty() {
        return Err(AppError::Validation("Tên sản phẩm không được để trống".into()));
    }

    let res = sqlx::query(
        r#"
        UPDATE products
        SET name = ?,
            category = ?,
            description = ?,
            available_colors = ?,
            available_sizes = ?,
            updated_at = datetime('now')
        WHERE id = ?
        "#,
    )
    .bind(name)
    .bind(input.category.as_deref().map(str::trim).filter(|s| !s.is_empty()))
    .bind(input.description.as_deref().map(str::trim).filter(|s| !s.is_empty()))
    .bind(normalize_option_list(input.available_colors.as_deref()))
    .bind(normalize_option_list(input.available_sizes.as_deref()))
    .bind(id)
    .execute(pool)
    .await?;

    if res.rows_affected() == 0 {
        return Err(AppError::NotFound(format!("Không tìm thấy sản phẩm #{id}")));
    }

    sqlx::query_as::<_, Product>(
        "SELECT id, name, category, description, available_colors, available_sizes, cover_image_path, created_at, updated_at FROM products WHERE id = ?",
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
    .bind(&color)
    .bind(&size)
    .bind(input.default_sale_price_vnd)
    .bind(input.note)
    .fetch_one(pool)
    .await?;

    let mut conn = pool.acquire().await?;
    merge_product_catalog_options_conn(&mut *conn, input.product_id, &color, &size).await?;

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

    let next_sku = match input.sku_code {
        Some(s) => {
            let trimmed = s.trim();
            if trimmed.is_empty() { None } else { Some(trimmed.to_string()) }
        }
        None => current.sku_code,
    };
    let next_color = match input.color {
        Some(c) => c.trim().to_string(),
        None => current.color,
    };
    let next_size = match input.size {
        Some(s) => {
            let trimmed = s.trim();
            if trimmed.is_empty() { "Freesize".to_string() } else { trimmed.to_string() }
        }
        None => current.size,
    };
    let next_note = match input.note {
        Some(n) => {
            let trimmed = n.trim();
            if trimmed.is_empty() { None } else { Some(trimmed.to_string()) }
        }
        None => current.note,
    };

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
    .bind(next_sku)
    .bind(&next_color)
    .bind(&next_size)
    .bind(input.default_sale_price_vnd.or(current.default_sale_price_vnd))
    .bind(next_note)
    .bind(id)
    .execute(pool)
    .await?;

    let mut conn = pool.acquire().await?;
    merge_product_catalog_options_conn(&mut *conn, current.product_id, &next_color, &next_size).await?;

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
        let mut conn = pool.acquire().await?;
        merge_product_catalog_options_conn(&mut *conn, product_id, norm_color, norm_size).await?;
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

#[derive(Debug, Clone, Serialize)]
pub struct MergeProductsResult {
    pub target_product_id: i64,
    pub variants_moved: usize,
    pub variants_merged: usize,
    pub attachments_moved: usize,
    pub stock_transferred: i64,
}

/// Atomically merges a duplicate `source_product_id` into `target_product_id`:
/// - Variants whose (color, size) do not exist on target are re-parented directly.
/// - Variants matching an existing (color, size) on target consolidate all purchase order items,
///   sales order items, stock movements, and `stock_qty` onto the target variant before deleting the source variant.
/// - Product attachments (preserving `variant_color`) and catalog color/size lists are merged onto target.
/// - Finally deletes the duplicate source product.
pub async fn merge_products(
    pool: &SqlitePool,
    source_product_id: i64,
    target_product_id: i64,
) -> Result<MergeProductsResult, AppError> {
    if source_product_id == target_product_id {
        return Err(AppError::Validation(
            "Không thể gộp một sản phẩm vào chính nó".into(),
        ));
    }

    let mut tx = pool.begin().await?;

    let source = sqlx::query_as::<_, Product>(
        "SELECT id, name, category, description, available_colors, available_sizes, cover_image_path, created_at, updated_at FROM products WHERE id = ?",
    )
    .bind(source_product_id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(|| AppError::NotFound(format!("Không tìm thấy sản phẩm nguồn #{source_product_id}")))?;

    let target = sqlx::query_as::<_, Product>(
        "SELECT id, name, category, description, available_colors, available_sizes, cover_image_path, created_at, updated_at FROM products WHERE id = ?",
    )
    .bind(target_product_id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or_else(|| AppError::NotFound(format!("Không tìm thấy sản phẩm đích #{target_product_id}")))?;

    let source_variants = sqlx::query_as::<_, ProductVariant>(
        r#"
        SELECT
            id, product_id, sku_code, color, size, stock_qty,
            default_sale_price_vnd, last_unit_cost_vnd, image_path,
            note, created_at, updated_at
        FROM product_variants
        WHERE product_id = ?
        ORDER BY id ASC
        "#,
    )
    .bind(source_product_id)
    .fetch_all(&mut *tx)
    .await?;

    let mut target_variants = sqlx::query_as::<_, ProductVariant>(
        r#"
        SELECT
            id, product_id, sku_code, color, size, stock_qty,
            default_sale_price_vnd, last_unit_cost_vnd, image_path,
            note, created_at, updated_at
        FROM product_variants
        WHERE product_id = ?
        ORDER BY id ASC
        "#,
    )
    .bind(target_product_id)
    .fetch_all(&mut *tx)
    .await?;

    let mut variants_moved: usize = 0;
    let mut variants_merged: usize = 0;
    let mut stock_transferred: i64 = 0;

    for src in source_variants {
        let src_c = src.color.trim().to_lowercase();
        let src_s = src.size.trim().to_lowercase();
        stock_transferred += src.stock_qty;

        if let Some(dst) = target_variants.iter_mut().find(|v| {
            v.color.trim().to_lowercase() == src_c && v.size.trim().to_lowercase() == src_s
        }) {
            // Re-point all foreign-key references from source variant -> target variant
            sqlx::query("UPDATE purchase_order_items SET variant_id = ? WHERE variant_id = ?")
                .bind(dst.id)
                .bind(src.id)
                .execute(&mut *tx)
                .await?;

            sqlx::query("UPDATE sales_order_items SET variant_id = ? WHERE variant_id = ?")
                .bind(dst.id)
                .bind(src.id)
                .execute(&mut *tx)
                .await?;

            sqlx::query("UPDATE stock_movements SET variant_id = ? WHERE variant_id = ?")
                .bind(dst.id)
                .bind(src.id)
                .execute(&mut *tx)
                .await?;

            let next_stock = dst.stock_qty + src.stock_qty;
            let next_price = dst.default_sale_price_vnd.or(src.default_sale_price_vnd);
            let next_cost = match (dst.last_unit_cost_vnd, src.last_unit_cost_vnd) {
                (Some(dc), Some(sc)) => {
                    if src.updated_at > dst.updated_at {
                        Some(sc)
                    } else {
                        Some(dc)
                    }
                }
                (Some(dc), None) => Some(dc),
                (None, Some(sc)) => Some(sc),
                (None, None) => None,
            };
            let next_sku = dst.sku_code.clone().or(src.sku_code.clone());
            let next_image = dst.image_path.clone().or(src.image_path.clone());
            let next_note = dst
                .note
                .as_deref()
                .filter(|s| !s.trim().is_empty())
                .map(String::from)
                .or_else(|| src.note.clone());

            // Delete source variant first so inherited UNIQUE sku_code does not collide
            sqlx::query("DELETE FROM product_variants WHERE id = ?")
                .bind(src.id)
                .execute(&mut *tx)
                .await?;

            sqlx::query(
                r#"
                UPDATE product_variants
                SET stock_qty = ?,
                    default_sale_price_vnd = ?,
                    last_unit_cost_vnd = ?,
                    sku_code = ?,
                    image_path = ?,
                    note = ?,
                    updated_at = datetime('now')
                WHERE id = ?
                "#,
            )
            .bind(next_stock)
            .bind(next_price)
            .bind(next_cost)
            .bind(&next_sku)
            .bind(&next_image)
            .bind(&next_note)
            .bind(dst.id)
            .execute(&mut *tx)
            .await?;

            dst.stock_qty = next_stock;
            dst.default_sale_price_vnd = next_price;
            dst.last_unit_cost_vnd = next_cost;
            dst.sku_code = next_sku;
            dst.image_path = next_image;
            dst.note = next_note;

            variants_merged += 1;
        } else {
            sqlx::query(
                "UPDATE product_variants SET product_id = ?, updated_at = datetime('now') WHERE id = ?",
            )
            .bind(target_product_id)
            .bind(src.id)
            .execute(&mut *tx)
            .await?;

            let mut moved = src;
            moved.product_id = target_product_id;
            target_variants.push(moved);
            variants_moved += 1;
        }
    }

    // Transfer product photos (preserving variant_color tags)
    let att_res = sqlx::query(
        "UPDATE attachments SET entity_id = ? WHERE entity_type = 'product' AND entity_id = ?",
    )
    .bind(target_product_id)
    .bind(source_product_id)
    .execute(&mut *tx)
    .await?;
    let attachments_moved = att_res.rows_affected() as usize;

    // Merge catalog metadata & available color/size lists onto target product
    let mut merged_colors = target.available_colors.clone();
    if let Some(ref sc) = source.available_colors {
        merged_colors = merge_option_list(merged_colors.as_deref(), sc);
    }
    let mut merged_sizes = target.available_sizes.clone();
    if let Some(ref ss) = source.available_sizes {
        merged_sizes = merge_option_list(merged_sizes.as_deref(), ss);
    }
    for v in &target_variants {
        merged_colors = merge_option_list(merged_colors.as_deref(), &v.color);
        merged_sizes = merge_option_list(merged_sizes.as_deref(), &v.size);
    }

    let next_category = target.category.or(source.category);
    let next_description = target.description.or(source.description);
    let next_cover = target.cover_image_path.or(source.cover_image_path);

    sqlx::query(
        r#"
        UPDATE products
        SET category = ?,
            description = ?,
            available_colors = ?,
            available_sizes = ?,
            cover_image_path = ?,
            updated_at = datetime('now')
        WHERE id = ?
        "#,
    )
    .bind(next_category)
    .bind(next_description)
    .bind(merged_colors)
    .bind(merged_sizes)
    .bind(next_cover)
    .bind(target_product_id)
    .execute(&mut *tx)
    .await?;

    // Delete duplicate source product
    sqlx::query("DELETE FROM products WHERE id = ?")
        .bind(source_product_id)
        .execute(&mut *tx)
        .await?;

    tx.commit().await?;

    Ok(MergeProductsResult {
        target_product_id,
        variants_moved,
        variants_merged,
        attachments_moved,
        stock_transferred,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db;

    #[tokio::test]
    async fn merge_products_consolidates_overlapping_and_unique_variants() {
        let dir = std::env::temp_dir().join(format!(
            "emxinhhouse-merge-test-{}",
            std::process::id()
        ));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let db_path = dir.join("test.sqlite");
        let pool = db::init_pool(&db_path).await.unwrap();

        let target = create_product(
            &pool,
            CreateProductInput {
                name: "Áo Muse Tee".into(),
                category: Some("Áo".into()),
                description: None,
                available_colors: Some("Đen".into()),
                available_sizes: Some("M".into()),
            },
        )
        .await
        .unwrap();

        let source = create_product(
            &pool,
            CreateProductInput {
                name: "Ao Muse Tee".into(),
                category: None,
                description: Some("Mô tả từ bản trùng".into()),
                available_colors: Some("Đen, Trắng".into()),
                available_sizes: Some("M, L".into()),
            },
        )
        .await
        .unwrap();

        let tv_black_m = create_variant(
            &pool,
            CreateVariantInput {
                product_id: target.id,
                sku_code: None,
                color: Some("Đen".into()),
                size: Some("M".into()),
                default_sale_price_vnd: Some(250_000),
                note: None,
            },
        )
        .await
        .unwrap();
        sqlx::query("UPDATE product_variants SET stock_qty = 4, last_unit_cost_vnd = 100000 WHERE id = ?")
            .bind(tv_black_m.id)
            .execute(&pool)
            .await
            .unwrap();

        let sv_black_m = create_variant(
            &pool,
            CreateVariantInput {
                product_id: source.id,
                sku_code: Some("MUSE-BLK-M".into()),
                color: Some("đen".into()),
                size: Some("m".into()),
                default_sale_price_vnd: Some(220_000),
                note: None,
            },
        )
        .await
        .unwrap();
        sqlx::query("UPDATE product_variants SET stock_qty = 3, last_unit_cost_vnd = 110000 WHERE id = ?")
            .bind(sv_black_m.id)
            .execute(&pool)
            .await
            .unwrap();

        let sv_white_l = create_variant(
            &pool,
            CreateVariantInput {
                product_id: source.id,
                sku_code: Some("MUSE-WHT-L".into()),
                color: Some("Trắng".into()),
                size: Some("L".into()),
                default_sale_price_vnd: Some(260_000),
                note: None,
            },
        )
        .await
        .unwrap();
        sqlx::query("UPDATE product_variants SET stock_qty = 2 WHERE id = ?")
            .bind(sv_white_l.id)
            .execute(&pool)
            .await
            .unwrap();

        // Add a stock movement & an attachment on source
        sqlx::query(
            "INSERT INTO stock_movements (variant_id, movement_type, reason, qty_delta, note) VALUES (?, 'in', 'IMPORT', 3, 'test')",
        )
        .bind(sv_black_m.id)
        .execute(&pool)
        .await
        .unwrap();
        sqlx::query(
            "INSERT INTO attachments (entity_type, entity_id, relative_path, original_name, mime_type, variant_color) VALUES ('product', ?, 'a.jpg', 'a.jpg', 'image/jpeg', 'Trắng')",
        )
        .bind(source.id)
        .execute(&pool)
        .await
        .unwrap();

        let res = merge_products(&pool, source.id, target.id).await.unwrap();
        assert_eq!(res.target_product_id, target.id);
        assert_eq!(res.variants_merged, 1);
        assert_eq!(res.variants_moved, 1);
        assert_eq!(res.attachments_moved, 1);
        assert_eq!(res.stock_transferred, 5);

        // Source product is gone
        let src_count: i64 = sqlx::query_scalar("SELECT COUNT(*) FROM products WHERE id = ?")
            .bind(source.id)
            .fetch_one(&pool)
            .await
            .unwrap();
        assert_eq!(src_count, 0);

        // Target has both variants with consolidated stock and inherited sku_code
        let list = list_products(&pool, None).await.unwrap();
        assert_eq!(list.len(), 1);
        let merged = &list[0];
        assert_eq!(merged.product.description.as_deref(), Some("Mô tả từ bản trùng"));
        assert_eq!(merged.variants.len(), 2);

        let black_m = merged.variants.iter().find(|v| v.id == tv_black_m.id).unwrap();
        assert_eq!(black_m.stock_qty, 7);
        assert_eq!(black_m.default_sale_price_vnd, Some(250_000));
        assert_eq!(black_m.sku_code.as_deref(), Some("MUSE-BLK-M"));

        // Movement was re-pointed to tv_black_m
        let mov_variant: i64 = sqlx::query_scalar("SELECT variant_id FROM stock_movements LIMIT 1")
            .fetch_one(&pool)
            .await
            .unwrap();
        assert_eq!(mov_variant, tv_black_m.id);

        // Attachment moved to target with variant_color preserved
        let att_row: (i64, Option<String>) = sqlx::query_as(
            "SELECT entity_id, variant_color FROM attachments WHERE original_name = 'a.jpg'",
        )
        .fetch_one(&pool)
        .await
        .unwrap();
        assert_eq!(att_row.0, target.id);
        assert_eq!(att_row.1.as_deref(), Some("Trắng"));
    }
}
