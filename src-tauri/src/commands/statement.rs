//! Report → Statement of Account - Customer. Thin wrappers over `db::statement`.

use crate::db::Db;
use crate::db::statement::{self, PaidLine, Statement};
use crate::error::AppResult;
use tauri::State;

/// Compute: the statement of the picked invoices.
#[tauri::command]
pub async fn statement_compute(
    db: State<'_, Db>,
    customer_id: i64,
    sale_ids: Vec<i64>,
) -> AppResult<Statement> {
    statement::compute(&db, customer_id, &sale_ids)
}

/// Customer - Invoice Payment History of one invoice.
#[tauri::command]
pub async fn statement_history(db: State<'_, Db>, sale_id: i64) -> AppResult<Vec<PaidLine>> {
    statement::history(&db, sale_id)
}
