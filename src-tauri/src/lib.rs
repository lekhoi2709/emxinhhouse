pub mod db;
pub mod domain;
pub mod modules;

use std::path::PathBuf;

use serde::Serialize;
use sqlx::SqlitePool;
use tauri::{Manager, State};
use tokio::sync::RwLock;

use crate::domain::pricing::WeightAllocation;
use crate::domain::AppError;
use crate::modules::attachments::{self, AttachmentRecord, UploadAttachmentInput};
use crate::modules::batches::{
    self, BatchDetail, BatchOverviewRow, BatchSummary, CreateBatchInput, ImportBatch,
    TrackingCode, TrackingCodeInput, UpdateBatchInput,
};
use crate::modules::calendar::{self, CalendarEvent, SaveCalendarEventInput};
use crate::modules::cashflow::{self, CashflowEntry, CashflowResponse, CreateCashflowInput};
use crate::modules::customers::{self, CustomerSummary, SaveCustomerInput};
use crate::modules::formulas::{self, ApplyFormulaResultInput, CustomFormula, SaveFormulaInput};
use crate::modules::imports::{
    self, CommitImportInput, ExportResult, ImportCommitResult, ImportLog, ImportPreview,
};
use crate::modules::inventory::{self, AdjustStockInput, InventoryResponse, StockMovementView};
use crate::modules::products::{
    self, BulkUpdateSalePriceInput, CreateProductInput, CreateVariantInput, MergeProductsResult,
    Product, ProductVariant, ProductWithVariants, UpdateVariantInput,
};
use crate::modules::promotions::{self, Promotion, SavePromotionInput};
use crate::modules::purchase_orders::{
    self, AddOrderItemInput, BulkOrderItemInput, BulkOrderRowInput, OrderDiscountInput,
    PurchaseOrder, PurchaseOrderDetail, PurchaseOrderInput, UpdateOrderItemInput,
};
use crate::modules::sales::{
    self, CreateSaleInput, ReturnOrExchangeSaleItemInput, SaleOrderDetail, SalesListResponse,
};
use crate::modules::storage::{self, AppConfig, BackupInfo, DataLayout};
use crate::modules::updater::{self, PendingUpdate, UpdateCheckResult};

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
    // Best-effort automatic daily backup on startup without blocking workspace open on failure.
    if let Err(err) = storage::ensure_daily_backup(&pool, &layout).await {
        eprintln!("Daily backup skipped: {err}");
    }
    Ok(ActiveWorkspace { layout, pool })
}

async fn active_pool(state: &State<'_, AppState>) -> Result<SqlitePool, AppError> {
    let guard = state.workspace.read().await;
    let ws = guard
        .as_ref()
        .ok_or_else(|| AppError::Validation("Chưa cấu hình thư mục dữ liệu local".into()))?;
    Ok(ws.pool.clone())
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

// --- Storage & Backup commands ---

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
    let ws = guard
        .as_ref()
        .ok_or_else(|| AppError::Validation("Chưa cấu hình thư mục dữ liệu local".into()))?;

    storage::create_backup(&ws.pool, &ws.layout, label.as_deref().unwrap_or("manual")).await
}

#[tauri::command]
async fn list_backups(state: State<'_, AppState>) -> Result<Vec<BackupInfo>, AppError> {
    let guard = state.workspace.read().await;
    let ws = guard
        .as_ref()
        .ok_or_else(|| AppError::Validation("Chưa cấu hình thư mục dữ liệu local".into()))?;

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

    storage::create_backup(&ws.pool, &layout, "pre-restore").await?;

    let old_ws = guard.take().expect("workspace checked above");
    old_ws.pool.close().await;

    storage::replace_db_file(&layout, &backup_path)?;

    let reopened = open_workspace(layout.root).await?;
    *guard = Some(reopened);
    drop(guard);

    build_status(&state, None).await
}

// --- Import batches & tracking codes ---

#[tauri::command]
async fn list_batches(state: State<'_, AppState>) -> Result<Vec<BatchSummary>, AppError> {
    let pool = active_pool(&state).await?;
    batches::list_batches(&pool).await
}

