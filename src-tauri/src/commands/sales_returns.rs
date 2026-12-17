//! Transaction → Sales Return and Edit Delete Sales Return. Thin wrappers.

use super::auth::{Session, note, note_change};
use crate::db::Db;
use crate::db::activity::{Thing, look};
use crate::db::sales_returns::{self, ReturnableInvoice, SalesReturn, SalesReturnPage};
use crate::domain::money::Cents;
use crate::domain::returns::ReturnInput;
use crate::error::AppResult;
use tauri::State;

#[tauri::command]
pub async fn sales_return_invoice(
    db: State<'_, Db>,
    inv_ref: String,
) -> AppResult<ReturnableInvoice> {
    sales_returns::invoice(&db, &inv_ref)
}

#[tauri::command]
pub async fn sales_return_next_ref(db: State<'_, Db>) -> AppResult<String> {
    sales_returns::next_ref(&db)
}

#[tauri::command]
pub async fn sales_return_save(
    db: State<'_, Db>,
    session: State<'_, Session>,
    input: ReturnInput,
) -> AppResult<SalesReturn> {
    let out = sales_returns::save(&db, &input);
    note(&db, &session, &out, "Sales Return saved", |r| {
        look(&db, Thing::SalesReturn(r.id)).added()
    });
    out
}

#[tauri::command]
pub async fn sales_return_list(
    db: State<'_, Db>,
    query: String,
    offset: i64,
    limit: i64,
) -> AppResult<SalesReturnPage> {
    sales_returns::list(&db, &query, offset, limit)
}

#[tauri::command]
pub async fn sales_return_find(db: State<'_, Db>, no: String) -> AppResult<SalesReturn> {
    sales_returns::find(&db, &no)
}

#[tauri::command]
pub async fn sales_return_line(
    db: State<'_, Db>,
    session: State<'_, Session>,
    item_id: i64,
    qty: f64,
    price_cents: Cents,
) -> AppResult<SalesReturn> {
    let before = look(&db, Thing::SalesReturnLine(item_id));
    let out = sales_returns::update_line(&db, item_id, qty, price_cents);
    note_change(
        &db,
        &session,
        &out,
        "Sales Return item changed",
        &before,
        Thing::SalesReturnLine(item_id),
    );
    out
}

#[tauri::command]
pub async fn sales_return_delete_line(
    db: State<'_, Db>,
    session: State<'_, Session>,
    item_id: i64,
) -> AppResult<Option<SalesReturn>> {
    let before = look(&db, Thing::SalesReturnLine(item_id));
    let out = sales_returns::delete_line(&db, item_id);
    note(&db, &session, &out, "Sales Return item deleted", |_| {
        before.gone()
    });
    out
}

#[tauri::command]
pub async fn sales_return_delete_all(
    db: State<'_, Db>,
    session: State<'_, Session>,
    id: i64,
) -> AppResult<()> {
    let before = look(&db, Thing::SalesReturn(id));
    let out = sales_returns::delete_all(&db, id);
    note(&db, &session, &out, "Sales Return deleted", |_| {
        before.gone()
    });
    out
}

#[tauri::command]
pub async fn sales_return_header(
    db: State<'_, Db>,
    session: State<'_, Session>,
    id: i64,
    at: i64,
    reason: String,
) -> AppResult<SalesReturn> {
    let before = look(&db, Thing::SalesReturn(id));
    let out = sales_returns::update_head(&db, id, at, &reason);
    note_change(
        &db,
        &session,
        &out,
        "Sales Return changed",
        &before,
        Thing::SalesReturn(id),
    );
    out
}
