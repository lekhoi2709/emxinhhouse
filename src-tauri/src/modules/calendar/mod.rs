//! Shop operational calendar events (events, promotions, holidays, import schedules, reminders).

use serde::{Deserialize, Serialize};
use sqlx::{FromRow, SqlitePool};

use crate::domain::AppError;

const VALID_CATEGORIES: [&str; 6] = [
    "shop_event",
    "promotion",
    "holiday",
    "import_order",
    "restock",
    "reminder",
];

#[derive(Debug, Clone, Serialize, FromRow)]
pub struct CalendarEvent {
    pub id: i64,
    pub title: String,
    pub category: String,
    pub start_date: String,
    pub end_date: Option<String>,
    pub start_time: Option<String>,
    pub end_time: Option<String>,
    pub all_day: bool,
    pub color: Option<String>,
    pub location: Option<String>,
    pub note: Option<String>,
    pub is_done: bool,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Deserialize)]
pub struct SaveCalendarEventInput {
    pub title: String,
    pub category: Option<String>,
    pub start_date: String,
    pub end_date: Option<String>,
    pub start_time: Option<String>,
    pub end_time: Option<String>,
    pub all_day: Option<bool>,
    pub color: Option<String>,
    pub location: Option<String>,
    pub note: Option<String>,
    pub is_done: Option<bool>,
}

fn clean_opt(opt: &Option<String>) -> Option<String> {
    opt.as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(String::from)
}

fn validate_iso_date(raw: &str, field_label: &str) -> Result<String, AppError> {
    let s = raw.trim();
    let bytes = s.as_bytes();
    if bytes.len() != 10
        || bytes[4] != b'-'
        || bytes[7] != b'-'
        || !bytes[0..4].iter().all(u8::is_ascii_digit)
        || !bytes[5..7].iter().all(u8::is_ascii_digit)
        || !bytes[8..10].iter().all(u8::is_ascii_digit)
    {
        return Err(AppError::Validation(format!(
            "{field_label} phải theo định dạng YYYY-MM-DD"
        )));
    }
    Ok(s.to_string())
}

fn validate_category(raw: Option<&str>) -> Result<String, AppError> {
    let cat = raw.unwrap_or("shop_event").trim().to_lowercase();
    if VALID_CATEGORIES.contains(&cat.as_str()) {
        Ok(cat)
    } else {
        Err(AppError::Validation(format!(
            "Loại sự kiện không hợp lệ: {cat}"
        )))
    }
}

pub async fn list_calendar_events(
    pool: &SqlitePool,
    from_date: Option<&str>,
    to_date: Option<&str>,
) -> Result<Vec<CalendarEvent>, AppError> {
    let from = from_date.map(str::trim).filter(|s| !s.is_empty());
    let to = to_date.map(str::trim).filter(|s| !s.is_empty());

    let rows = sqlx::query_as::<_, CalendarEvent>(
        r#"
        SELECT
            id,
            title,
            category,
            start_date,
            end_date,
            start_time,
            end_time,
            (all_day != 0) AS all_day,
            color,
            location,
            note,
            (is_done != 0) AS is_done,
            created_at,
            updated_at
        FROM calendar_events
        WHERE (? IS NULL OR COALESCE(end_date, start_date) >= ?)
          AND (? IS NULL OR start_date <= ?)
        ORDER BY start_date ASC, COALESCE(start_time, '00:00') ASC, id ASC
        "#,
    )
    .bind(from)
    .bind(from)
    .bind(to)
    .bind(to)
    .fetch_all(pool)
    .await?;

    Ok(rows)
}

pub async fn get_calendar_event(pool: &SqlitePool, id: i64) -> Result<CalendarEvent, AppError> {
    sqlx::query_as::<_, CalendarEvent>(
        r#"
        SELECT
            id,
            title,
            category,
            start_date,
            end_date,
            start_time,
            end_time,
            (all_day != 0) AS all_day,
            color,
            location,
            note,
            (is_done != 0) AS is_done,
            created_at,
            updated_at
        FROM calendar_events
        WHERE id = ?
        "#,
    )
    .bind(id)
    .fetch_optional(pool)
    .await?
    .ok_or_else(|| AppError::NotFound(format!("Không tìm thấy sự kiện #{id}")))
}

