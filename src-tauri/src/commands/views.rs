//! Monitoring → the View screens. Thin wrappers; the CSV goes to Downloads.

use super::reports::save_to_downloads;
use crate::db::Db;
use crate::db::views::{self, ItemInsights, PurchaseInsights, ViewPage, ViewQuery};
use crate::error::AppResult;
use tauri::{AppHandle, State};

#[tauri::command]
pub async fn view_page(
    db: State<'_, Db>,
    query: ViewQuery,
    offset: i64,
    limit: i64,
) -> AppResult<ViewPage> {
    views::page(&db, &query, offset, limit)
}

#[tauri::command]
pub async fn view_item_insights(
    db: State<'_, Db>,
    from_ms: i64,
    to_ms: i64,
    product_id: Option<i64>,
) -> AppResult<ItemInsights> {
    views::item_insights(&db, from_ms, to_ms, product_id)
}

#[tauri::command]
pub async fn view_purchase_insights(
    db: State<'_, Db>,
    from_ms: i64,
    to_ms: i64,
    supplier_id: Option<i64>,
) -> AppResult<PurchaseInsights> {
    views::purchase_insights(&db, from_ms, to_ms, supplier_id)
}

/// Save the whole range as CSV in Downloads; returns where it went. The name is built in Rust.
#[tauri::command]
pub async fn view_export(
    app: AppHandle,
    db: State<'_, Db>,
    query: ViewQuery,
    tz_offset_min: i32,
    label: String,
) -> AppResult<String> {
    let name = views::file_name(query.kind, &label)?;
    let text = views::csv(&db, &query, tz_offset_min)?;
    save_to_downloads(&app, &name, &text)
}
