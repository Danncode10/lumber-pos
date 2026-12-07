//! Setup → Customer / Supplier. Thin wrappers over `db::parties`.

use crate::db::Db;
use crate::db::parties::{self, PartyPage, PartyRow};
use crate::domain::parties::{Party, PartyInput};
use crate::error::AppResult;
use tauri::State;

#[tauri::command]
pub async fn parties_list(
    db: State<'_, Db>,
    party: Party,
    query: String,
    offset: i64,
    limit: i64,
) -> AppResult<PartyPage> {
    parties::list(&db, party, &query, offset, limit)
}

#[tauri::command]
pub async fn parties_save(
    db: State<'_, Db>,
    party: Party,
    input: PartyInput,
) -> AppResult<PartyRow> {
    parties::save(&db, party, &input)
}

#[tauri::command]
pub async fn parties_hide(db: State<'_, Db>, party: Party, id: i64) -> AppResult<()> {
    parties::hide(&db, party, id)
}
