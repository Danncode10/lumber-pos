//! Transaction → Payment Adjustment ▸ Customer / Supplier. Thin wrappers.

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
    id: i64,
    input: AdjustmentInput,
) -> AppResult<Adjustment> {
    adjustments::update(&db, id, &input)
}

#[tauri::command]
pub async fn adjustment_delete(db: State<'_, Db>, party: Party, id: i64) -> AppResult<()> {
    adjustments::delete(&db, party, id)
}
