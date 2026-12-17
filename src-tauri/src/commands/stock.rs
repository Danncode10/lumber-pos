//! Stock Movement commands. Thin wrappers over `db::stock`.

use super::auth::{Session, note};
use super::reports::save_to_downloads;
use crate::db::Db;
use crate::db::activity::{Thing, look};
use crate::db::stock::{self, StockLedger};
use crate::domain::stock::{csv, csv_file_name};
use crate::error::AppResult;
use tauri::{AppHandle, State};

/// One item's Stock Movement from `from_ms` (inclusive) to `to_ms` (exclusive).
#[tauri::command]
pub async fn stock_ledger(
    db: State<'_, Db>,
    product_id: i64,
    from_ms: i64,
    to_ms: i64,
) -> AppResult<StockLedger> {
    stock::item_ledger(&db, product_id, from_ms, to_ms)
}

/// Save the ledger as a CSV in Downloads and return where it went.
#[tauri::command]
pub async fn stock_ledger_export(
    app: AppHandle,
    db: State<'_, Db>,
    product_id: i64,
    from_ms: i64,
    to_ms: i64,
    tz_offset_min: i32,
) -> AppResult<String> {
    let l = stock::item_ledger_full(&db, product_id, from_ms, to_ms)?;
    save_to_downloads(
        &app,
        &csv_file_name(&l.item.sku),
        &csv(&l.rows, tz_offset_min),
    )
}

/// Settings → Stock on Hand check: items whose stored stock differed from their history.
#[tauri::command]
pub async fn stock_check_list(
    db: State<'_, Db>,
    offset: i64,
    limit: i64,
) -> AppResult<crate::db::stock_check::CheckPage> {
    crate::db::stock_check::list(&db, offset, limit)
}

/// Settings → Stock on Hand check: keep their figure, or use the history's.
#[tauri::command]
pub async fn stock_check_decide(
    db: State<'_, Db>,
    session: State<'_, Session>,
    move_id: i64,
    use_history: bool,
) -> AppResult<()> {
    let before = look(&db, Thing::StockCheck(move_id));
    let out = crate::db::stock_check::decide(&db, move_id, use_history);
    note(&db, &session, &out, "Stock on Hand check decided", |()| {
        let now = look(&db, Thing::StockCheck(move_id));
        before
            .changed(&now)
            .unwrap_or_else(|| format!("{} · kept", before.text()).into())
    });
    out
}
