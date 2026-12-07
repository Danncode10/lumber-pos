//! Utility → Post Customer / Supplier Balance. Thin wrappers over `db::balances`.

use super::auth::{Session, note};
use crate::db::Db;
use crate::db::balances::{self, BalanceEntry, BalancePage};
use crate::domain::parties::Party;
use crate::error::AppResult;
use tauri::State;

/// The customers (or suppliers) with their beginning balance, a page at a time.
#[tauri::command]
pub async fn balances_page(
    db: State<'_, Db>,
    party: Party,
    query: String,
    offset: i64,
    limit: i64,
) -> AppResult<BalancePage> {
    balances::page(&db, party, &query, offset, limit)
}

/// Post Beg. Balance: every line in one go, dated `as_of_ms`.
#[tauri::command]
pub async fn balances_post(
    db: State<'_, Db>,
    session: State<'_, Session>,
    party: Party,
    as_of_ms: i64,
    entries: Vec<BalanceEntry>,
) -> AppResult<usize> {
    let out = balances::post_many(&db, party, as_of_ms, &entries);
    note(&db, &session, &out, "Beg. Balance posted", |n| {
        format!("{party:?} · {n} accounts")
    });
    out
}
