//! Utility → Activity Log (admin only, `domain::access`). Thin wrappers; the CSV goes to Downloads.

use super::reports::save_to_downloads;
use crate::db::Db;
use crate::db::activity::{self, ActivityMore, ActivityPage, ActivityQuery};
use crate::error::AppResult;
use tauri::{AppHandle, State};

#[tauri::command]
pub async fn activity_page(
    db: State<'_, Db>,
    query: ActivityQuery,
    offset: i64,
    limit: i64,
) -> AppResult<ActivityPage> {
    activity::page(&db, &query, offset, limit)
}

/// A line clicked: what it was before and after.
#[tauri::command]
pub async fn activity_one(db: State<'_, Db>, id: i64) -> AppResult<ActivityMore> {
    activity::one(&db, id)
}

/// Every line the screen's filters show, not only its page; returns where the file went.
#[tauri::command]
pub async fn activity_export(
    app: AppHandle,
    db: State<'_, Db>,
    query: ActivityQuery,
    tz_offset_min: i32,
    label: String,
) -> AppResult<String> {
    let name = activity::file_name(&label)?;
    let text = activity::csv(&db, &query, tz_offset_min)?;
    save_to_downloads(&app, &name, &text)
}
