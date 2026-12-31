//! Local `data_root` directory management, app config persistence, and SQLite backup/restore.

use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use sqlx::SqlitePool;

use crate::db;
use crate::domain::AppError;

const CONFIG_FILE_NAME: &str = "config.json";
const DB_FILE_NAME: &str = "inventory.db";

/// Small configuration persisted in the OS app-config directory.
/// Points to the user-selected `data_root` folder containing all business data.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct AppConfig {
    pub data_root: Option<PathBuf>,
}

/// Resolved directory layout inside `data_root`.
#[derive(Debug, Clone, Serialize)]
pub struct DataLayout {
    pub root: PathBuf,
    pub data_dir: PathBuf,
    pub db_path: PathBuf,
    pub backups_dir: PathBuf,
    pub attachments_dir: PathBuf,
    pub exports_dir: PathBuf,
}

impl DataLayout {
    pub fn from_root(root: impl Into<PathBuf>) -> Self {
        let root = root.into();
        let data_dir = root.join("data");
        let db_path = data_dir.join(DB_FILE_NAME);
        let backups_dir = root.join("backups");
        let attachments_dir = root.join("attachments");
        let exports_dir = root.join("exports");

        Self {
            root,
            data_dir,
            db_path,
            backups_dir,
            attachments_dir,
            exports_dir,
        }
    }
}

#[derive(Debug, Clone, Serialize)]
pub struct BackupInfo {
    pub filename: String,
    pub path: PathBuf,
    pub size_bytes: u64,
    pub created_unix_secs: u64,
}

/// Ensures the standard folder structure exists inside `data_root`.
pub fn ensure_layout(data_root: &Path) -> Result<DataLayout, AppError> {
    if data_root.as_os_str().is_empty() {
        return Err(AppError::Validation(
            "Đường dẫn thư mục dữ liệu không được để trống".into(),
        ));
    }

    let layout = DataLayout::from_root(data_root);
    for dir in [
        &layout.root,
        &layout.data_dir,
        &layout.backups_dir,
        &layout.attachments_dir,
        &layout.attachments_dir.join("batches"),
        &layout.attachments_dir.join("orders"),
        &layout.attachments_dir.join("products"),
        &layout.exports_dir,
    ] {
        std::fs::create_dir_all(dir)?;
    }

    Ok(layout)
}

pub fn load_config(config_dir: &Path) -> Result<AppConfig, AppError> {
    let path = config_dir.join(CONFIG_FILE_NAME);
    if !path.exists() {
        return Ok(AppConfig::default());
    }

    let raw = std::fs::read_to_string(&path)?;
    let cfg: AppConfig = serde_json::from_str(&raw)?;
    Ok(cfg)
}

pub fn save_config(config_dir: &Path, config: &AppConfig) -> Result<(), AppError> {
    std::fs::create_dir_all(config_dir)?;
    let path = config_dir.join(CONFIG_FILE_NAME);
    let tmp_path = config_dir.join(format!("{CONFIG_FILE_NAME}.tmp"));
    let serialized = serde_json::to_string_pretty(config)?;

    std::fs::write(&tmp_path, serialized)?;
    std::fs::rename(&tmp_path, &path)?;
    Ok(())
}

/// Generates a filesystem-safe label for backup filenames.
fn sanitize_label(label: &str) -> String {
    let cleaned: String = label
        .trim()
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '-' || c == '_' {
                c
            } else {
                '-'
            }
        })
        .collect();
    let trimmed = cleaned.trim_matches('-');
    if trimmed.is_empty() {
        "manual".to_string()
    } else {
        trimmed.chars().take(32).collect()
    }
}

/// Creates a consistent SQLite backup in `<data_root>/backups/`.
pub async fn create_backup(
    pool: &SqlitePool,
    layout: &DataLayout,
    label: &str,
) -> Result<BackupInfo, AppError> {
    std::fs::create_dir_all(&layout.backups_dir)?;

    let ts = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let safe_label = sanitize_label(label);
    let filename = format!("inventory-{ts}-{safe_label}.db");
    let target_path = layout.backups_dir.join(&filename);

    db::vacuum_into(pool, &target_path).await?;
    let meta = std::fs::metadata(&target_path)?;

    Ok(BackupInfo {
        filename,
        path: target_path,
        size_bytes: meta.len(),
        created_unix_secs: ts,
    })
}

