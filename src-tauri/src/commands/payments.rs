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
    // Said yes to "more than the invoice's balance": the Activity Log says so, with how much.
    let over: i64 = if input.allow_over {
        let open = payments::unpaid(&db, input.party, input.party_id).unwrap_or_default();
        input
            .parts
            .iter()
            .map(|p| {
                let bal = open
                    .iter()
                    .find(|o| o.id == p.invoice_id)
                    .map_or(0, |o| o.balance_cents);
                (p.amount_cents - bal).max(0)
            })
            .sum()
    } else {
        0
    };
    let out = payments::save(&db, &input);
    note(&db, &session, &out, "Payment saved", |p| {
        let to = if p.party == Party::Customer {
            "from"
        } else {
            "to"
        };
        let invoices: Vec<&str> = p.lines.iter().map(|l| l.inv_ref.as_str()).collect();
        let text = format!(
            "{to} {} · ₱{} {} · INV REF NO {}{}",
            p.party_name,
            pesos(p.amount_cents),
            p.mode,
            invoices.join(", "),
            if over > 0 {
                format!(
                    " · ₱{} MORE than the invoice balance (confirmed)",
                    pesos(over)
                )
            } else {
                String::new()
            }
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
