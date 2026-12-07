//! Transaction → Payment Adjustment ▸ Customer / Supplier. Thin wrappers.

use super::auth::{Session, note};
use crate::db::Db;
use crate::db::adjustments::{self, Adjustment, AdjustmentPage};
use crate::domain::adjustments::AdjustmentInput;
use crate::domain::parties::Party;
use crate::error::AppResult;
use tauri::State;

#[tauri::command]
pub async fn adjustment_save(db: State<'_, Db>, input: AdjustmentInput) -> AppResult<Adjustment> {
    adjustments::save(&db, &input)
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
    let out = adjustments::update(&db, id, &input);
    note(&db, &session, &out, "Adjustment changed", |_| {
        format!("#{id}")
    });
    out
}

#[tauri::command]
pub async fn adjustment_delete(
    db: State<'_, Db>,
    session: State<'_, Session>,
    party: Party,
    id: i64,
) -> AppResult<()> {
    let out = adjustments::delete(&db, party, id);
    note(&db, &session, &out, "Adjustment deleted", |_| {
        format!("{party:?} #{id}")
    });
    out
}
