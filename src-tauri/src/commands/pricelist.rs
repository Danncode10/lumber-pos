//! Utility → Update Pricelist. Thin wrapper over `db::pricelist`.

use super::auth::{Session, note};
use crate::db::Db;
use crate::db::pricelist::{self, PriceEntry};
use crate::error::AppResult;
use tauri::State;

/// POST: every item's new prices at once, each change in its Price history.
#[tauri::command]
pub async fn pricelist_post(
    db: State<'_, Db>,
    session: State<'_, Session>,
    date_label: String,
    entries: Vec<PriceEntry>,
) -> AppResult<usize> {
    let out = pricelist::post(&db, &date_label, &entries);
    note(&db, &session, &out, "Update Pricelist posted", |n| {
        format!("{n} items · {date_label}")
    });
    out
}