#[tauri::command]
async fn list_batch_overview(
    state: State<'_, AppState>,
) -> Result<Vec<BatchOverviewRow>, AppError> {
    let pool = active_pool(&state).await?;
    batches::list_batch_overview(&pool).await
}

#[tauri::command]
async fn get_batch_detail(
    batch_id: i64,
    state: State<'_, AppState>,
) -> Result<BatchDetail, AppError> {
    let pool = active_pool(&state).await?;
    batches::get_batch_detail(&pool, batch_id).await
}

#[tauri::command]
async fn create_batch(
    input: CreateBatchInput,
    state: State<'_, AppState>,
) -> Result<ImportBatch, AppError> {
    let pool = active_pool(&state).await?;
    batches::create_batch(&pool, input).await
}

#[tauri::command]
async fn update_batch(
    batch_id: i64,
    input: UpdateBatchInput,
    state: State<'_, AppState>,
) -> Result<ImportBatch, AppError> {
    let pool = active_pool(&state).await?;
    batches::update_batch(&pool, batch_id, input).await
}

#[tauri::command]
async fn delete_batch(batch_id: i64, state: State<'_, AppState>) -> Result<(), AppError> {
    let pool = active_pool(&state).await?;
    batches::delete_batch(&pool, batch_id).await
}

#[tauri::command]
async fn add_tracking_code(
    input: TrackingCodeInput,
    state: State<'_, AppState>,
) -> Result<TrackingCode, AppError> {
    let pool = active_pool(&state).await?;
    batches::add_tracking_code(&pool, input).await
}

#[tauri::command]
async fn update_tracking_code(
    id: i64,
    input: TrackingCodeInput,
    state: State<'_, AppState>,
) -> Result<TrackingCode, AppError> {
    let pool = active_pool(&state).await?;
    batches::update_tracking_code(&pool, id, input).await
}

#[tauri::command]
async fn delete_tracking_code(id: i64, state: State<'_, AppState>) -> Result<(), AppError> {
    let pool = active_pool(&state).await?;
    batches::delete_tracking_code(&pool, id).await
}

// --- Products & SKU variants ---

#[tauri::command]
async fn list_products(
    search: Option<String>,
    state: State<'_, AppState>,
) -> Result<Vec<ProductWithVariants>, AppError> {
    let pool = active_pool(&state).await?;
    products::list_products(&pool, search.as_deref()).await
}

#[tauri::command]
async fn create_product(
    input: CreateProductInput,
    state: State<'_, AppState>,
) -> Result<Product, AppError> {
    let pool = active_pool(&state).await?;
    products::create_product(&pool, input).await
}

#[tauri::command]
async fn update_product(
    id: i64,
    input: CreateProductInput,
    state: State<'_, AppState>,
) -> Result<Product, AppError> {
    let pool = active_pool(&state).await?;
    products::update_product(&pool, id, input).await
}

#[tauri::command]
async fn merge_products(
    source_product_id: i64,
    target_product_id: i64,
    state: State<'_, AppState>,
) -> Result<MergeProductsResult, AppError> {
    let pool = active_pool(&state).await?;
    products::merge_products(&pool, source_product_id, target_product_id).await
}

#[tauri::command]
async fn create_variant(
    input: CreateVariantInput,
    state: State<'_, AppState>,
) -> Result<ProductVariant, AppError> {
    let pool = active_pool(&state).await?;
    products::create_variant(&pool, input).await
}

#[tauri::command]
async fn update_variant(
    id: i64,
    input: UpdateVariantInput,
    state: State<'_, AppState>,
) -> Result<ProductVariant, AppError> {
    let pool = active_pool(&state).await?;
    products::update_variant(&pool, id, input).await
}

#[tauri::command]
async fn bulk_update_variant_prices(
    input: BulkUpdateSalePriceInput,
    state: State<'_, AppState>,
) -> Result<usize, AppError> {
    let pool = active_pool(&state).await?;
    products::bulk_update_variant_prices(&pool, input).await
}

#[tauri::command]
async fn delete_variant(id: i64, state: State<'_, AppState>) -> Result<(), AppError> {
    let pool = active_pool(&state).await?;
    products::delete_variant(&pool, id).await
}

