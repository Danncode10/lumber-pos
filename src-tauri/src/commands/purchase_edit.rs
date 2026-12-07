//! Transaction → Edit/Delete Purchase. Thin wrappers.

use super::auth::{Session, note};
use crate::db::Db;
use crate::db::purchase_edit::{self, PurchaseHeader};
use crate::db::purchases::Purchase;
use crate::domain::money::Cents;
use crate::error::AppResult;
use tauri::State;

#[tauri::command]
pub async fn purchase_edit_find(db: State<'_, Db>, inv_ref: String) -> AppResult<Purchase> {
    purchase_edit::find(&db, &inv_ref)
}

#[tauri::command]
pub async fn purchase_edit_line(
    db: State<'_, Db>,
    session: State<'_, Session>,
    line_id: i64,
    qty: f64,
    cost_cents: Cents,
    freight_cents: Cents,
) -> AppResult<Purchase> {
    let out = purchase_edit::update_line(&db, line_id, qty, cost_cents, freight_cents);
    note(&db, &session, &out, "Purchase item changed", |p| {
        format!("INV REF NO {}", p.inv_ref)
    });
    out
}

#[tauri::command]
pub async fn purchase_edit_delete_line(
    db: State<'_, Db>,
    session: State<'_, Session>,
    line_id: i64,
) -> AppResult<Purchase> {
    let out = purchase_edit::delete_line(&db, line_id);
    note(&db, &session, &out, "Purchase item deleted", |p| {
        format!("INV REF NO {}", p.inv_ref)
    });
    out
}

#[tauri::command]
pub async fn purchase_edit_delete_all(
    db: State<'_, Db>,
    session: State<'_, Session>,
    purchase_id: i64,
) -> AppResult<String> {
    let out = purchase_edit::delete_all(&db, purchase_id);
    note(&db, &session, &out, "Purchase deleted", |r| {
        format!("INV REF NO {r}")
    });
    out
}

#[tauri::command]
pub async fn purchase_edit_header(db: State<'_, Db>, input: PurchaseHeader) -> AppResult<Purchase> {
    purchase_edit::update_header(&db, &input)
}
