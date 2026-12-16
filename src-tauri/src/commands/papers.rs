//! Finding saved invoices and deliveries. Thin wrappers.

use crate::db::Db;
use crate::db::papers::{self, PaperKind, PaperPage};
use crate::domain::money::Cents;
use crate::error::AppResult;
use tauri::State;

#[tauri::command]
pub async fn papers_page(
    db: State<'_, Db>,
    kind: PaperKind,
    query: String,
    offset: i64,
    limit: i64,
) -> AppResult<PaperPage> {
    papers::page(&db, kind, &query, offset, limit)
}

#[tauri::command]
pub async fn paper_balance(db: State<'_, Db>, kind: PaperKind, id: i64) -> AppResult<Cents> {
    papers::balance(&db, kind, id)
}

#[tauri::command]
pub async fn paper_last_ref(db: State<'_, Db>, kind: PaperKind) -> AppResult<String> {
    papers::last_ref(&db, kind)
}
