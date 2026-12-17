//! Guide → Open in web: the guide as one page, kept in the app's cache folder and shown in the web browser.

use crate::error::{AppError, AppResult};
use tauri::{AppHandle, Manager};
use tauri_plugin_opener::OpenerExt;

/// Writes the page (always the same file, so old ones don't pile up) and opens it.
#[tauri::command]
pub async fn guide_open_in_web(app: AppHandle, html: String) -> AppResult<()> {
    let dir = app
        .path()
        .app_cache_dir()
        .map_err(|_| AppError::invalid("Couldn't find a folder for the guide."))?;
    std::fs::create_dir_all(&dir)?;
    let path = dir.join("Lumber POS Guide.html");
    std::fs::write(&path, html)?;
    app.opener()
        .open_path(path.to_string_lossy(), None::<&str>)
        .map_err(|e| {
            log::warn!("could not open the guide in the browser: {e}");
            AppError::invalid("Couldn't open the web browser. Read the guide here instead.")
        })
}
