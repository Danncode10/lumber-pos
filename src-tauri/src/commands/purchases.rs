//! Transaction → Purchase Entry (Product Delivery Entry). Thin wrappers.

use super::auth::Session;
use crate::db::Db;
use crate::db::purchases::{self, Purchase};
use crate::domain::purchase::PurchaseInput;
use crate::error::AppResult;
use tauri::State;

#[tauri::command]
pub async fn purchase_save(
    db: State<'_, Db>,
    session: State<'_, Session>,
    mut input: PurchaseInput,
) -> AppResult<Purchase> {
    // Encode by is whoever is logged on (8.1).
    input.encoded_by = session.require()?.username;
    purchases::save(&db, &input)
}

#[tauri::command]
pub async fn purchase_ref_used(db: State<'_, Db>, inv_ref: String) -> AppResult<bool> {
    purchases::ref_used(&db, &inv_ref)
}
