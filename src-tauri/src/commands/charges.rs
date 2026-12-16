//! Utang (Charge): the list of CHARGE invoices. Thin wrapper; marking one paid is `payment_save`.

use crate::db::Db;
use crate::db::charges::{self, ChargeFilter, ChargePage};
use crate::error::AppResult;
use tauri::State;

#[tauri::command]
pub async fn charges_page(
    db: State<'_, Db>,
    filter: ChargeFilter,
    query: String,
    today_ms: i64,
    offset: i64,
    limit: i64,
) -> AppResult<ChargePage> {
    charges::page(&db, filter, &query, today_ms, offset, limit)
}
