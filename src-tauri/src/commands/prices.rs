//! Price history commands. Thin wrappers over `db::prices`.

use super::auth::{Session, note_change_by};
use crate::db::Db;
use crate::db::activity::{Thing, look};
use crate::db::prices::{self, DatedPrices, PriceHistory, SimilarItem};
use crate::db::users::User;
use crate::domain::money::Cents;
use crate::domain::prices::PriceField;
use crate::error::AppResult;
use tauri::State;

/// Every price change of an item and the prices it was sold at.
#[tauri::command]
pub async fn price_history(db: State<'_, Db>, product_id: i64) -> AppResult<PriceHistory> {
    prices::history(&db, product_id)
}

/// The prices of these items on an earlier day (Customer Sales Entry with an earlier Date).
#[tauri::command]
pub async fn products_prices_at(
    db: State<'_, Db>,
    product_ids: Vec<i64>,
    at_ms: i64,
) -> AppResult<Vec<DatedPrices>> {
    prices::dated(&db, &product_ids, at_ms)
}

/// Change one price of an item from Customer Sales Entry's price list (asked to confirm first).
#[tauri::command]
pub async fn product_set_price(
    db: State<'_, Db>,
    session: State<'_, Session>,
    product_id: i64,
    field: PriceField,
    cents: Cents,
) -> AppResult<()> {
    product_set_price_as(&db, &session.require()?, product_id, field, cents)
}

/// [`product_set_price`] for `user` (the PC's staff or a tablet's).
pub fn product_set_price_as(
    db: &Db,
    user: &User,
    product_id: i64,
    field: PriceField,
    cents: Cents,
) -> AppResult<()> {
    let before = look(db, Thing::Item(product_id));
    let out = prices::set_one(
        db,
        product_id,
        field,
        cents,
        "Customer Sales Entry (price list)",
    );
    note_change_by(
        db,
        Some(user),
        &out,
        "Price changed",
        &before,
        Thing::Item(product_id),
    );
    out
}

/// Items whose description looks like `name` (Product Entry's "same item?" hint).
#[tauri::command]
pub async fn products_similar(
    db: State<'_, Db>,
    name: String,
    except_id: Option<i64>,
) -> AppResult<Vec<SimilarItem>> {
    prices::similar(&db, &name, except_id)
}
