//! Settings → Export all data. Thin wrapper over `db::export`; the zip goes to Downloads.

use super::reports::downloads_file;
use crate::db::export::{self, ExportSummary};
use crate::db::{Db, now_ms};
use crate::domain::export::zip_name;
use crate::error::AppResult;
use tauri::{AppHandle, State};

/// Save every table and a copy of the database in one `.zip` in Downloads (for the developer).
#[tauri::command]
pub async fn export_all_data(
    app: AppHandle,
    db: State<'_, Db>,
    tz_offset_min: i32,
) -> AppResult<ExportSummary> {
    let now = now_ms();
    let path = downloads_file(&app, &zip_name(now, tz_offset_min))?;
    let version = app.package_info().version.to_string();
    let summary = export::write_zip(&db, &path, &version, now, tz_offset_min)?;
    log::info!("all data exported ({} tables)", summary.tables);
    Ok(summary)
}
