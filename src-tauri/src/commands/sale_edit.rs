//! Transaction → Edit/Delete Cust. Sales Entry. Thin wrappers.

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
    line_id: i64,
    qty: f64,
    price_cents: Cents,
) -> AppResult<EditInvoice> {
    sale_edit::update_line(&db, line_id, qty, price_cents)
}

#[tauri::command]
pub async fn sale_edit_delete_line(db: State<'_, Db>, line_id: i64) -> AppResult<EditInvoice> {
    sale_edit::delete_line(&db, line_id)
}

#[tauri::command]
pub async fn sale_edit_delete_all(db: State<'_, Db>, sale_id: i64) -> AppResult<String> {
    sale_edit::delete_invoice(&db, sale_id)
}

#[tauri::command]
pub async fn sale_edit_header(db: State<'_, Db>, input: HeaderInput) -> AppResult<EditInvoice> {
    sale_edit::update_header(&db, &input)
}
