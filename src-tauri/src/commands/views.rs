//! Monitoring → the View screens. Thin wrappers; the CSV goes to Downloads.

use super::auth::Session;
use super::reports::save_to_downloads;
use crate::db::Db;
use crate::db::views::{self, ViewPage, ViewQuery};
use crate::domain::users::Level;
use crate::error::{AppError, AppResult};
use tauri::{AppHandle, State};

/// The activity log is the admin's alone (8.1), even though the View screens are open to every level.
fn allowed(session: &Session, query: &ViewQuery) -> AppResult<()> {
    if query.kind.admin_only() && session.level() != Some(Level::Admin) {
        return Err(AppError::Denied(
            "Only the admin can see the activity log.".into(),
        ));
    }
    Ok(())
}

#[tauri::command]
pub async fn view_page(
    db: State<'_, Db>,
    session: State<'_, Session>,
    query: ViewQuery,
    offset: i64,
    limit: i64,
) -> AppResult<ViewPage> {
    allowed(&session, &query)?;
    views::page(&db, &query, offset, limit)
}

/// Save the whole range as CSV in Downloads; returns where it went. The name is built in Rust.
#[tauri::command]
pub async fn view_export(
    app: AppHandle,
    db: State<'_, Db>,
    session: State<'_, Session>,
    query: ViewQuery,
    tz_offset_min: i32,
    label: String,
) -> AppResult<String> {
    allowed(&session, &query)?;
    let name = views::file_name(query.kind, &label)?;
    let text = views::csv(&db, &query, tz_offset_min)?;
    save_to_downloads(&app, &name, &text)
}
