//! Settings → Export all data. Thin wrapper over `db::export`; the zip goes to Downloads.

use super::auth::{Session, note};
use super::reports::downloads_file;
use crate::db::export::{self, ExportSummary};
use crate::db::{Db, now_ms};
use crate::domain::export::{developer_mail, zip_name};
use crate::error::{AppError, AppResult};
use serde::Serialize;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager, State};
use tauri_plugin_opener::OpenerExt;

/// Save every table and a copy of the database in one `.zip` in Downloads (for the developer).
#[tauri::command]
pub async fn export_all_data(
    app: AppHandle,
    db: State<'_, Db>,
    session: State<'_, Session>,
    tz_offset_min: i32,
) -> AppResult<ExportSummary> {
    let now = now_ms();
    let path = downloads_file(&app, &zip_name(now, tz_offset_min))?;
    let version = app.package_info().version.to_string();
    let out = export::write_zip(&db, &path, &version, now, tz_offset_min);
    note(&db, &session, &out, "Data exported", |s| {
        format!("{} tables, to Downloads", s.tables)
    });
    let summary = out?;
    log::info!("all data exported ({} tables)", summary.tables);
    Ok(summary)
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SentToDeveloper {
    #[serde(flatten)]
    pub summary: ExportSummary,
    pub email: String,
}

/// Settings → Send data to developer: Export all data, show the .zip in its folder, and open a
/// ready email to the developer (staff attach the file and press Send).
#[tauri::command]
pub async fn send_to_developer(
    app: AppHandle,
    db: State<'_, Db>,
    session: State<'_, Session>,
    tz_offset_min: i32,
) -> AppResult<SentToDeveloper> {
    let store = crate::db::settings::get(&db)?;
    if store.developer_email.is_empty() {
        return Err(AppError::invalid(
            "Type the developer's email in Store details above and press Save, then try again.",
        ));
    }
    let now = now_ms();
    let name = zip_name(now, tz_offset_min);
    let path = downloads_file(&app, &name)?;
    let version = app.package_info().version.to_string();
    let out = export::write_zip(&db, &path, &version, now, tz_offset_min);
    note(&db, &session, &out, "Data exported", |s| {
        format!("{} tables, for the developer", s.tables)
    });
    let summary = out?;
    let opener = app.opener();
    if let Err(e) = opener.reveal_item_in_dir(&path) {
        log::warn!("could not show the export in its folder: {e}");
    }
    let mail = developer_mail(&store.developer_email, &store.store_name, &name);
    opener.open_url(mail, None::<&str>).map_err(|e| {
        log::warn!("could not open the email app: {e}");
        AppError::invalid(format!(
            "The file is saved ({}), but no email app opened. Email it to {} yourself.",
            summary.path, store.developer_email
        ))
    })?;
    log::info!(
        "data exported for the developer ({} tables)",
        summary.tables
    );
    Ok(SentToDeveloper {
        summary,
        email: store.developer_email,
    })
}

/// A file a screen just saved, only if it is a `.csv` or `.zip` right in Downloads (the only files this program
/// saves), so these two commands can't open anything else.
fn saved_file(app: &AppHandle, path: &str) -> AppResult<PathBuf> {
    let downloads = app
        .path()
        .download_dir()
        .map_err(|_| AppError::invalid("Couldn't find your Downloads folder."))?;
    let file = PathBuf::from(path);
    if !is_saved_export(&downloads, &file) {
        return Err(AppError::invalid(
            "That file isn't one this program saved in Downloads.",
        ));
    }
    if !file.exists() {
        return Err(AppError::invalid(
            "The file isn't in Downloads any more: save it again.",
        ));
    }
    Ok(file)
}

/// `file` is a `.csv` or `.zip` directly inside `downloads` (no `..`, no other folder).
fn is_saved_export(downloads: &Path, file: &Path) -> bool {
    let ext_ok = file
        .extension()
        .and_then(|e| e.to_str())
        .is_some_and(|e| e.eq_ignore_ascii_case("csv") || e.eq_ignore_ascii_case("zip"));
    let plain = file
        .components()
        .all(|c| !matches!(c, std::path::Component::ParentDir));
    ext_ok && plain && file.parent() == Some(downloads)
}

/// The saved window's **Open**: the CSV in the computer's program for it (Excel, Numbers, LibreOffice).
#[tauri::command]
pub async fn file_open(app: AppHandle, path: String) -> AppResult<()> {
    let file = saved_file(&app, &path)?;
    app.opener()
        .open_path(file.to_string_lossy(), None::<&str>)
        .map_err(|e| {
            log::warn!("could not open the saved file: {e}");
            AppError::invalid("No program opened it. Use Show in folder and open it from there.")
        })
}

/// The saved window's **Show in folder**: Downloads with the file picked.
#[tauri::command]
pub async fn file_show(app: AppHandle, path: String) -> AppResult<()> {
    let file = saved_file(&app, &path)?;
    app.opener().reveal_item_in_dir(&file).map_err(|e| {
        log::warn!("could not show the saved file: {e}");
        AppError::invalid(
            "Couldn't open the Downloads folder. Open it yourself: the file is there.",
        )
    })
}

#[cfg(test)]
mod tests {
    use super::is_saved_export;
    use std::path::Path;

    #[test]
    fn only_csv_and_zip_files_right_in_downloads_can_be_opened() {
        let dl = Path::new("/home/ana/Downloads");
        assert!(is_saved_export(
            dl,
            Path::new("/home/ana/Downloads/Sales 2026.csv")
        ));
        assert!(is_saved_export(
            dl,
            Path::new("/home/ana/Downloads/big-a-data.ZIP")
        ));
        assert!(!is_saved_export(
            dl,
            Path::new("/home/ana/Downloads/run.exe")
        ));
        assert!(!is_saved_export(
            dl,
            Path::new("/home/ana/Downloads/sub/a.csv")
        ));
        assert!(!is_saved_export(
            dl,
            Path::new("/home/ana/Downloads/../a.csv")
        ));
        assert!(!is_saved_export(dl, Path::new("/etc/a.csv")));
    }
}
