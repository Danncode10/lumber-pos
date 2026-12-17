//! Transaction → Edit/Delete Cust. Sales Entry. Thin wrappers.

use super::auth::{Session, note, note_change, note_new_customer};
use crate::db::Db;
use crate::db::activity::{Thing, look, newest_customer};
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
    let before = look(&db, Thing::SaleLine(line_id));
    let out = sale_edit::update_line(&db, line_id, qty, price_cents);
    note_change(
        &db,
        &session,
        &out,
        "Invoice item changed",
        &before,
        Thing::SaleLine(line_id),
    );
    out
}

#[tauri::command]
pub async fn sale_edit_delete_line(
    db: State<'_, Db>,
    session: State<'_, Session>,
    line_id: i64,
) -> AppResult<EditInvoice> {
    let before = look(&db, Thing::SaleLine(line_id));
    let out = sale_edit::delete_line(&db, line_id);
    note(&db, &session, &out, "Invoice item deleted", |_| {
        before.gone()
    });
    out
}

#[tauri::command]
pub async fn sale_edit_delete_all(
    db: State<'_, Db>,
    session: State<'_, Session>,
    sale_id: i64,
) -> AppResult<String> {
    let before = look(&db, Thing::Sale(sale_id));
    let out = sale_edit::delete_invoice(&db, sale_id);
    note(&db, &session, &out, "Invoice deleted", |_| before.gone());
    out
}

#[tauri::command]
pub async fn sale_edit_header(
    db: State<'_, Db>,
    session: State<'_, Session>,
    input: HeaderInput,
) -> AppResult<EditInvoice> {
    let before = look(&db, Thing::Sale(input.sale_id));
    let newest = newest_customer(&db);
    let out = sale_edit::update_header(&db, &input);
    note_new_customer(&db, session.user().as_ref(), &out, newest);
    note_change(
        &db,
        &session,
        &out,
        "Invoice changed",
        &before,
        Thing::Sale(input.sale_id),
    );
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
    let before = look(&db, Thing::Sale(sale_id));
    let out = sale_edit::set_agent(&db, sale_id, &agent);
    note_change(
        &db,
        &session,
        &out,
        "Sales agent set",
        &before,
        Thing::Sale(sale_id),
    );
    out
}
