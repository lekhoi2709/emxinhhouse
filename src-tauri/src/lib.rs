pub mod db;
pub mod domain;
pub mod modules;

use std::path::PathBuf;

use serde::Serialize;
use sqlx::SqlitePool;
use tauri::{Manager, State};
use tokio::sync::RwLock;

use crate::domain::AppError;
use crate::modules::storage::{self, AppConfig, BackupInfo, DataLayout};

struct ActiveWorkspace {
    layout: DataLayout,
    pool: SqlitePool,
}

pub struct AppState {
    config_dir: PathBuf,
    suggested_data_root: PathBuf,
    workspace: RwLock<Option<ActiveWorkspace>>,
}

#[derive(Debug, Serialize)]
pub struct WorkspaceStatus {
    pub configured: bool,
    pub suggested_data_root: PathBuf,
    pub layout: Option<DataLayout>,
    pub db_size_bytes: u64,
    pub table_count: i64,
    pub backup_count: usize,
    pub init_error: Option<String>,
}

async fn open_workspace(data_root: PathBuf) -> Result<ActiveWorkspace, AppError> {
    let layout = storage::ensure_layout(&data_root)?;
    let pool = db::init_pool(&layout.db_path).await?;
    Ok(ActiveWorkspace { layout, pool })
}

async fn build_status(
    state: &AppState,
    init_error: Option<String>,
) -> Result<WorkspaceStatus, AppError> {
    let guard = state.workspace.read().await;
    match guard.as_ref() {
        Some(ws) => {
            let table_count = db::count_user_tables(&ws.pool).await?;
            let backup_count = storage::list_backups(&ws.layout)?.len();
            let db_size_bytes = storage::db_file_size(&ws.layout);

            Ok(WorkspaceStatus {
                configured: true,
                suggested_data_root: state.suggested_data_root.clone(),
                layout: Some(ws.layout.clone()),
                db_size_bytes,
                table_count,
                backup_count,
                init_error,
            })
        }
        None => Ok(WorkspaceStatus {
            configured: false,
            suggested_data_root: state.suggested_data_root.clone(),
            layout: None,
            db_size_bytes: 0,
            table_count: 0,
            backup_count: 0,
            init_error,
        }),
    }
}

#[tauri::command]
fn ping() -> &'static str {
    "pong"
}

#[tauri::command]
async fn get_workspace_status(state: State<'_, AppState>) -> Result<WorkspaceStatus, AppError> {
    build_status(&state, None).await
}

#[tauri::command]
async fn set_data_root(
    path: String,
    state: State<'_, AppState>,
) -> Result<WorkspaceStatus, AppError> {
    let trimmed = path.trim();
    if trimmed.is_empty() {
        return Err(AppError::Validation(
            "Vui lòng nhập đường dẫn thư mục dữ liệu".into(),
        ));
    }

    let root = PathBuf::from(trimmed);
    let new_ws = open_workspace(root.clone()).await?;

    // Save config only after the layout and SQLite database succeed.
    storage::save_config(
        &state.config_dir,
        &AppConfig {
            data_root: Some(root),
        },
    )?;

    let mut guard = state.workspace.write().await;
    if let Some(old_ws) = guard.take() {
        old_ws.pool.close().await;
    }
    *guard = Some(new_ws);
    drop(guard);

    build_status(&state, None).await
}

#[tauri::command]
async fn create_backup(
    label: Option<String>,
    state: State<'_, AppState>,
) -> Result<BackupInfo, AppError> {
    let guard = state.workspace.read().await;
    let ws = guard.as_ref().ok_or_else(|| {
        AppError::Validation("Chưa cấu hình thư mục dữ liệu local".into())
    })?;

    storage::create_backup(&ws.pool, &ws.layout, label.as_deref().unwrap_or("manual")).await
}

#[tauri::command]
async fn list_backups(state: State<'_, AppState>) -> Result<Vec<BackupInfo>, AppError> {
    let guard = state.workspace.read().await;
    let ws = guard.as_ref().ok_or_else(|| {
        AppError::Validation("Chưa cấu hình thư mục dữ liệu local".into())
    })?;

    storage::list_backups(&ws.layout)
}

#[tauri::command]
async fn restore_backup(
    filename: String,
    state: State<'_, AppState>,
) -> Result<WorkspaceStatus, AppError> {
    let mut guard = state.workspace.write().await;
    let Some(ws) = guard.as_ref() else {
        return Err(AppError::Validation(
            "Chưa cấu hình thư mục dữ liệu local".into(),
        ));
    };

    let layout = ws.layout.clone();
    let backup_path = storage::resolve_backup_path(&layout, &filename)?;

    // Always capture a safety backup of the current database before replacing it.
    storage::create_backup(&ws.pool, &layout, "pre-restore").await?;

    // Close the existing pool before swapping inventory.db on disk.
    let old_ws = guard.take().expect("workspace checked above");
    old_ws.pool.close().await;

    storage::replace_db_file(&layout, &backup_path)?;

    let reopened = open_workspace(layout.root).await?;
    *guard = Some(reopened);
    drop(guard);

    build_status(&state, None).await
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            let config_dir = app
                .path()
                .app_config_dir()
                .unwrap_or_else(|_| PathBuf::from("."));
            let suggested_data_root = app
                .path()
                .home_dir()
                .unwrap_or_else(|_| PathBuf::from("."))
                .join("EmXinhHouse");

            let initial_workspace: Option<ActiveWorkspace> =
                tauri::async_runtime::block_on(async {
                    let cfg = storage::load_config(&config_dir)?;
                    match cfg.data_root {
                        Some(root) => match open_workspace(root).await {
                            Ok(ws) => Ok::<Option<ActiveWorkspace>, AppError>(Some(ws)),
                            Err(err) => {
                                eprintln!("Failed to open saved workspace: {err}");
                                Ok(None)
                            }
                        },
                        None => Ok(None),
                    }
                })
                .unwrap_or(None);

            app.manage(AppState {
                config_dir,
                suggested_data_root,
                workspace: RwLock::new(initial_workspace),
            });

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            ping,
            get_workspace_status,
            set_data_root,
            create_backup,
            list_backups,
            restore_backup,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
