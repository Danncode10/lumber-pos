//! Price history commands. Thin wrappers over `db::prices`.

use crate::db::Db;
use crate::db::prices::{self, PriceHistory, SimilarItem};
use crate::error::AppResult;
use tauri::State;

/// Every price change of an item and the prices it was sold at.
#[tauri::command]
pub async fn price_history(db: State<'_, Db>, product_id: i64) -> AppResult<PriceHistory> {
    prices::history(&db, product_id)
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
