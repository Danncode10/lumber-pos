//! Products and stock commands. Thin wrappers over `db::products`.

use super::auth::{Session, note, note_by};
use crate::db::Db;
use crate::db::activity::{Thing, look};
use crate::db::categories;
use crate::db::products::{self, Product, ProductPage, StockReason};
use crate::db::users::User;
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
pub async fn product_save(
    db: State<'_, Db>,
    session: State<'_, Session>,
    input: ProductInput,
) -> AppResult<Product> {
    product_save_as(&db, &session.require()?, input)
}

/// Add or change an item for `user` (the PC's staff or a tablet's), with its Activity Log line.
pub fn product_save_as(db: &Db, user: &User, input: ProductInput) -> AppResult<Product> {
    let before = input.id.map(|id| look(db, Thing::Item(id)));
    let out = products::save_by(db, &input, &user.username);
    match (&before, input.id) {
        (Some(b), Some(id)) => {
            if out.is_ok()
                && let Some(said) = b.changed(&look(db, Thing::Item(id)))
            {
                note_by(db, Some(user), &out, "Item changed", |_| said);
            }
        }
        _ => note_by(db, Some(user), &out, "Item added", |p: &Product| {
            look(db, Thing::Item(p.id)).added()
        }),
    }
    out
}

#[tauri::command]
pub async fn product_set_active(
    db: State<'_, Db>,
    session: State<'_, Session>,
    id: i64,
    active: bool,
) -> AppResult<Product> {
    let out = products::set_active(&db, id, active);
    note(
        &db,
        &session,
        &out,
        if active {
            "Item brought back"
        } else {
            "Item deleted (hidden)"
        },
        |p| {
            let now = look(&db, Thing::Item(id));
            let said = if active { now.added() } else { now.gone() };
            said.saying(format!("{} {}", p.sku, p.name))
        },
    );
    out
}

/// Delete a hidden, never used item for good (one added by mistake).
#[tauri::command]
pub async fn product_delete_forever(
    db: State<'_, Db>,
    session: State<'_, Session>,
    id: i64,
) -> AppResult<Product> {
    let before = look(&db, Thing::Item(id));
    let out = products::delete_forever(&db, id);
    note(&db, &session, &out, "Item deleted forever", |p| {
        before.gone().saying(format!("{} {}", p.sku, p.name))
    });
    out
}

#[tauri::command]
pub async fn stock_change(
    db: State<'_, Db>,
    session: State<'_, Session>,
    id: i64,
    reason: StockReason,
    qty: f64,
    note: String,
) -> AppResult<Product> {
    stock_change_as(&db, &session.require()?, id, reason, qty, &note)
}

/// Change an item's stock for `user`, from the PC or a tablet (the cashier counts on a tablet, owner 2026-12-18).
pub fn stock_change_as(
    db: &Db,
    user: &User,
    id: i64,
    reason: StockReason,
    qty: f64,
    note: &str,
) -> AppResult<Product> {
    let before = look(db, Thing::Item(id));
    let out = products::change_stock_by(db, id, reason, qty, note, &user.username);
    note_by(db, Some(user), &out, "Stock changed", |p: &Product| {
        let now = look(db, Thing::Item(id));
        let (old, new) = (before.field("Stock on Hand"), now.field("Stock on Hand"));
        let why = if note.is_empty() {
            String::new()
        } else {
            format!(" · {note}")
        };
        let text = format!("{} {} · Stock on Hand {old} → {new}{why}", p.sku, p.name);
        before.changed(&now).unwrap_or_default().saying(text)
    });
    out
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
pub async fn category_add(
    db: State<'_, Db>,
    session: State<'_, Session>,
    name: String,
) -> AppResult<String> {
    let out = categories::add(&db, &name);
    note(&db, &session, &out, "Category added", |r| r.clone());
    out
}

/// Setup Location → the pencil on a Category: its items follow.
#[tauri::command]
pub async fn category_rename(
    db: State<'_, Db>,
    session: State<'_, Session>,
    old: String,
    name: String,
) -> AppResult<categories::Renamed> {
    let out = categories::rename(&db, &old, &name);
    note(&db, &session, &out, "Category renamed", |r| {
        format!("{old} → {} · {} items", r.name, r.items)
    });
    out
}

#[tauri::command]
pub async fn category_remove(
    db: State<'_, Db>,
    session: State<'_, Session>,
    name: String,
) -> AppResult<()> {
    let out = categories::remove(&db, &name);
    note(&db, &session, &out, "Category deleted", |()| name.clone());
    out
}
