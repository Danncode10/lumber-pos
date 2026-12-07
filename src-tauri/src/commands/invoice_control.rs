//! Setup → Invoice Control, and the booklet shown beside INV REF NO. Thin wrappers.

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
pub async fn booklets_save(db: State<'_, Db>, booklets: Vec<Booklet>) -> AppResult<usize> {
    invoice_control::save(&db, &booklets)
}

#[tauri::command]
pub async fn booklets_list(db: State<'_, Db>, offset: i64, limit: i64) -> AppResult<BookletPage> {
    invoice_control::list(&db, offset, limit)
}

#[tauri::command]
pub async fn booklet_of(db: State<'_, Db>, inv_ref: String) -> AppResult<BookletOf> {
    invoice_control::booklet_of(&db, &inv_ref)
}
