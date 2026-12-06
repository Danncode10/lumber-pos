//! Products and stock commands. Thin wrappers over `db::products`.

use crate::db::Db;
use crate::db::categories;
use crate::db::products::{self, Product, ProductPage, StockReason};
use crate::domain::lumber::{self, LumberQuote, LumberSpec};
use crate::domain::products::{
    PriceSplit, ProductInput, ProductQuery, UNITS, price_split, shelf_spec,
};
use crate::error::AppResult;
use tauri::State;

#[tauri::command]
pub async fn products_list(db: State<'_, Db>, filter: ProductQuery) -> AppResult<ProductPage> {
    products::page(&db, &filter)
}

#[tauri::command]
pub async fn products_low_stock(db: State<'_, Db>) -> AppResult<products::LowStock> {
    products::low_stock(&db)
}

/// Stante Locations in use, for the product form's suggestions.
#[tauri::command]
pub async fn product_locations(db: State<'_, Db>) -> AppResult<Vec<String>> {
    products::locations(&db)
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
pub async fn lumber_quote(spec: LumberSpec, includes_vat: Option<bool>) -> AppResult<LumberQuote> {
    lumber::quote(&shelf_spec(spec, includes_vat.unwrap_or(true)))
}

/// The product form's price preview: what the customer pays and the VAT inside.
#[tauri::command]
pub async fn price_preview(cents: i64, includes_vat: bool) -> AppResult<PriceSplit> {
    price_split(cents, includes_vat)
}

#[tauri::command]
pub async fn units_list() -> Vec<(&'static str, bool)> {
    UNITS.to_vec()
}

#[tauri::command]
pub async fn product_suggest_sku(db: State<'_, Db>, category: String) -> AppResult<String> {
    products::suggest_sku(&db, &category)
}

#[tauri::command]
pub async fn categories_list(db: State<'_, Db>) -> AppResult<Vec<String>> {
    categories::list(&db)
}

/// Categories with products on sale, and how many (Sell screen buttons).
#[tauri::command]
pub async fn categories_in_use(db: State<'_, Db>) -> AppResult<Vec<categories::CategoryCount>> {
    categories::in_use(&db)
}

#[tauri::command]
pub async fn category_add(db: State<'_, Db>, name: String) -> AppResult<String> {
    categories::add(&db, &name)
}
