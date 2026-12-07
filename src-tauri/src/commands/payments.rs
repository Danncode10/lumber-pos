//! Transaction → Payment ▸ Customer / Supplier. Thin wrappers.

use crate::db::Db;
use crate::db::payments::{self, OpenInvoice, Owed, Payment};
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
pub async fn payment_save(db: State<'_, Db>, input: PaymentInput) -> AppResult<Payment> {
    payments::save(&db, &input)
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
