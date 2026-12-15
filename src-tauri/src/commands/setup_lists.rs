//! Setup → Bank Name - Supplier / - Customer, Setup Location (Stante), Expense Description.
//! Thin wrappers over `db::setup_lists`.

use super::auth::{Session, note};
use crate::db::Db;
use crate::db::setup_lists::{self, ListPage, Saved};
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
    session: State<'_, Session>,
    kind: ListKind,
    id: Option<i64>,
    name: String,
    number: String,
) -> AppResult<Saved> {
    let out = setup_lists::save(&db, kind, id, &name, &number);
    // Items changed shelf: that one is worth a line in the activity log.
    if out.as_ref().is_ok_and(|s| s.items > 0) {
        note(&db, &session, &out, "Stante Location renamed", |s| {
            format!("{} · {} items", s.row.name, s.items)
        });
    }
    out
}

/// "+ Add new bank…" while taking a customer's check: every staff takes payments, so every staff may
/// add the bank. Only adds; changing or deleting one stays in Setup.
#[tauri::command]
pub async fn customer_bank_add(db: State<'_, Db>, name: String) -> AppResult<Saved> {
    setup_lists::save(&db, ListKind::BankCustomer, None, &name, "")
}

/// "+ Add new expense…" while filling in a voucher: every staff enters expenses, so every staff may add what
/// one is for. Only adds; changing or deleting one stays in Setup.
#[tauri::command]
pub async fn expense_description_add(db: State<'_, Db>, name: String) -> AppResult<Saved> {
    setup_lists::save(&db, ListKind::Expense, None, &name, "")
}

#[tauri::command]
pub async fn setup_list_hide(db: State<'_, Db>, kind: ListKind, id: i64) -> AppResult<()> {
    setup_lists::hide(&db, kind, id)
}
