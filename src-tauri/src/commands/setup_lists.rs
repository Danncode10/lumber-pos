//! Setup → Bank Name - Supplier / - Customer, Setup Location (Stante), Expense Description.
//! Thin wrappers over `db::setup_lists`.

use crate::db::Db;
use crate::db::setup_lists::{self, ListPage, ListRow};
use crate::domain::setup_lists::ListKind;
use crate::error::AppResult;
use tauri::State;

#[tauri::command]
pub async fn setup_list(
    db: State<'_, Db>,
    kind: ListKind,
    query: String,
    offset: i64,
    limit: i64,
) -> AppResult<ListPage> {
    setup_lists::list(&db, kind, &query, offset, limit)
}

#[tauri::command]
pub async fn setup_list_save(
    db: State<'_, Db>,
    kind: ListKind,
    id: Option<i64>,
    name: String,
    number: String,
) -> AppResult<ListRow> {
    setup_lists::save(&db, kind, id, &name, &number)
}

/// "+ Add new bank…" while taking a customer's check: every staff takes payments, so every staff may
/// add the bank. Only adds; changing or deleting one stays in Setup.
#[tauri::command]
pub async fn customer_bank_add(db: State<'_, Db>, name: String) -> AppResult<ListRow> {
    setup_lists::save(&db, ListKind::BankCustomer, None, &name, "")
}

#[tauri::command]
pub async fn setup_list_hide(db: State<'_, Db>, kind: ListKind, id: i64) -> AppResult<()> {
    setup_lists::hide(&db, kind, id)
}
