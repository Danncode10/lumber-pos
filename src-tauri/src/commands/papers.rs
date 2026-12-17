//! Finding saved invoices and deliveries, and changing the date of many. Thin wrappers.

use super::auth::{Session, note};
use crate::db::Db;
use crate::db::papers::{self, NewDate, PaperKind, PaperPage};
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

/// Change date of the ones selected in the list (encoder and admin).
#[tauri::command]
pub async fn papers_set_dates(
    db: State<'_, Db>,
    session: State<'_, Session>,
    kind: PaperKind,
    dates: Vec<NewDate>,
) -> AppResult<()> {
    let action = match kind {
        PaperKind::Sale => "Invoice dates changed",
        PaperKind::Purchase => "Purchase dates changed",
    };
    for said in papers::set_dates(&db, kind, &dates)? {
        note(&db, &session, &AppResult::Ok(()), action, |()| said);
    }
    Ok(())
}

#[tauri::command]
pub async fn paper_balance(db: State<'_, Db>, kind: PaperKind, id: i64) -> AppResult<Cents> {
    papers::balance(&db, kind, id)
}

#[tauri::command]
pub async fn paper_last_ref(db: State<'_, Db>, kind: PaperKind) -> AppResult<String> {
    papers::last_ref(&db, kind)
}
