//! Setup → Bank Name - Supplier / - Customer, Setup Location (Stante), Expense Description.
//! Thin wrappers over `db::setup_lists`.

use super::auth::{Session, note, note_change};
use crate::db::Db;
use crate::db::activity::{Thing, look};
use crate::db::setup_lists::{self, ListPage, Saved};
use crate::domain::setup_lists::ListKind;
use crate::error::AppResult;
use tauri::State;

/// What the activity log calls adding, changing and deleting an entry.
fn names(kind: ListKind) -> [&'static str; 3] {
    match kind {
        ListKind::BankSupplier | ListKind::BankCustomer => {
            ["Bank added", "Bank changed", "Bank deleted"]
        }
        ListKind::Location => [
            "Stante Location added",
            "Stante Location renamed",
            "Stante Location deleted",
        ],
        ListKind::Expense => [
            "Expense Description added",
            "Expense Description changed",
            "Expense Description deleted",
        ],
    }
}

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
    let before = id.map(|id| look(&db, Thing::Entry(id)));
    let out = setup_lists::save(&db, kind, id, &name, &number);
    match &before {
        // A renamed shelf takes its items along: say how many.
        Some(b) if kind == ListKind::Location => {
            note(&db, &session, &out, "Stante Location renamed", |s| {
                format!("{} → {} · {} items", b.title, s.row.name, s.items)
            });
        }
        Some(b) => {
            let thing = Thing::Entry(id.unwrap_or_default());
            note_change(&db, &session, &out, names(kind)[1], b, thing);
        }
        None => note(&db, &session, &out, names(kind)[0], |s| s.row.name.clone()),
    }
    out
}

/// "+ Add new bank…" while taking a customer's check: every staff takes payments, so every staff may
/// add the bank. Only adds; changing or deleting one stays in Setup.
#[tauri::command]
pub async fn customer_bank_add(
    db: State<'_, Db>,
    session: State<'_, Session>,
    name: String,
) -> AppResult<Saved> {
    let out = setup_lists::save(&db, ListKind::BankCustomer, None, &name, "");
    note(&db, &session, &out, "Bank added", |r| r.row.name.clone());
    out
}

/// "+ Add new expense…" while filling in a voucher: every staff enters expenses, so every staff may add what
/// one is for. Only adds; changing or deleting one stays in Setup.
#[tauri::command]
pub async fn expense_description_add(
    db: State<'_, Db>,
    session: State<'_, Session>,
    name: String,
) -> AppResult<Saved> {
    let out = setup_lists::save(&db, ListKind::Expense, None, &name, "");
    note(&db, &session, &out, "Expense Description added", |r| {
        r.row.name.clone()
    });
    out
}

#[tauri::command]
pub async fn setup_list_hide(
    db: State<'_, Db>,
    session: State<'_, Session>,
    kind: ListKind,
    id: i64,
) -> AppResult<()> {
    let before = look(&db, Thing::Entry(id));
    let out = setup_lists::hide(&db, kind, id);
    note(&db, &session, &out, names(kind)[2], |()| {
        before.title.clone()
    });
    out
}
