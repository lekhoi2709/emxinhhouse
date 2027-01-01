//! Local file & image attachments (product photos, receipts, bank transfer bills)
//! stored safely inside `<data_root>/attachments/<entity_type>/<entity_id>/`.

use std::fs;
use std::path::{Component, Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use sqlx::{FromRow, SqlitePool};

use crate::domain::AppError;
use crate::modules::storage::DataLayout;

const VALID_ENTITY_TYPES: [&str; 4] = ["batch", "purchase_order", "product", "sales_order"];
const MAX_UPLOAD_BYTES: usize = 15 * 1024 * 1024; // 15 MB

#[derive(Debug, Clone, Serialize, FromRow)]
pub struct AttachmentRecord {
    pub id: i64,
    pub entity_type: String,
    pub entity_id: i64,
    pub relative_path: String,
    pub original_name: String,
    pub mime_type: Option<String>,
    pub size_bytes: Option<i64>,
    pub variant_color: Option<String>,
    pub created_at: String,
}

#[derive(Debug, Clone, Deserialize)]
pub struct UploadAttachmentInput {
    pub entity_type: String,
    pub entity_id: i64,
    pub original_name: String,
    pub mime_type: Option<String>,
    pub base64_data: String,
    pub variant_color: Option<String>,
}

fn validate_entity_type(entity_type: &str) -> Result<String, AppError> {
    let norm = entity_type.trim().to_lowercase();
    if VALID_ENTITY_TYPES.contains(&norm.as_str()) {
        Ok(norm)
    } else {
        Err(AppError::Validation(format!(
            "Loại đối tượng đính kèm không hợp lệ: {entity_type}"
        )))
    }
}

fn sanitize_filename(raw: &str) -> String {
    let base = Path::new(raw)
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("file");
    let cleaned: String = base
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '.' || c == '-' || c == '_' {
                c
            } else {
                '_'
            }
        })
        .collect();
    if cleaned.is_empty() || cleaned.starts_with('.') {
        format!("attachment_{cleaned}")
    } else {
        cleaned
    }
}

fn resolve_safe_attachment_path(
    layout: &DataLayout,
    relative_path: &str,
) -> Result<PathBuf, AppError> {
    let rel = Path::new(relative_path);
    if rel.is_absolute() {
        return Err(AppError::Validation("Đường dẫn tệp không hợp lệ".into()));
    }
    for comp in rel.components() {
        match comp {
            Component::ParentDir | Component::RootDir | Component::Prefix(_) => {
                return Err(AppError::Validation("Đường dẫn tệp không hợp lệ".into()));
            }
            _ => {}
        }
    }
    Ok(layout.attachments_dir.join(rel))
}

fn decode_base64(input: &str) -> Result<Vec<u8>, AppError> {
    // Allow optional data URL prefix like "data:image/png;base64,..."
    let clean = input
        .split_once(",")
        .map(|(_, rhs)| rhs)
        .unwrap_or(input);

    let mut out = Vec::with_capacity(clean.len() * 3 / 4);
    let mut buf: u32 = 0;
    let mut bits: u8 = 0;

    for b in clean.bytes() {
        if b.is_ascii_whitespace() {
            continue;
        }
        if b == b'=' {
            break;
        }
        let val: u32 = match b {
            b'A'..=b'Z' => (b - b'A') as u32,
            b'a'..=b'z' => (b - b'a' + 26) as u32,
            b'0'..=b'9' => (b - b'0' + 52) as u32,
            b'+' => 62,
            b'/' => 63,
            _ => {
                return Err(AppError::Validation(
                    "Dữ liệu tệp mã hoá base64 không hợp lệ".into(),
                ));
            }
        };
        buf = (buf << 6) | val;
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            out.push(((buf >> bits) & 0xFF) as u8);
        }
    }
    Ok(out)
}

