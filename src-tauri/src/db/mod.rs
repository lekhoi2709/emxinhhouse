//! SQLite connection pool, migration runner, and backup helpers.

use std::path::Path;
use std::time::Duration;

use sqlx::sqlite::{SqliteConnectOptions, SqliteJournalMode, SqlitePoolOptions, SqliteSynchronous};
use sqlx::{Row, SqlitePool};

use crate::domain::AppError;

/// Opens (or creates) the SQLite database at `db_path`, enables foreign keys and WAL mode,
/// and applies all pending migrations from `src-tauri/migrations/`.
pub async fn init_pool(db_path: &Path) -> Result<SqlitePool, AppError> {
    if let Some(parent) = db_path.parent() {
        std::fs::create_dir_all(parent)?;
    }

    let options = SqliteConnectOptions::new()
        .filename(db_path)
        .create_if_missing(true)
        .foreign_keys(true)
        .journal_mode(SqliteJournalMode::Wal)
        .synchronous(SqliteSynchronous::Normal)
        .busy_timeout(Duration::from_secs(5));

    let pool = SqlitePoolOptions::new()
        .max_connections(5)
        .connect_with(options)
        .await?;

    sqlx::migrate!("./migrations").run(&pool).await?;

    Ok(pool)
}

/// Writes a consistent, standalone SQLite snapshot to `target_path` using `VACUUM INTO`.
/// Safe to execute while the database is open in WAL mode.
pub async fn vacuum_into(pool: &SqlitePool, target_path: &Path) -> Result<(), AppError> {
    if let Some(parent) = target_path.parent() {
        std::fs::create_dir_all(parent)?;
    }

    if target_path.exists() {
        std::fs::remove_file(target_path)?;
    }

    let target_str = target_path
        .to_str()
        .ok_or_else(|| AppError::Validation("Backup path contains invalid UTF-8".into()))?;
    let escaped = target_str.replace('\'', "''");
    let query = format!("VACUUM INTO '{escaped}'");

    sqlx::query(&query).execute(pool).await?;
    Ok(())
}

/// Returns the number of user tables created by migrations (excluding sqlite internal tables).
pub async fn count_user_tables(pool: &SqlitePool) -> Result<i64, AppError> {
    let row = sqlx::query(
        "SELECT COUNT(*) AS cnt FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_sqlx_%'",
    )
    .fetch_one(pool)
    .await?;

    Ok(row.get::<i64, _>("cnt"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn unique_temp_dir(label: &str) -> std::path::PathBuf {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let dir = std::env::temp_dir().join(format!("emxinhhouse-db-test-{label}-{nanos}"));
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[tokio::test]
    async fn init_pool_runs_migrations_and_creates_backup() {
        let dir = unique_temp_dir("migrate-backup");
        let db_path = dir.join("data").join("inventory.db");
        let backup_path = dir.join("backups").join("snapshot.db");

        let pool = init_pool(&db_path).await.expect("init_pool should succeed");
        let table_count = count_user_tables(&pool).await.unwrap();
        assert!(table_count >= 12, "expected core tables, got {table_count}");

        // Verify foreign_keys pragma is enabled
        let fk: i64 = sqlx::query_scalar("PRAGMA foreign_keys")
            .fetch_one(&pool)
            .await
            .unwrap();
        assert_eq!(fk, 1);

        // Write a row and verify VACUUM INTO produces a valid standalone snapshot
        sqlx::query("INSERT INTO app_meta (key, value) VALUES ('schema_check', 'ok')")
            .execute(&pool)
            .await
            .unwrap();

        vacuum_into(&pool, &backup_path)
            .await
            .expect("vacuum_into should succeed");
        assert!(backup_path.exists());

        pool.close().await;

        let backup_pool = init_pool(&backup_path).await.unwrap();
        let value: String =
            sqlx::query_scalar("SELECT value FROM app_meta WHERE key = 'schema_check'")
                .fetch_one(&backup_pool)
                .await
                .unwrap();
        assert_eq!(value, "ok");
        backup_pool.close().await;

        let _ = std::fs::remove_dir_all(&dir);
    }
}
