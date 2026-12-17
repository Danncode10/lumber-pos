//! An item's own terms prices (Other terms in the Qty box). Thin wrappers.

use super::auth::{Session, note, note_change};
use crate::db::Db;
use crate::db::activity::{Thing, look};
use crate::db::item_terms::{self, ItemTerms};
use crate::domain::money::Cents;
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
    let thing = Thing::Terms(product_id, days);
    let before = look(&db, thing);
    let moved = from
        .filter(|f| *f != days)
        .map(|f| look(&db, Thing::Terms(product_id, f)));
    let out = item_terms::save(&db, product_id, from, days, cents);
    note_change(&db, &session, &out, "Price changed", &before, thing);
    // Other days typed for it: the old days are gone.
    if let Some(old) = moved {
        note(&db, &session, &out, "Price changed", |_| {
            old.gone().saying(format!("{} · removed", old.text()))
        });
    }
    out
}

#[tauri::command]
pub async fn item_terms_remove(
    db: State<'_, Db>,
    session: State<'_, Session>,
    product_id: i64,
    days: i64,
) -> AppResult<Vec<ItemTerms>> {
    let before = look(&db, Thing::Terms(product_id, days));
    let out = item_terms::remove(&db, product_id, days);
    note(&db, &session, &out, "Price changed", |_| {
        before.gone().saying(format!("{} · removed", before.text()))
    });
    out
}