// --- Purchase orders & cost allocation ---

#[tauri::command]
async fn list_orders_by_batch(
    batch_id: i64,
    state: State<'_, AppState>,
) -> Result<Vec<PurchaseOrder>, AppError> {
    let pool = active_pool(&state).await?;
    purchase_orders::list_orders_by_batch(&pool, batch_id).await
}

#[tauri::command]
async fn get_order_detail(
    order_id: i64,
    state: State<'_, AppState>,
) -> Result<PurchaseOrderDetail, AppError> {
    let pool = active_pool(&state).await?;
    purchase_orders::get_order_detail(&pool, order_id).await
}

#[tauri::command]
async fn create_purchase_order(
    input: PurchaseOrderInput,
    state: State<'_, AppState>,
) -> Result<PurchaseOrderDetail, AppError> {
    let pool = active_pool(&state).await?;
    purchase_orders::create_purchase_order(&pool, input).await
}

#[tauri::command]
async fn bulk_create_purchase_orders(
    batch_id: i64,
    rows: Vec<BulkOrderRowInput>,
    state: State<'_, AppState>,
) -> Result<Vec<PurchaseOrder>, AppError> {
    let pool = active_pool(&state).await?;
    purchase_orders::bulk_create_purchase_orders(&pool, batch_id, rows).await
}

#[tauri::command]
async fn duplicate_purchase_order(
    order_id: i64,
    state: State<'_, AppState>,
) -> Result<PurchaseOrderDetail, AppError> {
    let pool = active_pool(&state).await?;
    purchase_orders::duplicate_purchase_order(&pool, order_id).await
}

#[tauri::command]
async fn update_purchase_order(
    order_id: i64,
    input: PurchaseOrderInput,
    state: State<'_, AppState>,
) -> Result<PurchaseOrderDetail, AppError> {
    let pool = active_pool(&state).await?;
    purchase_orders::update_purchase_order(&pool, order_id, input).await
}

#[tauri::command]
async fn delete_purchase_order(order_id: i64, state: State<'_, AppState>) -> Result<(), AppError> {
    let pool = active_pool(&state).await?;
    purchase_orders::delete_purchase_order(&pool, order_id).await
}

#[tauri::command]
async fn replace_order_discounts(
    order_id: i64,
    discounts: Vec<OrderDiscountInput>,
    state: State<'_, AppState>,
) -> Result<PurchaseOrderDetail, AppError> {
    let pool = active_pool(&state).await?;
    purchase_orders::replace_order_discounts(&pool, order_id, discounts).await
}

#[tauri::command]
async fn add_order_item(
    input: AddOrderItemInput,
    state: State<'_, AppState>,
) -> Result<PurchaseOrderDetail, AppError> {
    let pool = active_pool(&state).await?;
    purchase_orders::add_order_item(&pool, input).await
}

#[tauri::command]
async fn bulk_add_order_items(
    order_id: i64,
    items: Vec<BulkOrderItemInput>,
    state: State<'_, AppState>,
) -> Result<PurchaseOrderDetail, AppError> {
    let pool = active_pool(&state).await?;
    purchase_orders::bulk_add_order_items(&pool, order_id, items).await
}

#[tauri::command]
async fn update_order_item(
    item_id: i64,
    input: UpdateOrderItemInput,
    state: State<'_, AppState>,
) -> Result<PurchaseOrderDetail, AppError> {
    let pool = active_pool(&state).await?;
    purchase_orders::update_order_item(&pool, item_id, input).await
}

#[tauri::command]
async fn delete_order_item(
    item_id: i64,
    state: State<'_, AppState>,
) -> Result<PurchaseOrderDetail, AppError> {
    let pool = active_pool(&state).await?;
    purchase_orders::delete_order_item(&pool, item_id).await
}

#[tauri::command]
async fn recalculate_order_costs(
    order_id: i64,
    state: State<'_, AppState>,
) -> Result<PurchaseOrderDetail, AppError> {
    let pool = active_pool(&state).await?;
    purchase_orders::recalculate_order_costs(&pool, order_id).await
}

