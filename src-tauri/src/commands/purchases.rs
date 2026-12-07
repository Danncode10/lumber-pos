//! Transaction → Purchase Entry (Product Delivery Entry). Thin wrappers.

use crate::db::Db;
use crate::db::purchases::{self, Purchase};
use crate::domain::purchase::PurchaseInput;
use crate::error::AppResult;
use tauri::State;

#[tauri::command]
pub async fn purchase_save(db: State<'_, Db>, input: PurchaseInput) -> AppResult<Purchase> {
    purchases::save(&db, &input)
}

#[tauri::command]
pub async fn purchase_ref_used(db: State<'_, Db>, inv_ref: String) -> AppResult<bool> {
    purchases::ref_used(&db, &inv_ref)
}
