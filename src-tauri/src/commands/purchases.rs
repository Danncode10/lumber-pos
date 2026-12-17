//! Transaction → Purchase Entry (Product Delivery Entry). Thin wrappers.

use super::auth::{Session, note};
use crate::db::Db;
use crate::db::activity::{Thing, look};
use crate::db::purchases::{self, Purchase};
use crate::domain::money::pesos;
use crate::domain::purchase::PurchaseInput;
use crate::error::AppResult;
use tauri::State;

#[tauri::command]
pub async fn purchase_save(
    db: State<'_, Db>,
    session: State<'_, Session>,
    mut input: PurchaseInput,
) -> AppResult<Purchase> {
    // Encode by is whoever is logged on (8.1).
    input.encoded_by = session.require()?.username;
    let items: Vec<_> = input
        .lines
        .iter()
        .map(|l| (l.product_id, look(&db, Thing::Item(l.product_id))))
        .collect();
    let out = purchases::save(&db, &input);
    note(&db, &session, &out, "Delivery saved", |p| {
        let text = format!(
            "INV REF NO {} · {} · {} items · ₱{}",
            p.inv_ref,
            p.supplier,
            p.items.len(),
            pesos(p.total_cents)
        );
        look(&db, Thing::Purchase(p.id)).added().saying(text)
    });
    // A new Selling Price on the delivery is a price change like any other.
    for (id, before) in items {
        let now = look(&db, Thing::Item(id));
        let (old, new) = (before.field("Cash Price"), now.field("Cash Price"));
        if old != new {
            note(&db, &session, &out, "Price changed", |p| {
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
