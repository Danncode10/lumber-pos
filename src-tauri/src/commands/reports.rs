//! Reports commands. Thin wrappers over `db::reports`; exports are saved to Downloads.

use crate::db::Db;
use crate::db::reports::{self, Report};
use crate::domain::report::{ExportKind, ReportRange, export_file_name};
use crate::error::{AppError, AppResult};
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager, State};

#[tauri::command]
pub async fn report_get(db: State<'_, Db>, range: ReportRange) -> AppResult<Report> {
    reports::report(&db, &range)
}

/// Save a CSV of the period in the Downloads folder and return where it went.
/// The file name is built in Rust from checked parts; the UI never sends a path.
#[tauri::command]
pub async fn report_export(
    app: AppHandle,
    db: State<'_, Db>,
    range: ReportRange,
    kind: ExportKind,
    label: String,
) -> AppResult<String> {
    let name = export_file_name(kind, &label)?;
    let text = reports::csv(&db, &range, kind)?;
    save_to_downloads(&app, &name, &text)
}

/// Write `text` to `name` in the Downloads folder (never over an earlier file); returns the path.
/// `name` must already be a safe file name built in Rust.
pub(crate) fn save_to_downloads(app: &AppHandle, name: &str, text: &str) -> AppResult<String> {
    let path = downloads_file(app, name)?;
    std::fs::write(&path, text)?;
    log::info!(
        "report exported ({} bytes)",
        path.metadata().map_or(0, |m| m.len())
    );
    Ok(path.to_string_lossy().into_owned())
}

/// A free path for `name` in the Downloads folder (created if missing).
pub(crate) fn downloads_file(app: &AppHandle, name: &str) -> AppResult<PathBuf> {
    let dir = app
        .path()
        .download_dir()
        .map_err(|_| AppError::invalid("Couldn't find your Downloads folder."))?;
    std::fs::create_dir_all(&dir)?;
    Ok(free_path(&dir, name))
}

/// `dir/name`, or `name (2)`, `name (3)`… if a file of that name is already there,
/// so an export never overwrites an earlier one.
fn free_path(dir: &Path, name: &str) -> PathBuf {
    let first = dir.join(name);
    if !first.exists() {
        return first;
    }
    let (stem, ext) = name.rsplit_once('.').unwrap_or((name, ""));
    (2..1000)
        .map(|n| dir.join(format!("{stem} ({n}).{ext}")))
        .find(|p| !p.exists())
        .unwrap_or(first)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn exports_never_overwrite() {
        let dir = tempfile::tempdir().unwrap();
        let a = free_path(dir.path(), "sales-2026-12.csv");
        assert!(a.ends_with("sales-2026-12.csv"));
        std::fs::write(&a, "x").unwrap();
        let b = free_path(dir.path(), "sales-2026-12.csv");
        assert!(b.ends_with("sales-2026-12 (2).csv"));
    }
}
