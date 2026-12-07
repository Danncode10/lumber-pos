//! Monitoring → AR Ledger - Customer / - Supplier. Thin wrapper.

use crate::db::ledger::{self, Ledger};
use crate::db::{Db, now_ms};
use crate::domain::parties::Party;
use crate::error::AppResult;
use tauri::State;

#[tauri::command]
pub async fn ledger_page(
    db: State<'_, Db>,
    party: Party,
    party_id: i64,
    offset: i64,
    limit: i64,
) -> AppResult<Ledger> {
    ledger::page(&db, party, party_id, offset, limit, now_ms())
}
