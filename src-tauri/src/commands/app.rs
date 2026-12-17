//! App-level info for the About section and support requests.

use super::auth::{Session, note};
use crate::db::Db;
use crate::error::AppResult;
use serde::Serialize;
use tauri::{AppHandle, Manager, State};

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppInfo {
    pub name: String,
    pub version: String,
    /// Folder holding the log files a client can send when reporting a problem.
    pub log_dir: String,
    pub data_dir: String,
}

#[tauri::command]
pub async fn app_info(app: AppHandle) -> AppResult<AppInfo> {
    let pkg = app.package_info();
    Ok(AppInfo {
        name: pkg.name.clone(),
        version: pkg.version.to_string(),
        log_dir: app.path().app_log_dir()?.display().to_string(),
        data_dir: app.path().app_data_dir()?.display().to_string(),
    })
}

/// Utility → Exit (F12): closes the program (the database is saved after every change, so nothing is lost).
#[tauri::command]
pub fn app_exit(app: AppHandle, db: State<'_, Db>, session: State<'_, Session>) {
    let out = AppResult::Ok(());
    if session.user().is_some() {
        note(&db, &session, &out, "Log off", |()| {
            "closed the program".to_string()
        });
    }
    log::info!("exit from the Utility menu");
    app.exit(0);
}
