//! Excel / Google Sheet (.xlsx) import (3-step preview -> edit/map -> commit with auto-backup)
//! and .xlsx export into `<data_root>/exports/`.

use std::collections::HashSet;
use std::io::Cursor;
use std::path::PathBuf;
use std::time::{SystemTime, UNIX_EPOCH};

use calamine::{Data, Range, Reader, Xlsx};
use rust_xlsxwriter::{Format, Workbook};
use serde::{Deserialize, Serialize};
use sqlx::{FromRow, SqlitePool};

use crate::domain::AppError;
use crate::modules::purchase_orders;
use crate::modules::storage::{self, DataLayout};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PreviewOrderItem {
    pub product_name: String,
    pub color: String,
    pub size: String,
    pub qty: i64,
    pub unit_price_cny_fen: i64,
    pub unit_discounted_cny_fen: i64,
    pub quality_note: Option<String>,
    pub warnings: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PreviewOrder {
    pub include: bool,
    pub row_number: usize,
    pub shop_order_code: Option<String>,
    pub shop_name: Option<String>,
    pub status: String,
    pub paid_vnd: i64,
    pub payment_fee_vnd: i64,
    pub discount_ship_cny_fen: i64,
    pub discount_voucher_cny_fen: i64,
    pub domestic_shipping_cny_fen: i64,
    pub transit_shipping_cny_fen: i64,
    pub transit_shipping_vnd: i64,
    pub seller_note: Option<String>,
    pub items: Vec<PreviewOrderItem>,
    pub warnings: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PreviewTrackingMeta {
    pub tracking_code: String,
    pub sub_batch: Option<String>,
    pub ordered_at: Option<String>,
    pub received_at: Option<String>,
    pub description: Option<String>,
    pub total_weight_g: Option<i64>,
    pub total_shipping_cny_fen: Option<i64>,
    pub total_shipping_vnd: Option<i64>,
    pub first_kg_fee_cny_fen: Option<i64>,
    pub extra_kg_fee_cny_fen: Option<i64>,
    pub other_tax_cny_fen: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PreviewBatch {
    pub include: bool,
    pub sheet_name: String,
    pub batch_code: String,
    pub platform: String,
    pub ordered_at: Option<String>,
    pub received_at: Option<String>,
    pub description: Option<String>,
    pub tracking_codes: Vec<String>,
    #[serde(default)]
    pub tracking_meta: Vec<PreviewTrackingMeta>,
    pub already_exists: bool,
    pub orders: Vec<PreviewOrder>,
    pub warnings: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct ImportPreview {
    pub file_name: String,
    pub file_hash: String,
    pub template_type: String,
    pub already_imported: bool,
    pub batches: Vec<PreviewBatch>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct CommitImportInput {
    pub file_name: String,
    pub file_hash: String,
    pub template_type: String,
    pub batches: Vec<PreviewBatch>,
}

#[derive(Debug, Clone, Serialize)]
pub struct ImportCommitResult {
    pub batches_imported: i64,
    pub orders_imported: i64,
    pub items_imported: i64,
    pub backup_filename: String,
}

#[derive(Debug, Clone, Serialize, FromRow)]
pub struct ImportLog {
    pub id: i64,
    pub file_name: String,
    pub file_hash: String,
    pub template_type: String,
    pub batches_imported: i64,
    pub orders_imported: i64,
    pub items_imported: i64,
    pub backup_file: Option<String>,
    pub imported_at: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct ExportResult {
    pub kind: String,
    pub filename: String,
    pub path: PathBuf,
    pub row_count: usize,
}

/// Deterministic 128-bit FNV-1a hex hash (zero extra crate dependencies).
fn hash_bytes_hex(bytes: &[u8]) -> String {
    let mut h1: u64 = 0xcbf29ce484222325;
    let mut h2: u64 = 0x84222325cbf29ce4;
    for &b in bytes {
        h1 ^= b as u64;
        h1 = h1.wrapping_mul(0x100000001b3);
        h2 ^= (b as u64).wrapping_add(17);
        h2 = h2.wrapping_mul(0x100000001b3);
    }
    format!("{h1:016x}{h2:016x}")
}

fn cell_str(range: &Range<Data>, r: usize, c: usize) -> String {
    match range.get((r, c)) {
        Some(Data::String(s)) => s.trim().to_string(),
        Some(Data::Int(i)) => i.to_string(),
        Some(Data::Float(f)) => {
            if f.fract().abs() < 1e-9 {
                format!("{:.0}", f)
            } else {
                format!("{f}")
            }
        }
        Some(Data::Bool(b)) => b.to_string(),
        Some(Data::DateTime(dt)) => format!("{}", dt.as_f64()),
        Some(Data::DateTimeIso(s)) => s.trim().to_string(),
        Some(Data::DurationIso(s)) => s.trim().to_string(),
        _ => String::new(),
    }
}

fn cell_f64(range: &Range<Data>, r: usize, c: usize) -> Option<f64> {
    match range.get((r, c)) {
        Some(Data::Float(f)) => Some(*f),
        Some(Data::Int(i)) => Some(*i as f64),
        Some(Data::String(s)) => {
            let cleaned: String = s
                .chars()
                .filter(|ch| ch.is_ascii_digit() || *ch == '.' || *ch == '-' || *ch == ',')
                .collect();
            let normalized = if cleaned.contains(',') && cleaned.contains('.') {
                cleaned.replace(',', "")
            } else if cleaned.contains(',') {
                cleaned.replace(',', ".")
            } else {
                cleaned
            };
            normalized.parse::<f64>().ok()
        }
        _ => None,
    }
}

fn cell_vnd(range: &Range<Data>, r: usize, c: usize) -> i64 {
    cell_f64(range, r, c)
        .map(|v| v.round() as i64)
        .unwrap_or(0)
}

fn cell_cny_fen(range: &Range<Data>, r: usize, c: usize) -> i64 {
    cell_f64(range, r, c)
        .map(|v| (v * 100.0).round() as i64)
        .unwrap_or(0)
}

/// Converts Excel serial date (days since 1899-12-30) + optional time fraction to ISO date string.
fn parse_excel_datetime(range: &Range<Data>, r: usize, date_col: usize, time_col: usize) -> Option<String> {
    let raw_date = match range.get((r, date_col)) {
        Some(Data::DateTime(dt)) => Some(dt.as_f64()),
        Some(Data::Float(f)) => Some(*f),
        Some(Data::Int(i)) => Some(*i as f64),
        Some(Data::DateTimeIso(s)) if !s.trim().is_empty() => return Some(s.trim().to_string()),
        Some(Data::String(s)) if !s.trim().is_empty() => return Some(s.trim().to_string()),
        _ => None,
    }?;

    if raw_date < 1.0 {
        return None;
    }

    let time_frac = match range.get((r, time_col)) {
        Some(Data::DateTime(dt)) => dt.as_f64().fract(),
        Some(Data::Float(f)) => f.fract(),
        _ => 0.0,
    };

    // Civil date from days since 1899-12-30 (Howard Hinnant's algorithm, pure integer)
    let days_since_1899_12_30 = raw_date.floor() as i64;
    let z = days_since_1899_12_30 - 25569 + 719468; // shift to 0000-03-01 epoch
    let era = if z >= 0 { z } else { z - 146096 } / 146097;
    let doe = (z - era * 146097) as u64;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365;
    let y = (yoe as i64) + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = if m <= 2 { y + 1 } else { y };

    let total_secs = (time_frac.clamp(0.0, 0.99999) * 86400.0).round() as u32;
    let hh = (total_secs / 3600) % 24;
    let mm = (total_secs % 3600) / 60;

    Some(format!("{year:04}-{m:02}-{d:02}T{hh:02}:{mm:02}"))
}

fn normalize_platform(raw: &str) -> String {
    let lower = raw.trim().to_lowercase();
    if lower.contains("1688") {
        "1688".to_string()
    } else if lower.contains("taobao") || lower.contains("tmall") || lower.is_empty() {
        "taobao".to_string()
    } else {
        "other".to_string()
    }
}

/// Parses an `.xlsx` workbook from raw bytes and returns an editable preview.
pub async fn preview_xlsx_bytes(
    pool: &SqlitePool,
    file_name: String,
    bytes: Vec<u8>,
) -> Result<ImportPreview, AppError> {
    if bytes.is_empty() {
        return Err(AppError::Validation("File Excel rỗng".into()));
    }

    let file_hash = hash_bytes_hex(&bytes);
    let already_imported: bool = sqlx::query_scalar::<_, i64>(
        "SELECT COUNT(*) FROM import_logs WHERE file_hash = ?",
    )
    .bind(&file_hash)
    .fetch_one(pool)
    .await?
        > 0;

    let existing_codes: HashSet<String> = sqlx::query_scalar::<_, String>(
        "SELECT LOWER(batch_code) FROM import_batches",
    )
    .fetch_all(pool)
    .await?
    .into_iter()
    .collect();

    let cursor = Cursor::new(bytes);
    let mut workbook: Xlsx<_> = Xlsx::new(cursor)
        .map_err(|e| AppError::Validation(format!("Không thể đọc file Excel (.xlsx): {e}")))?;

    let sheet_names: Vec<String> = workbook.sheet_names().to_vec();
    let mut batches = Vec::new();

    for sheet_name in sheet_names {
        let Ok(range) = workbook.worksheet_range(&sheet_name) else {
            continue;
        };
        if range.height() < 6 || range.width() < 5 {
            continue;
        }

        // Detect Overview sheet (Google Sheet File 2: col 0 = ĐỢT, col 1 = MÃ TRUNG CHUYỂN, col 9 = TỔNG SHOP)
        let overview_hdr = (0..range.height().min(6)).find(|&r| {
            let c0 = cell_str(&range, r, 0).to_uppercase();
            let c1 = cell_str(&range, r, 1).to_uppercase();
            let c9 = cell_str(&range, r, 9).to_uppercase();
            c0.contains("ĐỢT") && c1.contains("TRUNG CHUY") && c9.contains("SHOP")
        });

        if let Some(ov_r) = overview_hdr {
            // Group rows by main batch number (e.g. "1", "1-1", "1-2" -> batch "ĐỢT 1")
            let mut by_batch: std::collections::BTreeMap<String, PreviewBatch> =
                std::collections::BTreeMap::new();
            for r in (ov_r + 2)..range.height() {
                let raw_dot = cell_str(&range, r, 0);
                let tc = cell_str(&range, r, 1);
                if raw_dot.is_empty() && tc.is_empty() {
                    continue;
                }
                if raw_dot.is_empty() {
                    continue;
                }
                let main_num = raw_dot.split('-').next().unwrap_or(&raw_dot).trim();
                let batch_code = format!("ĐỢT {main_num}");
                let sub_batch = if raw_dot.contains('-') {
                    Some(raw_dot.clone())
                } else {
                    None
                };
                let desc = cell_str(&range, r, 2);
                let ordered_at = parse_excel_datetime(&range, r, 3, 4);
                let received_at = parse_excel_datetime(&range, r, 5, 6);
                let platform = normalize_platform(&cell_str(&range, r, 8));

                let already_exists = existing_codes.contains(&batch_code.to_lowercase());
                let entry = by_batch.entry(batch_code.clone()).or_insert_with(|| PreviewBatch {
                    include: true,
                    sheet_name: sheet_name.clone(),
                    batch_code: batch_code.clone(),
                    platform: platform.clone(),
                    ordered_at: ordered_at.clone(),
                    received_at: received_at.clone(),
                    description: if desc.is_empty() { None } else { Some(desc.clone()) },
                    tracking_codes: Vec::new(),
                    tracking_meta: Vec::new(),
                    already_exists,
                    orders: Vec::new(),
                    warnings: if already_exists {
                        vec!["Đợt đã có — sẽ cập nhật thời gian & mô tả từng kiện trung chuyển.".into()]
                    } else {
                        vec!["Từ Bảng tổng hợp (Sheet 2) — sẽ tạo đợt & kiện trung chuyển.".into()]
                    },
                });

                if !tc.is_empty() {
                    if !entry.tracking_codes.contains(&tc) {
                        entry.tracking_codes.push(tc.clone());
                    }
                    entry.tracking_meta.push(PreviewTrackingMeta {
                        tracking_code: tc,
                        sub_batch,
                        ordered_at,
                        received_at,
                        description: if desc.is_empty() { None } else { Some(desc) },
                        total_weight_g: None,
                        total_shipping_cny_fen: None,
                        total_shipping_vnd: None,
                        first_kg_fee_cny_fen: None,
                        extra_kg_fee_cny_fen: None,
                        other_tax_cny_fen: None,
                    });
                }
            }

            for (_, b) in by_batch {
                batches.push(b);
            }
            continue;
        }

        // Detect header row (typically row index 4 = Excel row 5)
        let header_row = (0..range.height().min(10)).find(|&r| {
            let c1 = cell_str(&range, r, 1).to_uppercase();
            let c2 = cell_str(&range, r, 2).to_uppercase();
            c1.contains("MÃ ĐƠN") || c2.contains("TÊN SP")
        });

        let Some(hdr_r) = header_row else {
            continue;
        };

        // Detect Layout B (1688 shift +1 column when sub-header col 4 contains "TRUNG CHUYỂN")
        let sub_hdr_col4 = cell_str(&range, hdr_r + 1, 4).to_uppercase();
        let shift: usize = if sub_hdr_col4.contains("TRUNG CHUYỂN") {
            1
        } else {
            0
        };

        let raw_tracking = cell_str(&range, 1, 1);
        let tracking_codes: Vec<String> = raw_tracking
            .lines()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(String::from)
            .collect();

        let batch_num = cell_str(&range, 1, 2);
        let batch_code = if !batch_num.is_empty() {
            format!("ĐỢT {batch_num}")
        } else {
            sheet_name.trim().to_string()
        };

        let ordered_at = parse_excel_datetime(&range, 1, 3, 4);
        let received_at = parse_excel_datetime(&range, 1, 5, 6);
        let platform = normalize_platform(&cell_str(&range, 1, 8));
        let desc = cell_str(&range, 1, 9);
        let description = if desc.is_empty() { None } else { Some(desc) };

        let mut batch_warnings = Vec::new();
        let already_exists = existing_codes.contains(&batch_code.to_lowercase());
        if already_exists {
            batch_warnings.push(format!(
                "Mã đợt '{batch_code}' đã tồn tại trong DB — bỏ chọn hoặc đổi mã đợt trước khi lưu."
            ));
        }

        let mut orders: Vec<PreviewOrder> = Vec::new();
        let data_start = hdr_r + 2;

        for r in data_start..range.height() {
            let stt = cell_str(&range, r, 0);
            let shop_order_code = cell_str(&range, r, 1);
            let prod_name = cell_str(&range, r, 2);
            let paid_vnd = cell_vnd(&range, r, 3);

            let col_color = 17 + shift;
            let col_size = 18 + shift;
            let col_qty = 19 + shift;
            let col_shop = 20 + shift;
            let col_note = 21 + shift;

            let color = cell_str(&range, r, col_color);
            let size = cell_str(&range, r, col_size);
            let qty = cell_f64(&range, r, col_qty)
                .map(|v| v.round() as i64)
                .unwrap_or(0);

            // Stop when hitting bottom summary/shipping table (no STT, no order code, no product, no color)
            if stt.is_empty() && shop_order_code.is_empty() && prod_name.is_empty() {
                // Check if this is a merged continuation row (same order, extra color/size variant like ĐỢT 1 row 13)
                if (!color.is_empty() || !size.is_empty()) && qty > 0 {
                    if let Some(prev_order) = orders.last_mut() {
                        let base_name = prev_order
                            .items
                            .first()
                            .map(|i| i.product_name.clone())
                            .unwrap_or_else(|| "Sản phẩm".to_string());
                        let base_price = prev_order
                            .items
                            .first()
                            .map(|i| i.unit_price_cny_fen)
                            .unwrap_or(0);
                        let base_disc = prev_order
                            .items
                            .first()
                            .map(|i| i.unit_discounted_cny_fen)
                            .unwrap_or(base_price);

                        prev_order.items.push(PreviewOrderItem {
                            product_name: base_name,
                            color,
                            size: if size.is_empty() { "Freesize".into() } else { size },
                            qty,
                            unit_price_cny_fen: base_price,
                            unit_discounted_cny_fen: base_disc,
                            quality_note: None,
                            warnings: vec!["Dòng gộp ô (merged) — đã tách thành biến thể riêng.".into()],
                        });
                    }
                    continue;
                }
                // Otherwise ignore empty / summary rows
                continue;
            }

            // Skip unfilled template rows (paid_vnd == 0 and prod_name empty)
            if paid_vnd == 0 && prod_name.is_empty() {
                continue;
            }

            let paid_with_transit = if shift == 1 {
                cell_vnd(&range, r, 4)
            } else {
                paid_vnd
            };
            let transit_shipping_vnd = if shift == 1 && paid_with_transit > paid_vnd {
                paid_with_transit - paid_vnd
            } else {
                0
            };

            let price_orig_total = cell_cny_fen(&range, r, 8 + shift);
            let price_disc_total = cell_cny_fen(&range, r, 10 + shift);
            let disc_ship = cell_cny_fen(&range, r, 12 + shift);
            let disc_voucher = cell_cny_fen(&range, r, 13 + shift);
            let domestic_ship = cell_cny_fen(&range, r, 14 + shift);
            let transit_ship_cny = cell_cny_fen(&range, r, 15 + shift);
            let payment_fee_vnd = cell_vnd(&range, r, 16 + shift);
            let shop_name = cell_str(&range, r, col_shop);
            let seller_note = cell_str(&range, r, col_note);

            let note_upper = seller_note.to_uppercase();
            let is_cancelled = note_upper.contains("HỦY ĐƠN")
                || note_upper.contains("HUY DON")
                || note_upper.contains("CANCEL");

            let status = if is_cancelled {
                "cancelled".to_string()
            } else if received_at.is_some() {
                "received".to_string()
            } else {
                "ordered".to_string()
            };

            let mut order_warnings = Vec::new();
            let mut item_warnings = Vec::new();

            if prod_name.contains('\n') {
                item_warnings.push("Nhiều mẫu gộp 1 dòng — có thể tách/sửa lại sau khi lưu.".into());
            }
            if size.contains(',') {
                item_warnings.push(format!("Nhiều size ({size}) gộp 1 dòng — kiểm tra số lượng."));
            }
            if color.contains('\n') {
                item_warnings.push("Nhiều màu gộp 1 dòng — kiểm tra lại màu/size.".into());
            }
            if is_cancelled {
                order_warnings.push("Nhận diện đơn HỦY từ ghi chú — sẽ không cộng tồn kho.".into());
            }

            let safe_qty = qty.max(1);
            let unit_orig = if price_orig_total > 0 {
                (price_orig_total + safe_qty / 2) / safe_qty
            } else {
                0
            };
            let unit_disc = if price_disc_total > 0 {
                (price_disc_total + safe_qty / 2) / safe_qty
            } else {
                unit_orig
            };

            let clean_name = prod_name
                .lines()
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .collect::<Vec<_>>()
                .join(" / ");
            let clean_color = color
                .lines()
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .collect::<Vec<_>>()
                .join(", ");

            let item = PreviewOrderItem {
                product_name: if clean_name.is_empty() {
                    shop_order_code.clone()
                } else {
                    clean_name
                },
                color: clean_color,
                size: if size.is_empty() { "Freesize".into() } else { size },
                qty: safe_qty,
                unit_price_cny_fen: unit_orig,
                unit_discounted_cny_fen: unit_disc,
                quality_note: if seller_note.is_empty() {
                    None
                } else {
                    Some(seller_note.clone())
                },
                warnings: item_warnings,
            };

            orders.push(PreviewOrder {
                include: true,
                row_number: r + 1,
                shop_order_code: if shop_order_code.is_empty() {
                    None
                } else {
                    Some(shop_order_code)
                },
                shop_name: if shop_name.is_empty() {
                    None
                } else {
                    Some(shop_name)
                },
                status,
                paid_vnd,
                payment_fee_vnd,
                discount_ship_cny_fen: disc_ship,
                discount_voucher_cny_fen: disc_voucher,
                domestic_shipping_cny_fen: domestic_ship,
                transit_shipping_cny_fen: transit_ship_cny,
                transit_shipping_vnd,
                seller_note: if seller_note.is_empty() {
                    None
                } else {
                    Some(seller_note)
                },
                items: vec![item],
                warnings: order_warnings,
            });
        }

        // Scan bottom rows for 1688 weight shipping summary block (e.g. ĐỢT 2 rows 13-18)
        let mut weight_meta: Option<PreviewTrackingMeta> = None;
        if let Some(first_tc) = tracking_codes.first() {
            let mut total_ship_cny: Option<i64> = None;
            let mut total_ship_vnd: Option<i64> = None;
            let mut other_tax: Option<i64> = None;
            let mut first_kg: Option<i64> = None;
            let mut extra_kg: Option<i64> = None;
            let mut total_weight_g: Option<i64> = None;

            for r in data_start..range.height() {
                for c in 0..range.width().saturating_sub(2) {
                    let lbl = cell_str(&range, r, c).to_uppercase();
                    if lbl.contains("TỔNG SHIP") {
                        let cny = cell_cny_fen(&range, r, c + 1);
                        let vnd = cell_vnd(&range, r, c + 2);
                        if cny > 0 {
                            total_ship_cny = Some(cny);
                        }
                        if vnd > 0 {
                            total_ship_vnd = Some(vnd);
                        }
                    } else if lbl.contains("THUẾ") {
                        let v = cell_cny_fen(&range, r, c + 1);
                        if v > 0 {
                            other_tax = Some(v);
                        }
                    } else if lbl.contains("CÂN ĐẦU") {
                        let v = cell_cny_fen(&range, r, c + 1);
                        if v > 0 {
                            first_kg = Some(v);
                        }
                    } else if lbl.contains("CÂN NẶNG THÊM") {
                        let v = cell_cny_fen(&range, r, c + 1);
                        if v > 0 {
                            extra_kg = Some(v);
                        }
                    } else if lbl.contains("TỔNG CÂN")
                        && let Some(kg) = cell_f64(&range, r, c + 1).filter(|&v| v > 0.0)
                    {
                        total_weight_g = Some((kg * 1000.0).round() as i64);
                    }
                }
            }

            if total_ship_cny.is_some() || total_ship_vnd.is_some() || total_weight_g.is_some() {
                weight_meta = Some(PreviewTrackingMeta {
                    tracking_code: first_tc.clone(),
                    sub_batch: None,
                    ordered_at: ordered_at.clone(),
                    received_at: received_at.clone(),
                    description: description.clone(),
                    total_weight_g,
                    total_shipping_cny_fen: total_ship_cny,
                    total_shipping_vnd: total_ship_vnd,
                    first_kg_fee_cny_fen: first_kg,
                    extra_kg_fee_cny_fen: extra_kg,
                    other_tax_cny_fen: other_tax,
                });
            }
        }

        if orders.is_empty() {
            continue;
        }

        batches.push(PreviewBatch {
            include: !already_exists,
            sheet_name,
            batch_code,
            platform,
            ordered_at,
            received_at,
            description,
            tracking_codes,
            tracking_meta: weight_meta.into_iter().collect(),
            already_exists,
            orders,
            warnings: batch_warnings,
        });
    }

    if batches.is_empty() {
        return Err(AppError::Validation(
            "Không tìm thấy dữ liệu đợt nhập hợp lệ nào trong file Excel.".into(),
        ));
    }

    Ok(ImportPreview {
        file_name,
        file_hash,
        template_type: "legacy_gsheet".to_string(),
        already_imported,
        batches,
    })
}

/// Commits the user-approved import preview inside a transaction after creating a safety DB backup.
pub async fn commit_xlsx_import(
    pool: &SqlitePool,
    layout: &DataLayout,
    input: CommitImportInput,
) -> Result<ImportCommitResult, AppError> {
    let selected_batches: Vec<&PreviewBatch> =
        input.batches.iter().filter(|b| b.include).collect();
    if selected_batches.is_empty() {
        return Err(AppError::Validation(
            "Chưa chọn đợt hàng nào để nhập vào database.".into(),
        ));
    }

    // 1. Always create an automatic safety backup before bulk import.
    let backup = storage::create_backup(pool, layout, "pre-import").await?;

    let mut tx = pool.begin().await?;
    let mut batches_imported: i64 = 0;
    let mut orders_imported: i64 = 0;
    let mut items_imported: i64 = 0;
    let mut created_order_ids: Vec<i64> = Vec::new();

    for b in selected_batches {
        let code = b.batch_code.trim();
        if code.is_empty() {
            return Err(AppError::Validation("Mã đợt hàng không được để trống".into()));
        }

        // Upsert batch (supports syncing Sheet 2 overview metadata into an existing batch!)
        let existing_batch_id: Option<i64> = sqlx::query_scalar(
            "SELECT id FROM import_batches WHERE LOWER(batch_code) = LOWER(?) LIMIT 1",
        )
        .bind(code)
        .fetch_optional(&mut *tx)
        .await?;

        let batch_id = match existing_batch_id {
            Some(id) if b.orders.is_empty() => {
                sqlx::query(
                    r#"
                    UPDATE import_batches
                    SET ordered_at = COALESCE(?, ordered_at),
                        received_at = COALESCE(?, received_at),
                        description = COALESCE(?, description),
                        updated_at = datetime('now')
                    WHERE id = ?
                    "#,
                )
                .bind(b.ordered_at.as_deref())
                .bind(b.received_at.as_deref())
                .bind(b.description.as_deref())
                .bind(id)
                .execute(&mut *tx)
                .await?;
                id
            }
            _ => {
                sqlx::query_scalar::<_, i64>(
                    r#"
                    INSERT INTO import_batches (batch_code, platform, ordered_at, received_at, description)
                    VALUES (?, ?, ?, ?, ?)
                    RETURNING id
                    "#,
                )
                .bind(code)
                .bind(normalize_platform(&b.platform))
                .bind(b.ordered_at.as_deref())
                .bind(b.received_at.as_deref())
                .bind(b.description.as_deref())
                .fetch_one(&mut *tx)
                .await?
            }
        };

        batches_imported += 1;

        let mut first_tracking_id: Option<i64> = None;
        for tc in &b.tracking_codes {
            let trimmed = tc.trim();
            if trimmed.is_empty() {
                continue;
            }
            let meta = b.tracking_meta.iter().find(|m| m.tracking_code.trim() == trimmed);
            let existing_tc: Option<i64> = sqlx::query_scalar(
                "SELECT id FROM batch_tracking_codes WHERE batch_id = ? AND tracking_code = ? LIMIT 1",
            )
            .bind(batch_id)
            .bind(trimmed)
            .fetch_optional(&mut *tx)
            .await?;

            let tc_id = match existing_tc {
                Some(id) => {
                    if let Some(m) = meta {
                        sqlx::query(
                            r#"
                            UPDATE batch_tracking_codes
                            SET sub_batch = COALESCE(?, sub_batch),
                                ordered_at = COALESCE(?, ordered_at),
                                received_at = COALESCE(?, received_at),
                                description = COALESCE(?, description),
                                first_kg_fee_cny_fen = COALESCE(?, first_kg_fee_cny_fen),
                                extra_kg_fee_cny_fen = COALESCE(?, extra_kg_fee_cny_fen),
                                other_tax_cny_fen = COALESCE(?, other_tax_cny_fen),
                                total_weight_g = COALESCE(?, total_weight_g),
                                total_shipping_cny_fen = COALESCE(?, total_shipping_cny_fen),
                                total_shipping_vnd = COALESCE(?, total_shipping_vnd)
                            WHERE id = ?
                            "#,
                        )
                        .bind(m.sub_batch.as_deref())
                        .bind(m.ordered_at.as_deref())
                        .bind(m.received_at.as_deref())
                        .bind(m.description.as_deref())
                        .bind(m.first_kg_fee_cny_fen)
                        .bind(m.extra_kg_fee_cny_fen)
                        .bind(m.other_tax_cny_fen)
                        .bind(m.total_weight_g)
                        .bind(m.total_shipping_cny_fen)
                        .bind(m.total_shipping_vnd)
                        .bind(id)
                        .execute(&mut *tx)
                        .await?;
                    }
                    Some(id)
                }
                None => {
                    sqlx::query_scalar::<_, i64>(
                        r#"
                        INSERT INTO batch_tracking_codes (
                            batch_id, tracking_code, sub_batch, ordered_at, received_at, description,
                            first_kg_fee_cny_fen, extra_kg_fee_cny_fen, other_tax_cny_fen,
                            total_weight_g, total_shipping_cny_fen, total_shipping_vnd
                        )
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                        RETURNING id
                        "#,
                    )
                    .bind(batch_id)
                    .bind(trimmed)
                    .bind(meta.and_then(|m| m.sub_batch.as_deref()))
                    .bind(meta.and_then(|m| m.ordered_at.as_deref()))
                    .bind(meta.and_then(|m| m.received_at.as_deref()))
                    .bind(meta.and_then(|m| m.description.as_deref()))
                    .bind(meta.and_then(|m| m.first_kg_fee_cny_fen))
                    .bind(meta.and_then(|m| m.extra_kg_fee_cny_fen))
                    .bind(meta.and_then(|m| m.other_tax_cny_fen))
                    .bind(meta.and_then(|m| m.total_weight_g))
                    .bind(meta.and_then(|m| m.total_shipping_cny_fen))
                    .bind(meta.and_then(|m| m.total_shipping_vnd))
                    .fetch_optional(&mut *tx)
                    .await?
                }
            };

            if first_tracking_id.is_none() {
                first_tracking_id = tc_id;
            }
        }

        for o in b.orders.iter().filter(|o| o.include) {
            let status = match o.status.as_str() {
                "ordered" | "in_transit" | "received" | "cancelled" => o.status.as_str(),
                _ => "ordered",
            };

            let order_id = sqlx::query_scalar::<_, i64>(
                r#"
                INSERT INTO purchase_orders (
                    batch_id, tracking_code_id, shop_order_code, shop_name, status,
                    paid_vnd, payment_fee_vnd, domestic_shipping_cny_fen,
                    transit_shipping_cny_fen, transit_shipping_vnd, seller_note
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                RETURNING id
                "#,
            )
            .bind(batch_id)
            .bind(first_tracking_id)
            .bind(o.shop_order_code.as_deref())
            .bind(o.shop_name.as_deref())
            .bind(status)
            .bind(o.paid_vnd)
            .bind(o.payment_fee_vnd)
            .bind(o.domestic_shipping_cny_fen)
            .bind(o.transit_shipping_cny_fen)
            .bind(o.transit_shipping_vnd)
            .bind(o.seller_note.as_deref())
            .fetch_one(&mut *tx)
            .await?;

            orders_imported += 1;
            created_order_ids.push(order_id);

            if o.discount_ship_cny_fen > 0 {
                sqlx::query(
                    "INSERT INTO order_discounts (order_id, discount_type, amount_cny_fen, note) VALUES (?, 'shipping', ?, 'Import Excel')",
                )
                .bind(order_id)
                .bind(o.discount_ship_cny_fen)
                .execute(&mut *tx)
                .await?;
            }
            if o.discount_voucher_cny_fen > 0 {
                sqlx::query(
                    "INSERT INTO order_discounts (order_id, discount_type, amount_cny_fen, note) VALUES (?, 'voucher', ?, 'Import Excel')",
                )
                .bind(order_id)
                .bind(o.discount_voucher_cny_fen)
                .execute(&mut *tx)
                .await?;
            }

            for it in &o.items {
                let prod_name = it.product_name.trim();
                if prod_name.is_empty() {
                    continue;
                }
                let color = it.color.trim();
                let size = {
                    let s = it.size.trim();
                    if s.is_empty() { "Freesize" } else { s }
                };

                let product_id = match sqlx::query_scalar::<_, i64>(
                    "SELECT id FROM products WHERE LOWER(name) = LOWER(?) LIMIT 1",
                )
                .bind(prod_name)
                .fetch_optional(&mut *tx)
                .await?
                {
                    Some(id) => id,
                    None => {
                        sqlx::query_scalar::<_, i64>(
                            "INSERT INTO products (name) VALUES (?) RETURNING id",
                        )
                        .bind(prod_name)
                        .fetch_one(&mut *tx)
                        .await?
                    }
                };

                let variant_id = match sqlx::query_scalar::<_, i64>(
                    r#"
                    SELECT id FROM product_variants
                    WHERE product_id = ? AND LOWER(color) = LOWER(?) AND LOWER(size) = LOWER(?)
                    LIMIT 1
                    "#,
                )
                .bind(product_id)
                .bind(color)
                .bind(size)
                .fetch_optional(&mut *tx)
                .await?
                {
                    Some(id) => id,
                    None => {
                        sqlx::query_scalar::<_, i64>(
                            "INSERT INTO product_variants (product_id, color, size) VALUES (?, ?, ?) RETURNING id",
                        )
                        .bind(product_id)
                        .bind(color)
                        .bind(size)
                        .fetch_one(&mut *tx)
                        .await?
                    }
                };

                crate::modules::products::merge_product_catalog_options_conn(
                    &mut *tx,
                    product_id,
                    color,
                    size,
                )
                .await?;

                let item_status = if status == "cancelled" {
                    "cancelled"
                } else {
                    "ok"
                };

                sqlx::query(
                    r#"
                    INSERT INTO purchase_order_items (
                        order_id, variant_id, qty, unit_price_cny_fen, unit_discounted_cny_fen,
                        item_status, quality_note
                    )
                    VALUES (?, ?, ?, ?, ?, ?, ?)
                    "#,
                )
                .bind(order_id)
                .bind(variant_id)
                .bind(it.qty.max(1))
                .bind(it.unit_price_cny_fen)
                .bind(it.unit_discounted_cny_fen)
                .bind(item_status)
                .bind(it.quality_note.as_deref())
                .execute(&mut *tx)
                .await?;

                items_imported += 1;
            }
        }
    }

    sqlx::query(
        r#"
        INSERT INTO import_logs (
            file_name, file_hash, template_type,
            batches_imported, orders_imported, items_imported, backup_file
        )
        VALUES (?, ?, ?, ?, ?, ?, ?)
        "#,
    )
    .bind(&input.file_name)
    .bind(&input.file_hash)
    .bind(&input.template_type)
    .bind(batches_imported)
    .bind(orders_imported)
    .bind(items_imported)
    .bind(&backup.filename)
    .execute(&mut *tx)
    .await?;

    tx.commit().await?;

    // Recalculate allocated costs & synchronize stock for every imported order.
    for order_id in created_order_ids {
        let _ = purchase_orders::recalculate_order_costs(pool, order_id).await?;
    }

    Ok(ImportCommitResult {
        batches_imported,
        orders_imported,
        items_imported,
        backup_filename: backup.filename,
    })
}

pub async fn list_import_logs(pool: &SqlitePool) -> Result<Vec<ImportLog>, AppError> {
    let rows = sqlx::query_as::<_, ImportLog>(
        r#"
        SELECT
            id, file_name, file_hash, template_type,
            batches_imported, orders_imported, items_imported,
            backup_file, imported_at
        FROM import_logs
        ORDER BY id DESC
        LIMIT 50
        "#,
    )
    .fetch_all(pool)
    .await?;

    Ok(rows)
}

/// Exports inventory, sales, or batches to `<data_root>/exports/<kind>-<timestamp>.xlsx`.
pub async fn export_xlsx(
    pool: &SqlitePool,
    layout: &DataLayout,
    kind: &str,
) -> Result<ExportResult, AppError> {
    std::fs::create_dir_all(&layout.exports_dir)?;

    let ts = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);

    let normalized = kind.trim().to_lowercase();
    let filename = format!("emxinhhouse-{normalized}-{ts}.xlsx");
    let path = layout.exports_dir.join(&filename);

    let mut workbook = Workbook::new();
    let header_fmt = Format::new().set_bold();
    let vnd_fmt = Format::new().set_num_format("#,##0\" ₫\"");

    let row_count = match normalized.as_str() {
        "inventory" => {
            let sheet = workbook.add_worksheet();
            let _ = sheet.set_name("TonKho");
            let headers = [
                "Sản phẩm",
                "Phân loại",
                "Màu",
                "Size",
                "Tồn kho",
                "Giá vốn/cái (VND)",
                "Giá bán mặc định (VND)",
                "Giá trị tồn (VND)",
            ];
            for (c, h) in headers.iter().enumerate() {
                let _ = sheet.write_string_with_format(0, c as u16, *h, &header_fmt);
            }

            let inv = crate::modules::inventory::list_inventory(pool, None, Some("all"), None).await?;
            for (idx, it) in inv.items.iter().enumerate() {
                let r = (idx + 1) as u32;
                let _ = sheet.write_string(r, 0, &it.product_name);
                let _ = sheet.write_string(r, 1, it.category.as_deref().unwrap_or(""));
                let _ = sheet.write_string(r, 2, &it.color);
                let _ = sheet.write_string(r, 3, &it.size);
                let _ = sheet.write_number(r, 4, it.stock_qty as f64);
                let _ = sheet.write_number_with_format(
                    r,
                    5,
                    it.last_unit_cost_vnd.unwrap_or(0) as f64,
                    &vnd_fmt,
                );
                let _ = sheet.write_number_with_format(
                    r,
                    6,
                    it.default_sale_price_vnd.unwrap_or(0) as f64,
                    &vnd_fmt,
                );
                let _ = sheet.write_number_with_format(r, 7, it.inventory_value_vnd as f64, &vnd_fmt);
            }
            inv.items.len()
        }
        "sales" => {
            let sheet = workbook.add_worksheet();
            let _ = sheet.set_name("BanLeOffline");
            let headers = [
                "Mã phiếu",
                "Thời gian bán",
                "Trạng thái",
                "Tổng SL",
                "Giảm giá (VND)",
                "Doanh thu (VND)",
                "Giá vốn (VND)",
                "Lợi nhuận (VND)",
                "Ghi chú",
            ];
            for (c, h) in headers.iter().enumerate() {
                let _ = sheet.write_string_with_format(0, c as u16, *h, &header_fmt);
            }

            let sales =
                crate::modules::sales::list_sales(pool, Some("all"), Some(500), None, None).await?;
            for (idx, o) in sales.orders.iter().enumerate() {
                let r = (idx + 1) as u32;
                let _ = sheet.write_number(r, 0, o.id as f64);
                let _ = sheet.write_string(r, 1, &o.sold_at);
                let _ = sheet.write_string(r, 2, &o.status);
                let _ = sheet.write_number(r, 3, o.total_qty as f64);
                let _ = sheet.write_number_with_format(r, 4, o.discount_vnd as f64, &vnd_fmt);
                let _ = sheet.write_number_with_format(r, 5, o.total_vnd as f64, &vnd_fmt);
                let _ = sheet.write_number_with_format(r, 6, o.total_cost_vnd as f64, &vnd_fmt);
                let _ = sheet.write_number_with_format(r, 7, o.profit_vnd as f64, &vnd_fmt);
                let _ = sheet.write_string(r, 8, o.note.as_deref().unwrap_or(""));
            }
            sales.orders.len()
        }
        "batches" => {
            let sheet = workbook.add_worksheet();
            let _ = sheet.set_name("DotNhapHang");
            let headers = [
                "Mã đợt",
                "Nền tảng",
                "Ngày đặt",
                "Ngày nhận",
                "Số đơn shop",
                "Tổng tiền hàng (VND)",
                "Ship trung chuyển (VND)",
                "Mô tả",
            ];
            for (c, h) in headers.iter().enumerate() {
                let _ = sheet.write_string_with_format(0, c as u16, *h, &header_fmt);
            }

            let batches = crate::modules::batches::list_batches(pool).await?;
            for (idx, b) in batches.iter().enumerate() {
                let r = (idx + 1) as u32;
                let _ = sheet.write_string(r, 0, &b.batch_code);
                let _ = sheet.write_string(r, 1, &b.platform);
                let _ = sheet.write_string(r, 2, b.ordered_at.as_deref().unwrap_or(""));
                let _ = sheet.write_string(r, 3, b.received_at.as_deref().unwrap_or(""));
                let _ = sheet.write_number(r, 4, b.order_count as f64);
                let _ = sheet.write_number_with_format(r, 5, b.total_paid_vnd as f64, &vnd_fmt);
                let _ = sheet.write_number_with_format(
                    r,
                    6,
                    b.total_transit_shipping_vnd as f64,
                    &vnd_fmt,
                );
                let _ = sheet.write_string(r, 7, b.description.as_deref().unwrap_or(""));
            }
            batches.len()
        }
        other => {
            return Err(AppError::Validation(format!(
                "Loại export không hỗ trợ: {other}"
            )));
        }
    };

    workbook
        .save(&path)
        .map_err(|e| AppError::Storage(format!("Không thể lưu file Excel: {e}")))?;

    Ok(ExportResult {
        kind: normalized,
        filename,
        path,
        row_count,
    })
}
