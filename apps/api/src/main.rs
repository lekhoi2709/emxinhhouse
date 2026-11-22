use axum::{Router, routing::get};
use sqlx::postgres::PgPoolOptions;
use std::{env, error::Error};

#[tokio::main]
async fn main() -> Result<(), Box<dyn Error>> {
    let database_url = env::var("DATABASE_URL")?;

    let pool = PgPoolOptions::new()
        .max_connections(5)
        .connect(&database_url)
        .await?;

    sqlx::query("SELECT 1").execute(&pool).await?;

    let app = Router::new().route("/api/health", get(|| async { "ok" }));

    let listener = tokio::net::TcpListener::bind("127.0.0.1:3000").await?;

    println!("API is listening on http://127.0.0.1:3000");

    axum::serve(listener, app).await?;

    Ok(())
}
