//! Transaction → Edit/Delete Payment ▸ Customer / Supplier. Thin wrappers.

use super::auth::{Session, note, note_change};
use crate::db::Db;
use crate::db::activity::{Thing, look};
use crate::db::payment_edit::{self, PaidEdit, PaidPage, PaidRow};
use crate::domain::parties::Party;
use crate::error::AppResult;
use tauri::State;

#[tauri::command]
pub async fn paid_list(
    db: State<'_, Db>,
    party: Party,
    query: String,
    offset: i64,
    limit: i64,
) -> AppResult<PaidPage> {
    payment_edit::list(&db, party, &query, offset, limit)
}

#[tauri::command]
pub async fn paid_update(
    db: State<'_, Db>,
    session: State<'_, Session>,
    party: Party,
    edit: PaidEdit,
) -> AppResult<PaidRow> {
    let before = look(&db, Thing::PaidLine(edit.line_id));
    let out = payment_edit::update(&db, party, &edit);
    note_change(
        &db,
        &session,
        &out,
        "Payment changed",
        &before,
        Thing::PaidLine(edit.line_id),
    );
    out
}

#[tauri::command]
pub async fn paid_delete(
    db: State<'_, Db>,
    session: State<'_, Session>,
    party: Party,
    line_id: i64,
) -> AppResult<()> {
    let before = look(&db, Thing::PaidLine(line_id));
    let out = payment_edit::delete(&db, party, line_id);
    note(&db, &session, &out, "Payment deleted", |_| before.gone());
    out
}
