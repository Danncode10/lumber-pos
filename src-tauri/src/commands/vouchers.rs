//! Transaction → Expense Entry (their Voucher). Thin wrappers.

use super::auth::{Session, note};
use crate::db::Db;
use crate::db::activity::{Thing, look};
use crate::db::vouchers::{self, Voucher};
use crate::domain::vouchers::VoucherInput;
use crate::error::AppResult;
use tauri::State;

#[tauri::command]
pub async fn voucher_save(
    db: State<'_, Db>,
    session: State<'_, Session>,
    input: VoucherInput,
) -> AppResult<Voucher> {
    let out = vouchers::save(&db, &input);
    note(&db, &session, &out, "Expense added", |r| {
        look(&db, Thing::Expense(r.id)).added()
    });
    out
}

#[tauri::command]
pub async fn voucher_received_names(db: State<'_, Db>) -> AppResult<Vec<String>> {
    vouchers::received_names(&db)
}
