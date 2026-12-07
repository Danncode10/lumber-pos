//! Transaction → Expense Entry (their Voucher). Thin wrappers.

use crate::db::Db;
use crate::db::vouchers::{self, Voucher};
use crate::domain::vouchers::VoucherInput;
use crate::error::AppResult;
use tauri::State;

#[tauri::command]
pub async fn voucher_save(db: State<'_, Db>, input: VoucherInput) -> AppResult<Voucher> {
    vouchers::save(&db, &input)
}

#[tauri::command]
pub async fn voucher_received_names(db: State<'_, Db>) -> AppResult<Vec<String>> {
    vouchers::received_names(&db)
}
