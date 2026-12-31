use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Arc;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter};
use tauri_plugin_updater::{Update, UpdaterExt};
use tokio::sync::Mutex;
use url::Url;

use crate::domain::AppError;

const GITHUB_RELEASES_API: &str =
    "https://api.github.com/repos/lekhoi2709/emxinhhouse/releases?per_page=15";

#[derive(Default)]
pub struct PendingUpdate(pub Mutex<Option<Update>>);

#[derive(Debug, Clone, Serialize)]
pub struct UpdateCheckResult {
    pub current_version: String,
    pub available: bool,
    pub latest_version: Option<String>,
    pub notes: Option<String>,
    pub pub_date: Option<String>,
    pub is_prerelease: bool,
    pub release_url: Option<String>,
    pub has_updater_manifest: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct UpdateProgressEvent {
    pub stage: String,
    pub downloaded: u64,
    pub total: Option<u64>,
}

#[derive(Debug, Deserialize)]
struct GithubRelease {
    tag_name: String,
    draft: bool,
    prerelease: bool,
    html_url: String,
    body: Option<String>,
    published_at: Option<String>,
    assets: Vec<GithubAsset>,
}

#[derive(Debug, Deserialize)]
struct GithubAsset {
    name: String,
    browser_download_url: String,
}

async fn fetch_releases() -> Result<Vec<GithubRelease>, AppError> {
    let client = reqwest::Client::builder()
        .user_agent("emxinh.house-updater")
        .build()
        .map_err(|e| AppError::Internal(format!("HTTP client error: {e}")))?;

    let resp = client
        .get(GITHUB_RELEASES_API)
        .header("Accept", "application/vnd.github+json")
        .send()
        .await
        .map_err(|e| AppError::Internal(format!("Không kết nối được tới GitHub: {e}")))?;

    if !resp.status().is_success() {
        return Err(AppError::Internal(format!(
            "GitHub API trả về lỗi HTTP {}",
            resp.status().as_u16()
        )));
    }

    resp.json::<Vec<GithubRelease>>()
        .await
        .map_err(|e| AppError::Internal(format!("Không đọc được danh sách release: {e}")))
}

pub async fn check_for_update(
    app: &AppHandle,
    pending: &PendingUpdate,
    include_prerelease: bool,
) -> Result<UpdateCheckResult, AppError> {
    let current_version = app.package_info().version.to_string();
    let releases = fetch_releases().await?;

    let eligible: Vec<&GithubRelease> = releases
        .iter()
        .filter(|r| !r.draft && (include_prerelease || !r.prerelease))
        .collect();

    // Find the newest eligible release that carries a signed Tauri `latest.json` manifest.
    let target = eligible.iter().find_map(|r| {
        r.assets
            .iter()
            .find(|a| a.name == "latest.json")
            .map(|a| (*r, a.browser_download_url.clone()))
    });

    let Some((release, manifest_url_str)) = target else {
        *pending.0.lock().await = None;
        let newest = eligible.first().copied();
        return Ok(UpdateCheckResult {
            current_version,
            available: false,
            latest_version: newest.map(|r| r.tag_name.trim_start_matches('v').to_string()),
            notes: None,
            pub_date: newest.and_then(|r| r.published_at.clone()),
            is_prerelease: newest.is_some_and(|r| r.prerelease),
            release_url: newest.map(|r| r.html_url.clone()),
            has_updater_manifest: false,
        });
    };

    let endpoint = Url::parse(&manifest_url_str)
        .map_err(|e| AppError::Internal(format!("URL manifest không hợp lệ: {e}")))?;

    let updater = app
        .updater_builder()
        .endpoints(vec![endpoint])
        .map_err(|e| AppError::Internal(format!("Lỗi cấu hình updater: {e}")))?
        .build()
        .map_err(|e| AppError::Internal(format!("Không khởi tạo được updater: {e}")))?;

    let found = updater
        .check()
        .await
        .map_err(|e| AppError::Internal(format!("Không kiểm tra được bản cập nhật: {e}")))?;

    match found {
        Some(update) => {
            let latest_version = update.version.clone();
            let notes = update
                .body
                .clone()
                .filter(|b| !b.trim().is_empty())
                .or_else(|| release.body.clone());
            let pub_date = release.published_at.clone();

            *pending.0.lock().await = Some(update);

            Ok(UpdateCheckResult {
                current_version,
                available: true,
                latest_version: Some(latest_version),
                notes,
                pub_date,
                is_prerelease: release.prerelease,
                release_url: Some(release.html_url.clone()),
                has_updater_manifest: true,
            })
        }
        None => {
            *pending.0.lock().await = None;
            Ok(UpdateCheckResult {
                current_version,
                available: false,
                latest_version: Some(release.tag_name.trim_start_matches('v').to_string()),
                notes: None,
                pub_date: release.published_at.clone(),
                is_prerelease: release.prerelease,
                release_url: Some(release.html_url.clone()),
                has_updater_manifest: true,
            })
        }
    }
}

pub async fn install_pending_update(
    app: &AppHandle,
    pending: &PendingUpdate,
) -> Result<(), AppError> {
    let update = pending.0.lock().await.take().ok_or_else(|| {
        AppError::Validation("Chưa có bản cập nhật nào sẵn sàng. Hãy kiểm tra cập nhật trước.".into())
    })?;

    let downloaded_acc = Arc::new(AtomicU64::new(0));
    let app_for_chunk = app.clone();
    let app_for_finish = app.clone();
    let acc_for_chunk = Arc::clone(&downloaded_acc);

    let _ = app.emit(
        "updater://progress",
        UpdateProgressEvent {
            stage: "downloading".into(),
            downloaded: 0,
            total: None,
        },
    );

    update
        .download_and_install(
            move |chunk_length, content_length| {
                let total_so_far =
                    acc_for_chunk.fetch_add(chunk_length as u64, Ordering::Relaxed)
                        + chunk_length as u64;
                let _ = app_for_chunk.emit(
                    "updater://progress",
                    UpdateProgressEvent {
                        stage: "downloading".into(),
                        downloaded: total_so_far,
                        total: content_length,
                    },
                );
            },
            move || {
                let _ = app_for_finish.emit(
                    "updater://progress",
                    UpdateProgressEvent {
                        stage: "installing".into(),
                        downloaded: 0,
                        total: None,
                    },
                );
            },
        )
        .await
        .map_err(|e| AppError::Internal(format!("Cài đặt cập nhật thất bại: {e}")))?;

    let _ = app.emit(
        "updater://progress",
        UpdateProgressEvent {
            stage: "restarting".into(),
            downloaded: 0,
            total: None,
        },
    );

    app.restart();
}