#[tauri::command]
async fn allocate_tracking_shipping(
    tracking_code_id: i64,
    state: State<'_, AppState>,
) -> Result<Vec<WeightAllocation>, AppError> {
    let pool = active_pool(&state).await?;
    purchase_orders::allocate_tracking_shipping(&pool, tracking_code_id).await
}

// --- Inventory & stock ledger ---

#[tauri::command]
async fn list_inventory(
    search: Option<String>,
    stock_filter: Option<String>,
    low_stock_threshold: Option<i64>,
    state: State<'_, AppState>,
) -> Result<InventoryResponse, AppError> {
    let pool = active_pool(&state).await?;
    inventory::list_inventory(
        &pool,
        search.as_deref(),
        stock_filter.as_deref(),
        low_stock_threshold,
    )
    .await
}

#[tauri::command]
async fn list_stock_movements(
    variant_id: Option<i64>,
    limit: Option<i64>,
    state: State<'_, AppState>,
) -> Result<Vec<StockMovementView>, AppError> {
    let pool = active_pool(&state).await?;
    inventory::list_stock_movements(&pool, variant_id, limit).await
}

#[tauri::command]
async fn adjust_stock(
    input: AdjustStockInput,
    state: State<'_, AppState>,
) -> Result<StockMovementView, AppError> {
    let pool = active_pool(&state).await?;
    inventory::adjust_stock(&pool, input).await
}

// --- Offline retail sales ---

#[tauri::command]
async fn create_sale(
    input: CreateSaleInput,
    state: State<'_, AppState>,
) -> Result<SaleOrderDetail, AppError> {
    let pool = active_pool(&state).await?;
    sales::create_sale(&pool, input).await
}

#[tauri::command]
async fn void_sale(
    sales_order_id: i64,
    reason_note: Option<String>,
    state: State<'_, AppState>,
) -> Result<SaleOrderDetail, AppError> {
    let pool = active_pool(&state).await?;
    sales::void_sale(&pool, sales_order_id, reason_note.as_deref()).await
}

#[tauri::command]
async fn return_or_exchange_sale_item(
    input: ReturnOrExchangeSaleItemInput,
    state: State<'_, AppState>,
) -> Result<SaleOrderDetail, AppError> {
    let pool = active_pool(&state).await?;
    sales::return_or_exchange_sale_item(&pool, input).await
}

#[tauri::command]
async fn list_sales(
    status_filter: Option<String>,
    limit: Option<i64>,
    date_from: Option<String>,
    date_to: Option<String>,
    state: State<'_, AppState>,
) -> Result<SalesListResponse, AppError> {
    let pool = active_pool(&state).await?;
    sales::list_sales(
        &pool,
        status_filter.as_deref(),
        limit,
        date_from.as_deref(),
        date_to.as_deref(),
    )
    .await
}

#[tauri::command]
async fn get_sale_detail(
    sales_order_id: i64,
    state: State<'_, AppState>,
) -> Result<SaleOrderDetail, AppError> {
    let pool = active_pool(&state).await?;
    sales::get_sale_detail(&pool, sales_order_id).await
}

// --- Excel / Google Sheet import & export ---

#[tauri::command]
async fn preview_xlsx_bytes(
    file_name: String,
    bytes: Vec<u8>,
    state: State<'_, AppState>,
) -> Result<ImportPreview, AppError> {
    let pool = active_pool(&state).await?;
    imports::preview_xlsx_bytes(&pool, file_name, bytes).await
}

#[tauri::command]
async fn commit_xlsx_import(
    input: CommitImportInput,
    state: State<'_, AppState>,
) -> Result<ImportCommitResult, AppError> {
    let (pool, layout) = {
        let guard = state.workspace.read().await;
        let ws = guard
            .as_ref()
            .ok_or_else(|| AppError::Validation("Chưa cấu hình thư mục dữ liệu local".into()))?;
        (ws.pool.clone(), ws.layout.clone())
    };
    imports::commit_xlsx_import(&pool, &layout, input).await
}

#[tauri::command]
async fn list_import_logs(state: State<'_, AppState>) -> Result<Vec<ImportLog>, AppError> {
    let pool = active_pool(&state).await?;
    imports::list_import_logs(&pool).await
}

