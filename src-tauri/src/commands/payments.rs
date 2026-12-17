//! Transaction → Payment ▸ Customer / Supplier. Thin wrappers.

use super::auth::{Session, note};
use crate::db::Db;
use crate::db::activity::{Thing, look};
use crate::db::payments::{self, OpenInvoice, Owed, Payment};
use crate::domain::money::pesos;
use crate::domain::parties::Party;
use crate::domain::payments::PaymentInput;
use crate::error::AppResult;
use tauri::State;

#[tauri::command]
pub async fn payments_unpaid(
    db: State<'_, Db>,
    party: Party,
    party_id: i64,
) -> AppResult<Vec<OpenInvoice>> {
    payments::unpaid(&db, party, party_id)
}

#[tauri::command]
pub async fn payment_save(
    db: State<'_, Db>,
    session: State<'_, Session>,
    input: PaymentInput,
) -> AppResult<Payment> {
    let out = payments::save(&db, &input);
    note(&db, &session, &out, "Payment saved", |p| {
        let to = if p.party == Party::Customer {
            "from"
        } else {
            "to"
        };
        let invoices: Vec<&str> = p.lines.iter().map(|l| l.inv_ref.as_str()).collect();
        let text = format!(
            "{to} {} · ₱{} {} · INV REF NO {}",
            p.party_name,
            pesos(p.amount_cents),
            p.mode,
            invoices.join(", ")
        );
        look(&db, Thing::Payment(p.id)).added().saying(text)
    });
    out
}

#[tauri::command]
pub async fn payment_next_id(db: State<'_, Db>) -> AppResult<i64> {
    payments::next_id(&db)
}

#[tauri::command]
pub async fn payment_next_check(db: State<'_, Db>, bank: String) -> AppResult<String> {
    payments::next_check(&db, &bank)
}

#[tauri::command]
pub async fn party_owed(db: State<'_, Db>, party: Party, party_id: i64) -> AppResult<Owed> {
    payments::owed(&db, party, party_id)
}
