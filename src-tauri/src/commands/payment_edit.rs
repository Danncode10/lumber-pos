//! Transaction → Edit/Delete Payment ▸ Customer / Supplier. Thin wrappers.

use crate::db::Db;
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
pub async fn paid_update(db: State<'_, Db>, party: Party, edit: PaidEdit) -> AppResult<PaidRow> {
    payment_edit::update(&db, party, &edit)
}

#[tauri::command]
pub async fn paid_delete(db: State<'_, Db>, party: Party, line_id: i64) -> AppResult<()> {
    payment_edit::delete(&db, party, line_id)
}
