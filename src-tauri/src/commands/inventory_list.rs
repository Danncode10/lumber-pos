//! Report → Print Inventory by Location / Print Inv. Master List. Thin wrapper over `db::inventory_list`.

use crate::db::Db;
use crate::db::inventory_list::{self, InvListPage, InvListQuery};
use crate::error::AppResult;
use tauri::State;

#[tauri::command]
pub async fn inventory_list_page(
    db: State<'_, Db>,
    query: InvListQuery,
    offset: i64,
    limit: i64,
) -> AppResult<InvListPage> {
    inventory_list::page(&db, &query, offset, limit)
}