#[tauri::command]
async fn export_xlsx(
    kind: String,
    state: State<'_, AppState>,
) -> Result<ExportResult, AppError> {
    let (pool, layout) = {
        let guard = state.workspace.read().await;
        let ws = guard
            .as_ref()
            .ok_or_else(|| AppError::Validation("Chưa cấu hình thư mục dữ liệu local".into()))?;
        (ws.pool.clone(), ws.layout.clone())
    };
    imports::export_xlsx(&pool, &layout, &kind).await
}

// --- Cashflow management (Quản lý thu chi) ---

#[tauri::command]
async fn list_cashflow(
    entry_type_filter: Option<String>,
    source_filter: Option<String>,
    date_from: Option<String>,
    date_to: Option<String>,
    state: State<'_, AppState>,
) -> Result<CashflowResponse, AppError> {
    let pool = active_pool(&state).await?;
    cashflow::list_cashflow(
        &pool,
        entry_type_filter.as_deref(),
        source_filter.as_deref(),
        date_from.as_deref(),
        date_to.as_deref(),
    )
    .await
}

#[tauri::command]
async fn create_cashflow_entry(
    input: CreateCashflowInput,
    state: State<'_, AppState>,
) -> Result<CashflowEntry, AppError> {
    let pool = active_pool(&state).await?;
    cashflow::create_cashflow_entry(&pool, input).await
}

#[tauri::command]
async fn delete_cashflow_entry(id: i64, state: State<'_, AppState>) -> Result<(), AppError> {
    let pool = active_pool(&state).await?;
    cashflow::delete_cashflow_entry(&pool, id).await
}

// --- Custom Formulas & Calculator ---

#[tauri::command]
async fn list_formulas(state: State<'_, AppState>) -> Result<Vec<CustomFormula>, AppError> {
    let pool = active_pool(&state).await?;
    formulas::list_formulas(&pool).await
}

#[tauri::command]
async fn create_formula(
    input: SaveFormulaInput,
    state: State<'_, AppState>,
) -> Result<CustomFormula, AppError> {
    let pool = active_pool(&state).await?;
    formulas::create_formula(&pool, input).await
}

#[tauri::command]
async fn update_formula(
    id: i64,
    input: SaveFormulaInput,
    state: State<'_, AppState>,
) -> Result<CustomFormula, AppError> {
    let pool = active_pool(&state).await?;
    formulas::update_formula(&pool, id, input).await
}

#[tauri::command]
async fn delete_formula(id: i64, state: State<'_, AppState>) -> Result<(), AppError> {
    let pool = active_pool(&state).await?;
    formulas::delete_formula(&pool, id).await
}

#[tauri::command]
async fn apply_formula_result(
    input: ApplyFormulaResultInput,
    state: State<'_, AppState>,
) -> Result<usize, AppError> {
    let pool = active_pool(&state).await?;
    formulas::apply_formula_result(&pool, input).await
}

// --- Attachments (optional product photos & receipts/bills) ---

#[tauri::command]
async fn list_attachments(
    entity_type: String,
    entity_id: i64,
    state: State<'_, AppState>,
) -> Result<Vec<AttachmentRecord>, AppError> {
    let pool = active_pool(&state).await?;
    attachments::list_attachments(&pool, &entity_type, entity_id).await
}

#[tauri::command]
async fn upload_attachment(
    input: UploadAttachmentInput,
    state: State<'_, AppState>,
) -> Result<AttachmentRecord, AppError> {
    let (pool, layout) = {
        let guard = state.workspace.read().await;
        let ws = guard
            .as_ref()
            .ok_or_else(|| AppError::Validation("Chưa cấu hình thư mục dữ liệu local".into()))?;
        (ws.pool.clone(), ws.layout.clone())
    };
    attachments::upload_attachment(&pool, &layout, input).await
}

#[tauri::command]
async fn read_attachment_data_url(
    attachment_id: i64,
    state: State<'_, AppState>,
) -> Result<String, AppError> {
    let (pool, layout) = {
        let guard = state.workspace.read().await;
        let ws = guard
            .as_ref()
            .ok_or_else(|| AppError::Validation("Chưa cấu hình thư mục dữ liệu local".into()))?;
        (ws.pool.clone(), ws.layout.clone())
    };
    attachments::read_attachment_data_url(&pool, &layout, attachment_id).await
}

