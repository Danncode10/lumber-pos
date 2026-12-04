//! Customer lookup commands. Thin wrappers over `db::customers`.

use crate::db::Db;
use crate::db::customers::{self, Customer};
use crate::error::AppResult;
use tauri::State;

/// Known customers matching the typed name (A–Z), for suggestions in Customer Sales Entry.
#[tauri::command]
pub async fn customers_search(
    db: State<'_, Db>,
    query: String,
    limit: Option<i64>,
) -> AppResult<Vec<Customer>> {
    customers::search(&db, &query, limit.unwrap_or(20))
}
