//! Utility → Post Beg. Inventory. Thin wrapper over `db::beg_inventory`.

use super::auth::{Session, note};
use crate::db::Db;
use crate::db::activity::{Thing, look, looks_changed};
use crate::db::beg_inventory::{self, CountEntry};
use crate::domain::activity::Said;
use crate::error::AppResult;
use tauri::State;

/// Post: the counted Stock on Hand of every item on the list, at once.
#[tauri::command]
pub async fn beg_inventory_post(
    db: State<'_, Db>,
    session: State<'_, Session>,
    date_label: String,
    entries: Vec<CountEntry>,
) -> AppResult<usize> {
    let before: Vec<_> = entries
        .iter()
        .map(|e| Thing::Item(e.product_id))
        .map(|t| (t, look(&db, t)))
        .collect();
    let out = beg_inventory::post_by(&db, &date_label, &entries, &session.require()?.username);
    note(&db, &session, &out, "Beg. Inventory posted", |_| {
        Said::many(
            format!("{} items · {date_label}", entries.len()),
            looks_changed(&db, &before),
        )
    });
    out
}