fn encode_base64(bytes: &[u8]) -> String {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(bytes.len().div_ceil(3) * 4);
    let mut i = 0;
    while i < bytes.len() {
        let b0 = bytes[i] as u32;
        let b1 = if i + 1 < bytes.len() {
            bytes[i + 1] as u32
        } else {
            0
        };
        let b2 = if i + 2 < bytes.len() {
            bytes[i + 2] as u32
        } else {
            0
        };
        let triple = (b0 << 16) | (b1 << 8) | b2;
        out.push(TABLE[((triple >> 18) & 0x3F) as usize] as char);
        out.push(TABLE[((triple >> 12) & 0x3F) as usize] as char);
        if i + 1 < bytes.len() {
            out.push(TABLE[((triple >> 6) & 0x3F) as usize] as char);
        } else {
            out.push('=');
        }
        if i + 2 < bytes.len() {
            out.push(TABLE[(triple & 0x3F) as usize] as char);
        } else {
            out.push('=');
        }
        i += 3;
    }
    out
}

pub async fn list_attachments(
    pool: &SqlitePool,
    entity_type: &str,
    entity_id: i64,
) -> Result<Vec<AttachmentRecord>, AppError> {
    let etype = validate_entity_type(entity_type)?;
    let rows = sqlx::query_as::<_, AttachmentRecord>(
        r#"
        SELECT id, entity_type, entity_id, relative_path, original_name, mime_type, size_bytes, variant_color, created_at
        FROM attachments
        WHERE entity_type = ? AND entity_id = ?
        ORDER BY id DESC
        "#,
    )
    .bind(etype)
    .bind(entity_id)
    .fetch_all(pool)
    .await?;
    Ok(rows)
}

pub async fn upload_attachment(
    pool: &SqlitePool,
    layout: &DataLayout,
    input: UploadAttachmentInput,
) -> Result<AttachmentRecord, AppError> {
    let etype = validate_entity_type(&input.entity_type)?;
    let bytes = decode_base64(&input.base64_data)?;
    if bytes.is_empty() {
        return Err(AppError::Validation("Tệp đính kèm rỗng".into()));
    }
    if bytes.len() > MAX_UPLOAD_BYTES {
        return Err(AppError::Validation(
            "Tệp quá lớn (tối đa 15 MB mỗi tệp)".into(),
        ));
    }

    let safe_name = sanitize_filename(&input.original_name);
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0);
    let stored_name = format!("{stamp}_{safe_name}");
    let rel_path = format!("{etype}/{}/{stored_name}", input.entity_id);
    let full_path = resolve_safe_attachment_path(layout, &rel_path)?;

    if let Some(parent) = full_path.parent() {
        fs::create_dir_all(parent)?;
    }
    fs::write(&full_path, &bytes)?;

    let mime = input
        .mime_type
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or("application/octet-stream");

    let variant_color = input
        .variant_color
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty());

    let id = sqlx::query_scalar::<_, i64>(
        r#"
        INSERT INTO attachments (entity_type, entity_id, relative_path, original_name, mime_type, size_bytes, variant_color)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        RETURNING id
        "#,
    )
    .bind(&etype)
    .bind(input.entity_id)
    .bind(&rel_path)
    .bind(input.original_name.trim())
    .bind(mime)
    .bind(bytes.len() as i64)
    .bind(variant_color)
    .fetch_one(pool)
    .await?;

    // If uploading an image for a product without a cover yet, set it automatically.
    if etype == "product" && mime.starts_with("image/") {
        sqlx::query(
            "UPDATE products SET cover_image_path = COALESCE(cover_image_path, ?), updated_at = datetime('now') WHERE id = ?",
        )
        .bind(&rel_path)
        .bind(input.entity_id)
        .execute(pool)
        .await?;
    }

    sqlx::query_as::<_, AttachmentRecord>(
        "SELECT id, entity_type, entity_id, relative_path, original_name, mime_type, size_bytes, variant_color, created_at FROM attachments WHERE id = ?",
    )
    .bind(id)
    .fetch_one(pool)
    .await
    .map_err(Into::into)
}

