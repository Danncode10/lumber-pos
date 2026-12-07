//! Selling and sales history commands. Thin wrappers over `db::sales`.

use super::auth::{Session, note};
use crate::db::Db;
use crate::db::sales::{self, CartLine, CheckoutInput, Quote, Sale, Summary};
use crate::domain::money::pesos;
use crate::domain::sale::Discount;
use crate::error::AppResult;
use tauri::State;

#[tauri::command]
pub async fn cart_quote(
    db: State<'_, Db>,
    lines: Vec<CartLine>,
    discount: Discount,
    with_vat: bool,
    discount_below_cost_ok: Option<bool>,
    prices_at: Option<i64>,
) -> AppResult<Quote> {
    sales::quote_at(
        &db,
        &lines,
        discount,
        discount_below_cost_ok.unwrap_or(false),
        with_vat,
        prices_at,
    )
}

/// Whether the next sale starts with VAT (same as the last completed sale).
#[tauri::command]
pub async fn sale_vat_default(db: State<'_, Db>) -> AppResult<bool> {
    sales::last_with_vat(&db)
}

#[tauri::command]
pub async fn sale_checkout(
    db: State<'_, Db>,
    session: State<'_, Session>,
    mut input: CheckoutInput,
) -> AppResult<Sale> {
    // Encode by is whoever is logged on (8.1), never what the screen sends.
    let user = session.require()?;
    if let Some(inv) = input.invoice.as_mut() {
        inv.encoded_by = user.username;
    }
    let out = sales::checkout(&db, &input);
    note(&db, &session, &out, "Sale saved", |s| {
        format!(
            "{} {} · {} · ₱{}",
            if s.inv_ref.is_empty() {
                "Slip"
            } else {
                "INV REF NO"
            },
            if s.inv_ref.is_empty() {
                &s.receipt_no
            } else {
                &s.inv_ref
            },
            s.customer,
            pesos(s.totals.total_cents)
        )
    });
    out
}

#[tauri::command]
pub async fn sale_get(db: State<'_, Db>, id: i64) -> AppResult<Sale> {
    sales::get(&db, id)
}

#[tauri::command]
pub async fn sales_list(
    db: State<'_, Db>,
    from_ms: i64,
    to_ms: i64,
    offset: i64,
    limit: i64,
) -> AppResult<sales::SalePage> {
    sales::page(&db, from_ms, to_ms, offset, limit)
}

#[tauri::command]
pub async fn sales_summary(db: State<'_, Db>, from_ms: i64, to_ms: i64) -> AppResult<Summary> {
    sales::summary(&db, from_ms, to_ms)
}

/// Monitoring → View Customer Sales Entry: sale lines of a Trandate range, with the totals.
#[tauri::command]
pub async fn sales_entries(
    db: State<'_, Db>,
    from_ms: i64,
    to_ms: i64,
    tz_offset_min: i32,
    by_description: bool,
    offset: usize,
    limit: usize,
) -> AppResult<sales::EntryPage> {
    sales::entries(
        &db,
        from_ms,
        to_ms,
        tz_offset_min,
        by_description,
        offset,
        limit,
    )
}