/// Ensures at least one automatic daily backup exists for the current UTC day (86400s bucket).
/// Keeps up to 14 most recent automatic daily backups to bound disk usage.
pub async fn ensure_daily_backup(
    pool: &SqlitePool,
    layout: &DataLayout,
) -> Result<Option<BackupInfo>, AppError> {
    let now_secs = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let day_bucket = now_secs / 86_400;
    let day_tag = format!("daily-{day_bucket}");

    let existing = list_backups(layout)?;
    if existing.iter().any(|b| b.filename.contains(&day_tag)) {
        return Ok(None);
    }

    let created = create_backup(pool, layout, &day_tag).await?;

    // Prune older automatic daily backups beyond 14 files (never touch manual/pre-import/pre-restore).
    let mut daily_files: Vec<BackupInfo> = list_backups(layout)?
        .into_iter()
        .filter(|b| b.filename.contains("-daily-"))
        .collect();
    if daily_files.len() > 14 {
        for stale in daily_files.drain(14..) {
            let _ = std::fs::remove_file(&stale.path);
        }
    }

    Ok(Some(created))
}

/// Lists all `.db` backups inside `<data_root>/backups/`, newest first.
pub fn list_backups(layout: &DataLayout) -> Result<Vec<BackupInfo>, AppError> {
    if !layout.backups_dir.exists() {
        return Ok(Vec::new());
    }

    let mut backups = Vec::new();
    for entry in std::fs::read_dir(&layout.backups_dir)? {
        let entry = entry?;
        let path = entry.path();
        if path.extension().and_then(|e| e.to_str()) != Some("db") {
            continue;
        }
        let Some(filename) = path.file_name().and_then(|n| n.to_str()) else {
            continue;
        };
        let meta = entry.metadata()?;
        let created_unix_secs = meta
            .modified()
            .ok()
            .and_then(|m| m.duration_since(UNIX_EPOCH).ok())
            .map(|d| d.as_secs())
            .unwrap_or(0);

        backups.push(BackupInfo {
            filename: filename.to_string(),
            path,
            size_bytes: meta.len(),
            created_unix_secs,
        });
    }

    backups.sort_by_key(|a| std::cmp::Reverse(a.created_unix_secs));
    Ok(backups)
}

/// Validates a backup filename to prevent directory traversal.
pub fn resolve_backup_path(layout: &DataLayout, filename: &str) -> Result<PathBuf, AppError> {
    if filename.is_empty()
        || filename.contains('/')
        || filename.contains('\\')
        || filename.contains("..")
        || !filename.ends_with(".db")
    {
        return Err(AppError::Validation("Tên file backup không hợp lệ".into()));
    }

    let path = layout.backups_dir.join(filename);
    if !path.exists() {
        return Err(AppError::NotFound(format!(
            "Không tìm thấy file backup: {filename}"
        )));
    }

    Ok(path)
}

/// Replaces `inventory.db` with the given backup file after the caller has closed active connections.
pub fn replace_db_file(layout: &DataLayout, backup_path: &Path) -> Result<(), AppError> {
    // Remove stale WAL/SHM sidecar files before swapping the database file.
    for suffix in ["-wal", "-shm"] {
        let sidecar = layout.data_dir.join(format!("{DB_FILE_NAME}{suffix}"));
        if sidecar.exists() {
            std::fs::remove_file(sidecar)?;
        }
    }

    let tmp_path = layout.data_dir.join(format!("{DB_FILE_NAME}.restore_tmp"));
    std::fs::copy(backup_path, &tmp_path)?;
    std::fs::rename(&tmp_path, &layout.db_path)?;
    Ok(())
}

pub fn db_file_size(layout: &DataLayout) -> u64 {
    std::fs::metadata(&layout.db_path)
        .map(|m| m.len())
        .unwrap_or(0)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn unique_temp_dir(label: &str) -> PathBuf {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("emxinhhouse-storage-test-{label}-{nanos}"));
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn ensure_layout_creates_all_expected_folders() {
        let dir = unique_temp_dir("layout");
        let layout = ensure_layout(&dir).unwrap();

        assert!(layout.data_dir.is_dir());
        assert!(layout.backups_dir.is_dir());
        assert!(layout.attachments_dir.join("batches").is_dir());
        assert!(layout.attachments_dir.join("orders").is_dir());
        assert!(layout.attachments_dir.join("products").is_dir());
        assert!(layout.exports_dir.is_dir());

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn config_round_trip() {
        let dir = unique_temp_dir("config");
        assert!(load_config(&dir).unwrap().data_root.is_none());

        let target = dir.join("EmXinhHouse");
        save_config(
            &dir,
            &AppConfig {
                data_root: Some(target.clone()),
            },
        )
        .unwrap();

        let loaded = load_config(&dir).unwrap();
        assert_eq!(loaded.data_root, Some(target));

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn resolve_backup_path_rejects_traversal() {
        let dir = unique_temp_dir("traversal");
        let layout = ensure_layout(&dir).unwrap();

        assert!(resolve_backup_path(&layout, "../evil.db").is_err());
        assert!(resolve_backup_path(&layout, "sub/file.db").is_err());
        assert!(resolve_backup_path(&layout, "notes.txt").is_err());

        let _ = std::fs::remove_dir_all(&dir);
    }
}
