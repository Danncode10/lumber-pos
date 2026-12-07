//! Utility → Update Pricelist. Thin wrapper over `db::pricelist`.

use crate::db::Db;
use crate::db::pricelist::{self, PriceEntry};
use crate::error::AppResult;
use tauri::State;

/// POST: every item's new prices at once, each change in its Price history.
#[tauri::command]
pub async fn pricelist_post(
    db: State<'_, Db>,
    date_label: String,
    entries: Vec<PriceEntry>,
) -> AppResult<usize> {
    pricelist::post(&db, &date_label, &entries)
}
