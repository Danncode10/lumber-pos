//! Transaction → Payment Adjustment ▸ Customer / Supplier. Thin wrappers.

use super::auth::{Session, note, note_change};
use crate::db::Db;
use crate::db::activity::{Thing, look};
use crate::db::adjustments::{self, Adjustment, AdjustmentPage};
use crate::domain::adjustments::AdjustmentInput;
use crate::domain::parties::Party;
use crate::error::AppResult;
use tauri::State;

#[tauri::command]
pub async fn adjustment_save(
    db: State<'_, Db>,
    session: State<'_, Session>,
    input: AdjustmentInput,
) -> AppResult<Adjustment> {
    let out = adjustments::save(&db, &input);
    note(&db, &session, &out, "Adjustment added", |r| {
        look(&db, Thing::Adjustment(r.id)).added()
    });
    out
}

#[tauri::command]
pub async fn adjustments_list(
    db: State<'_, Db>,
    party: Party,
    query: String,
    offset: i64,
    limit: i64,
) -> AppResult<AdjustmentPage> {
    adjustments::list(&db, party, &query, offset, limit)
}

#[tauri::command]
pub async fn adjustment_update(
    db: State<'_, Db>,
    session: State<'_, Session>,
    id: i64,
    input: AdjustmentInput,
) -> AppResult<Adjustment> {
    let before = look(&db, Thing::Adjustment(id));
    let out = adjustments::update(&db, id, &input);
    note_change(
        &db,
        &session,
        &out,
        "Adjustment changed",
        &before,
        Thing::Adjustment(id),
    );
    out
}

#[tauri::command]
pub async fn adjustment_delete(
    db: State<'_, Db>,
    session: State<'_, Session>,
    party: Party,
    id: i64,
) -> AppResult<()> {
    let before = look(&db, Thing::Adjustment(id));
    let out = adjustments::delete(&db, party, id);
    note(&db, &session, &out, "Adjustment deleted", |_| before.gone());
    out
}
