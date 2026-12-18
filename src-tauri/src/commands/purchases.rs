//! Transaction → Purchase Entry (Product Delivery Entry). Thin wrappers.

use super::auth::{Session, note_by};
use crate::db::Db;
use crate::db::activity::{Thing, look};
use crate::db::purchases::{self, Purchase};
use crate::db::users::User;
use crate::domain::money::pesos;
use crate::domain::purchase::PurchaseInput;
use crate::error::AppResult;
use tauri::State;

#[tauri::command]
pub async fn purchase_save(
    db: State<'_, Db>,
    session: State<'_, Session>,
    input: PurchaseInput,
) -> AppResult<Purchase> {
    purchase_save_as(&db, &session.require()?, input)
}

/// Save a delivery for `user`, from the PC or a tablet (a cashier logs stock from a supplier, owner 2026-12-18).
pub fn purchase_save_as(db: &Db, user: &User, mut input: PurchaseInput) -> AppResult<Purchase> {
    // Encode by is whoever is logged on (8.1).
    input.encoded_by = user.username.clone();
    let items: Vec<_> = input
        .lines
        .iter()
        .map(|l| (l.product_id, look(db, Thing::Item(l.product_id))))
        .collect();
    let out = purchases::save(db, &input);
    note_by(db, Some(user), &out, "Delivery saved", |p| {
        let text = format!(
            "INV REF NO {} · {} · {} items · ₱{}",
            p.inv_ref,
            p.supplier,
            p.items.len(),
            pesos(p.total_cents)
        );
        look(db, Thing::Purchase(p.id)).added().saying(text)
    });
    // A new Selling Price on the delivery is a price change like any other.
    for (id, before) in items {
        let now = look(db, Thing::Item(id));
        let (old, new) = (before.field("Cash Price"), now.field("Cash Price"));
        if old != new {
            note_by(db, Some(user), &out, "Price changed", |p| {
                let text = format!(
                    "{} · Cash Price {old} → {new} · delivery {}",
                    now.title, p.inv_ref
                );
                before.changed(&now).unwrap_or_default().saying(text)
            });
        }
    }
    out
}

#[tauri::command]
pub async fn purchase_ref_used(db: State<'_, Db>, inv_ref: String) -> AppResult<bool> {
    purchases::ref_used(&db, &inv_ref)
}
