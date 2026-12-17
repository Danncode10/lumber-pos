//! Monitoring → the View screens. Thin wrappers; the CSV goes to Downloads.

use super::reports::save_to_downloads;
use crate::db::Db;
use crate::db::views::{self, ViewPage, ViewQuery};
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
