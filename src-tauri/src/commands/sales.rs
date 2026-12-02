//! Selling and sales history commands. Thin wrappers over `db::sales`.

use crate::db::Db;
use crate::db::sales::{self, CartLine, CheckoutInput, Quote, Sale, Summary};
use crate::domain::sale::Discount;
use crate::error::AppResult;
use tauri::State;

#[tauri::command]
pub async fn cart_quote(
    db: State<'_, Db>,
    lines: Vec<CartLine>,
    discount: Discount,
) -> AppResult<Quote> {
    sales::quote(&db, &lines, discount)
}

#[tauri::command]
pub async fn sale_checkout(db: State<'_, Db>, input: CheckoutInput) -> AppResult<Sale> {
    sales::checkout(&db, &input)
}

#[tauri::command]
pub async fn sale_get(db: State<'_, Db>, id: i64) -> AppResult<Sale> {
    sales::get(&db, id)
}

#[tauri::command]
pub async fn sales_list(db: State<'_, Db>, from_ms: i64, to_ms: i64) -> AppResult<Vec<Sale>> {
    sales::list(&db, from_ms, to_ms)
}

#[tauri::command]
pub async fn sales_summary(db: State<'_, Db>, from_ms: i64, to_ms: i64) -> AppResult<Summary> {
    sales::summary(&db, from_ms, to_ms)
}
