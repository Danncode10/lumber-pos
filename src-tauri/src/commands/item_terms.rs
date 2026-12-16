//! An item's own terms prices (Other terms in the Qty box). Thin wrappers.

use super::auth::{Session, note};
use crate::db::Db;
use crate::db::item_terms::{self, ItemTerms};
use crate::domain::money::{Cents, pesos};
use crate::error::AppResult;
use tauri::State;

#[tauri::command]
pub async fn item_terms_list(db: State<'_, Db>, product_id: i64) -> AppResult<Vec<ItemTerms>> {
    item_terms::list(&db, product_id)
}

#[tauri::command]
pub async fn item_terms_save(
    db: State<'_, Db>,
    session: State<'_, Session>,
    product_id: i64,
    from: Option<i64>,
    days: i64,
    cents: Cents,
) -> AppResult<Vec<ItemTerms>> {
    let out = item_terms::save(&db, product_id, from, days, cents);
    note(&db, &session, &out, "Price changed", |_| {
        format!("item #{product_id} · {days} days · ₱{}", pesos(cents))
    });
    out
}

#[tauri::command]
pub async fn item_terms_remove(
    db: State<'_, Db>,
    session: State<'_, Session>,
    product_id: i64,
    days: i64,
) -> AppResult<Vec<ItemTerms>> {
    let out = item_terms::remove(&db, product_id, days);
    note(&db, &session, &out, "Price changed", |_| {
        format!("item #{product_id} · {days} days · removed")
    });
    out
}
