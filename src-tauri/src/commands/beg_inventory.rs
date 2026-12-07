//! Utility → Post Beg. Inventory. Thin wrapper over `db::beg_inventory`.

use crate::db::Db;
use crate::db::beg_inventory::{self, CountEntry};
use crate::error::AppResult;
use tauri::State;

/// Post: the counted Stock on Hand of every item on the list, at once.
#[tauri::command]
pub async fn beg_inventory_post(
    db: State<'_, Db>,
    date_label: String,
    entries: Vec<CountEntry>,
) -> AppResult<usize> {
    beg_inventory::post(&db, &date_label, &entries)
}
