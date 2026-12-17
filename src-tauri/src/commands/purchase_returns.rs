//! Transaction → Purchase Return and Edit Delete Purchase Return. Thin wrappers.

use super::auth::{Session, note, note_change};
use crate::db::Db;
use crate::db::activity::{Thing, look};
use crate::db::purchase_returns::{self, PurchaseReturn, PurchaseReturnPage, ReturnableDelivery};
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
    session: State<'_, Session>,
    input: ReturnInput,
) -> AppResult<PurchaseReturn> {
    let out = purchase_returns::save(&db, &input);
    note(&db, &session, &out, "Purchase Return saved", |r| {
        look(&db, Thing::PurchaseReturn(r.id)).added()
    });
    out
}

#[tauri::command]
pub async fn purchase_return_list(
    db: State<'_, Db>,
    query: String,
    offset: i64,
    limit: i64,
) -> AppResult<PurchaseReturnPage> {
    purchase_returns::list(&db, &query, offset, limit)
}

#[tauri::command]
pub async fn purchase_return_find(db: State<'_, Db>, no: String) -> AppResult<PurchaseReturn> {
    purchase_returns::find(&db, &no)
}

#[tauri::command]
pub async fn purchase_return_line(
    db: State<'_, Db>,
    session: State<'_, Session>,
    item_id: i64,
    qty: f64,
    price_cents: Cents,
) -> AppResult<PurchaseReturn> {
    let before = look(&db, Thing::PurchaseReturnLine(item_id));
    let out = purchase_returns::update_line(&db, item_id, qty, price_cents);
    note_change(
        &db,
        &session,
        &out,
        "Purchase Return item changed",
        &before,
        Thing::PurchaseReturnLine(item_id),
    );
    out
}

#[tauri::command]
pub async fn purchase_return_delete_line(
    db: State<'_, Db>,
    session: State<'_, Session>,
    item_id: i64,
) -> AppResult<Option<PurchaseReturn>> {
    let before = look(&db, Thing::PurchaseReturnLine(item_id));
    let out = purchase_returns::delete_line(&db, item_id);
    note(&db, &session, &out, "Purchase Return item deleted", |_| {
        before.gone()
    });
    out
}

#[tauri::command]
pub async fn purchase_return_delete_all(
    db: State<'_, Db>,
    session: State<'_, Session>,
    id: i64,
) -> AppResult<()> {
    let before = look(&db, Thing::PurchaseReturn(id));
    let out = purchase_returns::delete_all(&db, id);
    note(&db, &session, &out, "Purchase Return deleted", |_| {
        before.gone()
    });
    out
}

#[tauri::command]
pub async fn purchase_return_header(
    db: State<'_, Db>,
    session: State<'_, Session>,
    id: i64,
    at: i64,
    reason: String,
) -> AppResult<PurchaseReturn> {
    let before = look(&db, Thing::PurchaseReturn(id));
    let out = purchase_returns::update_head(&db, id, at, &reason);
    note_change(
        &db,
        &session,
        &out,
        "Purchase Return changed",
        &before,
        Thing::PurchaseReturn(id),
    );
    out
}
