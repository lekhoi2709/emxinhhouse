//! Shared domain types (money, quantities, errors).
//! Money must never use floating-point types.

use serde::{Deserialize, Serialize};
use thiserror::Error;

/// Vietnamese Dong amount stored as whole integer đồng.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
pub struct Vnd(pub i64);

/// Chinese Yuan amount stored as integer fen (1 CNY = 100 fen).
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
pub struct CnyFen(pub i64);

#[derive(Debug, Error)]
pub enum AppError {
    #[error("Storage error: {0}")]
    Storage(String),
    #[error("Database error: {0}")]
    Database(String),
    #[error("Validation error: {0}")]
    Validation(String),
    #[error("Not found: {0}")]
    NotFound(String),
}
