//! Products and stock commands. Thin wrappers over `db::products` / `db::sample`.

use crate::db::products::{self, Product, StockReason};
use crate::db::{Db, sample};
use crate::domain::lumber::{self, LumberQuote, LumberSpec};
use crate::domain::products::{ProductInput, UNITS};
use crate::error::AppResult;
use tauri::State;

#[tauri::command]
pub async fn products_list(
    db: State<'_, Db>,
    query: String,
    include_inactive: bool,
) -> AppResult<Vec<Product>> {
    products::list(&db, &query, include_inactive)
}

#[tauri::command]
pub async fn products_low_stock(db: State<'_, Db>) -> AppResult<Vec<Product>> {
    products::low_stock(&db)
}

#[tauri::command]
pub async fn product_save(db: State<'_, Db>, input: ProductInput) -> AppResult<Product> {
    products::save(&db, &input)
}

#[tauri::command]
pub async fn product_set_active(db: State<'_, Db>, id: i64, active: bool) -> AppResult<Product> {
    products::set_active(&db, id, active)
}

#[tauri::command]
pub async fn stock_change(
    db: State<'_, Db>,
    id: i64,
    reason: StockReason,
    qty: f64,
    note: String,
) -> AppResult<Product> {
    products::change_stock(&db, id, reason, qty, &note)
}

#[tauri::command]
pub async fn lumber_quote(spec: LumberSpec) -> AppResult<LumberQuote> {
    lumber::quote(&spec)
}

#[tauri::command]
pub async fn units_list() -> Vec<(&'static str, bool)> {
    UNITS.to_vec()
}

#[tauri::command]
pub async fn catalog_load_sample(db: State<'_, Db>) -> AppResult<usize> {
    sample::load(&db)
}