#[tauri::command]
async fn read_relative_image_data_url(
    relative_path: String,
    state: State<'_, AppState>,
) -> Result<String, AppError> {
    let layout = {
        let guard = state.workspace.read().await;
        let ws = guard
            .as_ref()
            .ok_or_else(|| AppError::Validation("Chưa cấu hình thư mục dữ liệu local".into()))?;
        ws.layout.clone()
    };
    attachments::read_relative_image_data_url(&layout, &relative_path)
}

#[tauri::command]
async fn delete_attachment(
    attachment_id: i64,
    state: State<'_, AppState>,
) -> Result<(), AppError> {
    let (pool, layout) = {
        let guard = state.workspace.read().await;
        let ws = guard
            .as_ref()
            .ok_or_else(|| AppError::Validation("Chưa cấu hình thư mục dữ liệu local".into()))?;
        (ws.pool.clone(), ws.layout.clone())
    };
    attachments::delete_attachment(&pool, &layout, attachment_id).await
}

#[tauri::command]
async fn update_attachment_color(
    attachment_id: i64,
    variant_color: Option<String>,
    state: State<'_, AppState>,
) -> Result<AttachmentRecord, AppError> {
    let pool = active_pool(&state).await?;
    attachments::update_attachment_color(&pool, attachment_id, variant_color).await
}

// --- Customers ---

#[tauri::command]
async fn list_customers(
    search: Option<String>,
    state: State<'_, AppState>,
) -> Result<Vec<CustomerSummary>, AppError> {
    let pool = active_pool(&state).await?;
    customers::list_customers(&pool, search.as_deref()).await
}

#[tauri::command]
async fn create_customer(
    input: SaveCustomerInput,
    state: State<'_, AppState>,
) -> Result<CustomerSummary, AppError> {
    let pool = active_pool(&state).await?;
    customers::create_customer(&pool, input).await
}

#[tauri::command]
async fn update_customer(
    id: i64,
    input: SaveCustomerInput,
    state: State<'_, AppState>,
) -> Result<CustomerSummary, AppError> {
    let pool = active_pool(&state).await?;
    customers::update_customer(&pool, id, input).await
}

#[tauri::command]
async fn delete_customer(id: i64, state: State<'_, AppState>) -> Result<(), AppError> {
    let pool = active_pool(&state).await?;
    customers::delete_customer(&pool, id).await
}

// --- Promotions ---

#[tauri::command]
async fn list_promotions(
    active_only: Option<bool>,
    state: State<'_, AppState>,
) -> Result<Vec<Promotion>, AppError> {
    let pool = active_pool(&state).await?;
    promotions::list_promotions(&pool, active_only.unwrap_or(false)).await
}

#[tauri::command]
async fn create_promotion(
    input: SavePromotionInput,
    state: State<'_, AppState>,
) -> Result<Promotion, AppError> {
    let pool = active_pool(&state).await?;
    promotions::create_promotion(&pool, input).await
}

#[tauri::command]
async fn update_promotion(
    id: i64,
    input: SavePromotionInput,
    state: State<'_, AppState>,
) -> Result<Promotion, AppError> {
    let pool = active_pool(&state).await?;
    promotions::update_promotion(&pool, id, input).await
}

#[tauri::command]
async fn toggle_promotion(
    id: i64,
    active: bool,
    state: State<'_, AppState>,
) -> Result<Promotion, AppError> {
    let pool = active_pool(&state).await?;
    promotions::toggle_promotion(&pool, id, active).await
}

#[tauri::command]
async fn delete_promotion(id: i64, state: State<'_, AppState>) -> Result<(), AppError> {
    let pool = active_pool(&state).await?;
    promotions::delete_promotion(&pool, id).await
}

// --- Operational Calendar ---

#[tauri::command]
async fn list_calendar_events(
    from_date: Option<String>,
    to_date: Option<String>,
    state: State<'_, AppState>,
) -> Result<Vec<CalendarEvent>, AppError> {
    let pool = active_pool(&state).await?;
    calendar::list_calendar_events(&pool, from_date.as_deref(), to_date.as_deref()).await
}