pub async fn update_attachment_color(
    pool: &SqlitePool,
    attachment_id: i64,
    variant_color: Option<String>,
) -> Result<AttachmentRecord, AppError> {
    let norm = variant_color
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string);

    let res = sqlx::query("UPDATE attachments SET variant_color = ? WHERE id = ?")
        .bind(norm)
        .bind(attachment_id)
        .execute(pool)
        .await?;

    if res.rows_affected() == 0 {
        return Err(AppError::NotFound(format!(
            "Không tìm thấy tệp đính kèm #{attachment_id}"
        )));
    }

    sqlx::query_as::<_, AttachmentRecord>(
        "SELECT id, entity_type, entity_id, relative_path, original_name, mime_type, size_bytes, variant_color, created_at FROM attachments WHERE id = ?",
    )
    .bind(attachment_id)
    .fetch_one(pool)
    .await
    .map_err(Into::into)
}

pub async fn read_attachment_data_url(
    pool: &SqlitePool,
    layout: &DataLayout,
    attachment_id: i64,
) -> Result<String, AppError> {
    let rec = sqlx::query_as::<_, AttachmentRecord>(
        "SELECT id, entity_type, entity_id, relative_path, original_name, mime_type, size_bytes, variant_color, created_at FROM attachments WHERE id = ?",
    )
    .bind(attachment_id)
    .fetch_optional(pool)
    .await?
    .ok_or_else(|| AppError::NotFound(format!("Không tìm thấy tệp đính kèm #{attachment_id}")))?;

    let path = resolve_safe_attachment_path(layout, &rec.relative_path)?;
    let bytes = fs::read(&path)?;
    let mime = rec.mime_type.as_deref().unwrap_or("application/octet-stream");
    Ok(format!("data:{mime};base64,{}", encode_base64(&bytes)))
}

pub fn read_relative_image_data_url(
    layout: &DataLayout,
    relative_path: &str,
) -> Result<String, AppError> {
    let path = resolve_safe_attachment_path(layout, relative_path)?;
    let bytes = fs::read(&path)?;
    let ext = path
        .extension()
        .and_then(|s| s.to_str())
        .unwrap_or("")
        .to_lowercase();
    let mime = match ext.as_str() {
        "png" => "image/png",
        "webp" => "image/webp",
        "gif" => "image/gif",
        "svg" => "image/svg+xml",
        _ => "image/jpeg",
    };
    Ok(format!("data:{mime};base64,{}", encode_base64(&bytes)))
}

pub async fn delete_attachment(
    pool: &SqlitePool,
    layout: &DataLayout,
    attachment_id: i64,
) -> Result<(), AppError> {
    let rec = sqlx::query_as::<_, AttachmentRecord>(
        "SELECT id, entity_type, entity_id, relative_path, original_name, mime_type, size_bytes, variant_color, created_at FROM attachments WHERE id = ?",
    )
    .bind(attachment_id)
    .fetch_optional(pool)
    .await?
    .ok_or_else(|| AppError::NotFound(format!("Không tìm thấy tệp đính kèm #{attachment_id}")))?;

    sqlx::query("DELETE FROM attachments WHERE id = ?")
        .bind(attachment_id)
        .execute(pool)
        .await?;

    if let Ok(path) = resolve_safe_attachment_path(layout, &rec.relative_path) {
        let _ = fs::remove_file(path);
    }

    if rec.entity_type == "product" {
        let next_cover: Option<String> = sqlx::query_scalar(
            "SELECT relative_path FROM attachments WHERE entity_type = 'product' AND entity_id = ? AND mime_type LIKE 'image/%' ORDER BY id DESC LIMIT 1",
        )
        .bind(rec.entity_id)
        .fetch_optional(pool)
        .await?;

        sqlx::query(
            "UPDATE products SET cover_image_path = ?, updated_at = datetime('now') WHERE id = ? AND cover_image_path = ?",
        )
        .bind(next_cover)
        .bind(rec.entity_id)
        .bind(&rec.relative_path)
        .execute(pool)
        .await?;
    }

    Ok(())
}