pub async fn create_calendar_event(
    pool: &SqlitePool,
    input: SaveCalendarEventInput,
) -> Result<CalendarEvent, AppError> {
    let title = input.title.trim();
    if title.is_empty() {
        return Err(AppError::Validation(
            "Tên sự kiện không được để trống".into(),
        ));
    }
    let category = validate_category(input.category.as_deref())?;
    let start_date = validate_iso_date(&input.start_date, "Ngày bắt đầu")?;
    let end_date = match clean_opt(&input.end_date) {
        Some(raw) => {
            let valid = validate_iso_date(&raw, "Ngày kết thúc")?;
            if valid < start_date {
                return Err(AppError::Validation(
                    "Ngày kết thúc không được sớm hơn ngày bắt đầu".into(),
                ));
            }
            if valid == start_date {
                None
            } else {
                Some(valid)
            }
        }
        None => None,
    };

    let all_day = input.all_day.unwrap_or(true);
    let start_time = if all_day { None } else { clean_opt(&input.start_time) };
    let end_time = if all_day { None } else { clean_opt(&input.end_time) };

    let id = sqlx::query_scalar::<_, i64>(
        r#"
        INSERT INTO calendar_events (
            title, category, start_date, end_date, start_time, end_time,
            all_day, color, location, note, is_done
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        RETURNING id
        "#,
    )
    .bind(title)
    .bind(category)
    .bind(start_date)
    .bind(end_date)
    .bind(start_time)
    .bind(end_time)
    .bind(if all_day { 1 } else { 0 })
    .bind(clean_opt(&input.color))
    .bind(clean_opt(&input.location))
    .bind(clean_opt(&input.note))
    .bind(if input.is_done.unwrap_or(false) { 1 } else { 0 })
    .fetch_one(pool)
    .await?;

    get_calendar_event(pool, id).await
}

pub async fn update_calendar_event(
    pool: &SqlitePool,
    id: i64,
    input: SaveCalendarEventInput,
) -> Result<CalendarEvent, AppError> {
    let existing = get_calendar_event(pool, id).await?;
    let title = input.title.trim();
    if title.is_empty() {
        return Err(AppError::Validation(
            "Tên sự kiện không được để trống".into(),
        ));
    }
    let category = validate_category(input.category.as_deref().or(Some(&existing.category)))?;
    let start_date = validate_iso_date(&input.start_date, "Ngày bắt đầu")?;
    let end_date = match clean_opt(&input.end_date) {
        Some(raw) => {
            let valid = validate_iso_date(&raw, "Ngày kết thúc")?;
            if valid < start_date {
                return Err(AppError::Validation(
                    "Ngày kết thúc không được sớm hơn ngày bắt đầu".into(),
                ));
            }
            if valid == start_date {
                None
            } else {
                Some(valid)
            }
        }
        None => None,
    };

    let all_day = input.all_day.unwrap_or(existing.all_day);
    let start_time = if all_day { None } else { clean_opt(&input.start_time) };
    let end_time = if all_day { None } else { clean_opt(&input.end_time) };
    let is_done = input.is_done.unwrap_or(existing.is_done);

    sqlx::query(
        r#"
        UPDATE calendar_events
        SET title = ?,
            category = ?,
            start_date = ?,
            end_date = ?,
            start_time = ?,
            end_time = ?,
            all_day = ?,
            color = ?,
            location = ?,
            note = ?,
            is_done = ?,
            updated_at = datetime('now')
        WHERE id = ?
        "#,
    )
    .bind(title)
    .bind(category)
    .bind(start_date)
    .bind(end_date)
    .bind(start_time)
    .bind(end_time)
    .bind(if all_day { 1 } else { 0 })
    .bind(clean_opt(&input.color))
    .bind(clean_opt(&input.location))
    .bind(clean_opt(&input.note))
    .bind(if is_done { 1 } else { 0 })
    .bind(id)
    .execute(pool)
    .await?;

    get_calendar_event(pool, id).await
}

pub async fn toggle_calendar_event_done(
    pool: &SqlitePool,
    id: i64,
    is_done: bool,
) -> Result<CalendarEvent, AppError> {
    let res = sqlx::query(
        "UPDATE calendar_events SET is_done = ?, updated_at = datetime('now') WHERE id = ?",
    )
    .bind(if is_done { 1 } else { 0 })
    .bind(id)
    .execute(pool)
    .await?;
    if res.rows_affected() == 0 {
        return Err(AppError::NotFound(format!("Không tìm thấy sự kiện #{id}")));
    }
    get_calendar_event(pool, id).await
}

pub async fn delete_calendar_event(pool: &SqlitePool, id: i64) -> Result<(), AppError> {
    let res = sqlx::query("DELETE FROM calendar_events WHERE id = ?")
        .bind(id)
        .execute(pool)
        .await?;
    if res.rows_affected() == 0 {
        return Err(AppError::NotFound(format!("Không tìm thấy sự kiện #{id}")));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db;

    #[tokio::test]
    async fn calendar_events_crud_and_range_overlap() {
        let dir = std::env::temp_dir().join(format!(
            "emxinhhouse-calendar-test-{}",
            std::process::id()
        ));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let pool = db::init_pool(&dir.join("cal.sqlite")).await.unwrap();

        let created = create_calendar_event(
            &pool,
            SaveCalendarEventInput {
                title: "Livestream BST Xuân".into(),
                category: Some("shop_event".into()),
                start_date: "2027-01-10".into(),
                end_date: Some("2027-01-12".into()),
                start_time: Some("20:00".into()),
                end_time: Some("22:00".into()),
                all_day: Some(false),
                color: None,
                location: Some("TikTok Live".into()),
                note: Some("Chuẩn bị 15 mẫu mới".into()),
                is_done: None,
            },
        )
        .await
        .unwrap();
        assert_eq!(created.start_date, "2027-01-10");
        assert_eq!(created.end_date.as_deref(), Some("2027-01-12"));
        assert!(!created.all_day);

        // Multi-day overlap query: querying Jan 11..Jan 15 must return Jan 10..Jan 12 event
        let overlap = list_calendar_events(&pool, Some("2027-01-11"), Some("2027-01-15"))
            .await
            .unwrap();
        assert_eq!(overlap.len(), 1);
        assert_eq!(overlap[0].id, created.id);

        let toggled = toggle_calendar_event_done(&pool, created.id, true)
            .await
            .unwrap();
        assert!(toggled.is_done);

        delete_calendar_event(&pool, created.id).await.unwrap();
        let empty = list_calendar_events(&pool, None, None).await.unwrap();
        assert!(empty.is_empty());
    }
}
