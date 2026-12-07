//! Transaction → Edit/Delete Cust. Sales Entry. Thin wrappers.

use super::auth::{Session, note};
use crate::db::Db;
use crate::db::sale_edit::{self, EditInvoice, HeaderInput};
use crate::domain::money::Cents;
use crate::error::AppResult;
use tauri::State;

#[tauri::command]
pub async fn sale_edit_find(db: State<'_, Db>, inv_ref: String) -> AppResult<EditInvoice> {
    sale_edit::find(&db, &inv_ref)
}

#[tauri::command]
pub async fn sale_edit_line(
    db: State<'_, Db>,
    session: State<'_, Session>,
    line_id: i64,
    qty: f64,
    price_cents: Cents,
) -> AppResult<EditInvoice> {
    let out = sale_edit::update_line(&db, line_id, qty, price_cents);
    note(&db, &session, &out, "Invoice item changed", |r| {
        format!("INV REF NO {}", r.inv_ref)
    });
    out
}

#[tauri::command]
pub async fn sale_edit_delete_line(
    db: State<'_, Db>,
    session: State<'_, Session>,
    line_id: i64,
) -> AppResult<EditInvoice> {
    let out = sale_edit::delete_line(&db, line_id);
    note(&db, &session, &out, "Invoice item deleted", |r| {
        format!("INV REF NO {}", r.inv_ref)
    });
    out
}

#[tauri::command]
pub async fn sale_edit_delete_all(
    db: State<'_, Db>,
    session: State<'_, Session>,
    sale_id: i64,
) -> AppResult<String> {
    let out = sale_edit::delete_invoice(&db, sale_id);
    note(&db, &session, &out, "Invoice deleted", |r| {
        format!("INV REF NO {r}")
    });
    out
}

#[tauri::command]
pub async fn sale_edit_header(
    db: State<'_, Db>,
    session: State<'_, Session>,
    input: HeaderInput,
) -> AppResult<EditInvoice> {
    let out = sale_edit::update_header(&db, &input);
    note(&db, &session, &out, "Invoice changed", |r| {
        format!("INV REF NO {}", r.inv_ref)
    });
    out
}

/// SALES AGENT (8.4): who brought the sale, for the whole invoice (blank clears it).
#[tauri::command]
pub async fn sale_set_agent(
    db: State<'_, Db>,
    session: State<'_, Session>,
    sale_id: i64,
    agent: String,
) -> AppResult<EditInvoice> {
    let out = sale_edit::set_agent(&db, sale_id, &agent);
    note(&db, &session, &out, "Sales agent set", |r| {
        format!(
            "INV REF NO {} · {}",
            r.inv_ref,
            if r.agent.is_empty() {
                "(none)"
            } else {
                &r.agent
            }
        )
    });
    out
}