#[tauri::command]
async fn create_calendar_event(
    input: SaveCalendarEventInput,
    state: State<'_, AppState>,
) -> Result<CalendarEvent, AppError> {
    let pool = active_pool(&state).await?;
    calendar::create_calendar_event(&pool, input).await
}

#[tauri::command]
async fn update_calendar_event(
    id: i64,
    input: SaveCalendarEventInput,
    state: State<'_, AppState>,
) -> Result<CalendarEvent, AppError> {
    let pool = active_pool(&state).await?;
    calendar::update_calendar_event(&pool, id, input).await
}

#[tauri::command]
async fn toggle_calendar_event_done(
    id: i64,
    is_done: bool,
    state: State<'_, AppState>,
) -> Result<CalendarEvent, AppError> {
    let pool = active_pool(&state).await?;
    calendar::toggle_calendar_event_done(&pool, id, is_done).await
}

#[tauri::command]
async fn delete_calendar_event(id: i64, state: State<'_, AppState>) -> Result<(), AppError> {
    let pool = active_pool(&state).await?;
    calendar::delete_calendar_event(&pool, id).await
}

// --- App Updates (Tauri v2 Updater) ---

#[tauri::command]
fn get_app_version(app: tauri::AppHandle) -> String {
    app.package_info().version.to_string()
}

#[tauri::command]
async fn check_for_update(
    include_prerelease: bool,
    app: tauri::AppHandle,
    pending: State<'_, PendingUpdate>,
) -> Result<UpdateCheckResult, AppError> {
    updater::check_for_update(&app, &pending, include_prerelease).await
}

#[tauri::command]
async fn install_pending_update(
    app: tauri::AppHandle,
    pending: State<'_, PendingUpdate>,
) -> Result<(), AppError> {
    updater::install_pending_update(&app, &pending).await
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_updater::Builder::new().build())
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
            app.manage(PendingUpdate::default());

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            ping,
            // Storage & backup
            get_workspace_status,
            set_data_root,
            create_backup,
            list_backups,
            restore_backup,
            // Batches & tracking codes
            list_batches,
            list_batch_overview,
            get_batch_detail,
            create_batch,
            update_batch,
            delete_batch,
            add_tracking_code,
            update_tracking_code,
            delete_tracking_code,
            // Products & SKU variants
            list_products,
            create_product,
            update_product,
            merge_products,
            create_variant,
            update_variant,
            bulk_update_variant_prices,
            delete_variant,
            // Purchase orders & cost allocation
            list_orders_by_batch,
            get_order_detail,
            create_purchase_order,
            bulk_create_purchase_orders,
            duplicate_purchase_order,
            update_purchase_order,
            delete_purchase_order,
            replace_order_discounts,
            add_order_item,
            bulk_add_order_items,
            update_order_item,
            delete_order_item,
            recalculate_order_costs,
            allocate_tracking_shipping,
            // Inventory & ledger
            list_inventory,
            list_stock_movements,
            adjust_stock,
            // Offline retail sales
            create_sale,
            void_sale,
            return_or_exchange_sale_item,
            list_sales,
            get_sale_detail,
            // Excel import & export
            preview_xlsx_bytes,
            commit_xlsx_import,
            list_import_logs,
            export_xlsx,
            // Cashflow
            list_cashflow,
            create_cashflow_entry,
            delete_cashflow_entry,
            // Custom formulas & calculator
            list_formulas,
            create_formula,
            update_formula,
            delete_formula,
            apply_formula_result,
            // Attachments
            list_attachments,
            upload_attachment,
            read_attachment_data_url,
            read_relative_image_data_url,
            delete_attachment,
            update_attachment_color,
            // Customers
            list_customers,
            create_customer,
            update_customer,
            delete_customer,
            // Promotions
            list_promotions,
            create_promotion,
            update_promotion,
            toggle_promotion,
            delete_promotion,
            // Operational calendar
            list_calendar_events,
            create_calendar_event,
            update_calendar_event,
            toggle_calendar_event_done,
            delete_calendar_event,
            // App updater
            get_app_version,
            check_for_update,
            install_pending_update,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
