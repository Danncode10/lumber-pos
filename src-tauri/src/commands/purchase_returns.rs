//! Transaction → Purchase Return and Edit Delete Purchase Return. Thin wrappers.

use crate::db::Db;
use crate::db::purchase_returns::{self, PurchaseReturn, ReturnableDelivery};
use crate::domain::money::Cents;
use crate::domain::returns::ReturnInput;
use crate::error::AppResult;
use tauri::State;

#[tauri::command]
pub async fn purchase_return_invoice(
    db: State<'_, Db>,
    inv_ref: String,
) -> AppResult<ReturnableDelivery> {
    purchase_returns::invoice(&db, &inv_ref)
}

#[tauri::command]
pub async fn purchase_return_next_ref(db: State<'_, Db>) -> AppResult<String> {
    purchase_returns::next_ref(&db)
}

#[tauri::command]
pub async fn purchase_return_save(
    db: State<'_, Db>,
    input: ReturnInput,
) -> AppResult<PurchaseReturn> {
    purchase_returns::save(&db, &input)
}

#[tauri::command]
pub async fn purchase_return_find(db: State<'_, Db>, no: String) -> AppResult<PurchaseReturn> {
    purchase_returns::find(&db, &no)
}

#[tauri::command]
pub async fn purchase_return_line(
    db: State<'_, Db>,
    item_id: i64,
    qty: f64,
    price_cents: Cents,
) -> AppResult<PurchaseReturn> {
    purchase_returns::update_line(&db, item_id, qty, price_cents)
}

#[tauri::command]
pub async fn purchase_return_delete_line(
    db: State<'_, Db>,
    item_id: i64,
) -> AppResult<Option<PurchaseReturn>> {
    purchase_returns::delete_line(&db, item_id)
}

#[tauri::command]
pub async fn purchase_return_delete_all(db: State<'_, Db>, id: i64) -> AppResult<()> {
    purchase_returns::delete_all(&db, id)
}

#[tauri::command]
pub async fn purchase_return_header(
    db: State<'_, Db>,
    id: i64,
    at: i64,
    reason: String,
) -> AppResult<PurchaseReturn> {
    purchase_returns::update_head(&db, id, at, &reason)
}
