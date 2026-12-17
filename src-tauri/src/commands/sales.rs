//! Selling and sales history commands. Thin wrappers over `db::sales`.

use super::auth::{Session, note_by, note_new_customer};
use crate::db::Db;
use crate::db::activity::{Thing, look, newest_customer};
use crate::db::sales::{self, CartLine, CheckoutInput, Quote, Sale, Summary};
use crate::db::users;
use crate::db::users::User;
use crate::domain::money::pesos;
use crate::domain::sale::Discount;
use crate::domain::users::Level;
use crate::error::AppError;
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
    input: CheckoutInput,
) -> AppResult<Sale> {
    checkout_as(&db, &session.require()?, input)
}

/// Save a sale for `user`, from the PC or a tablet (8.2): the same rules either way.
pub fn checkout_as(db: &Db, user: &User, mut input: CheckoutInput) -> AppResult<Sale> {
    // Encode by is whoever is logged on (8.1), never what the screen sends.
    // A cashier's override or discount needs an encoder or the admin (their supervisor log on, 8.1).
    let approved_by = if user.level == Level::Cashier && input.needs_supervisor() {
        let ok = input
            .supervisor
            .as_ref()
            .and_then(|a| users::log_on(db, &a.username, &a.password).ok())
            .filter(|s| s.level >= Level::Encoder);
        match ok {
            Some(s) => Some(s.username),
            None => {
                return Err(AppError::Denied(
                    "Override and discount need a supervisor: an encoder or the admin types their Username and \
                     Password."
                        .into(),
                ));
            }
        }
    } else {
        None
    };
    if let Some(inv) = input.invoice.as_mut() {
        inv.encoded_by = user.username.clone();
    }
    let newest = newest_customer(db);
    let out = sales::checkout(db, &input);
    note_new_customer(db, Some(user), &out, newest);
    if let Some(by) = approved_by {
        note_by(db, Some(user), &out, "Override / discount approved", |s| {
            format!("{} · approved by {by}", s.inv_ref)
        });
    }
    note_by(db, Some(user), &out, "Sale saved", |s| {
        let text = format!(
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
        );
        look(db, Thing::Sale(s.id)).added().saying(text)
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

/// Monitoring → View Customer Sales Entry: sale lines of a Trandate range, with the totals. View Customer
/// Sales-Agent (8.4) also sends a SALES AGENT or an ENCODER.
#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub async fn sales_entries(
    db: State<'_, Db>,
    from_ms: i64,
    to_ms: i64,
    tz_offset_min: i32,
    by_description: bool,
    offset: usize,
    limit: usize,
    agent: Option<String>,
    encoder: Option<String>,
) -> AppResult<sales::EntryPage> {
    let who = sales::Who {
        agent: agent.unwrap_or_default(),
        encoder: encoder.unwrap_or_default(),
    };
    sales::entries(
        &db,
        from_ms,
        to_ms,
        tz_offset_min,
        by_description,
        &who,
        offset,
        limit,
    )
}

/// View Customer Sales-Agent and Edit Delete Sales Entry (8.4): the SALES AGENT and ENCODER names to pick from.
#[tauri::command]
pub async fn sales_people(db: State<'_, Db>) -> AppResult<sales::People> {
    sales::people(&db)
}
