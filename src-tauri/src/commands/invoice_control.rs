//! Setup → Invoice Control, and the booklet shown beside INV REF NO. Thin wrappers.

use super::auth::{Session, note};
use crate::db::Db;
use crate::db::invoice_control::{self, BookletOf, BookletPage};
use crate::domain::invoice_control::{Booklet, plan};
use crate::error::AppResult;
use tauri::State;

/// Go: the booklets from Start to End (nothing is saved).
#[tauri::command]
pub async fn booklets_plan(control_no: i64, start_no: i64, end_no: i64) -> AppResult<Vec<Booklet>> {
    plan(control_no, start_no, end_no)
}

#[tauri::command]
pub async fn booklets_save(
    db: State<'_, Db>,
    session: State<'_, Session>,
    booklets: Vec<Booklet>,
) -> AppResult<usize> {
    let out = invoice_control::save(&db, &booklets);
    note(&db, &session, &out, "Invoice booklets added", |n| {
        let from = booklets.iter().map(|b| b.start_no).min().unwrap_or(0);
        let to = booklets.iter().map(|b| b.end_no).max().unwrap_or(0);
        format!("{n} booklets · {from} to {to}")
    });
    out
}

#[tauri::command]
pub async fn booklets_list(db: State<'_, Db>, offset: i64, limit: i64) -> AppResult<BookletPage> {
    invoice_control::list(&db, offset, limit)
}

#[tauri::command]
pub async fn booklet_of(db: State<'_, Db>, inv_ref: String) -> AppResult<BookletOf> {
    invoice_control::booklet_of(&db, &inv_ref)
}

/// The next INV REF NO to type in Customer Sales Entry, after the one saved last on the screen.
#[tauri::command]
pub async fn inv_ref_next(db: State<'_, Db>, last: String) -> AppResult<String> {
    crate::db::inv_ref::next(&db, &last)
}

/// Is the typed INV REF NO used, and which marked versions (`19103*`, `19103dr//`) are free?
#[tauri::command]
pub async fn inv_ref_help(
    db: State<'_, Db>,
    typed: String,
) -> AppResult<crate::db::inv_ref::RefHelp> {
    crate::db::inv_ref::help(&db, &typed)
}
