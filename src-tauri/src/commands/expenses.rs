//! Expense commands. Thin wrappers over `db::expenses`.

use super::auth::{Session, note, note_change};
use crate::db::Db;
use crate::db::activity::{Thing, look};
use crate::db::expenses::{self, CashFlow, Expense, ExpensePage};
use crate::domain::expenses::{
    EXPENSE_CATEGORIES, ExpenseInput, ExpenseItemInput, ItemsQuote, items_quote,
};
use crate::error::AppResult;
use tauri::State;

#[tauri::command]
pub async fn expense_categories() -> Vec<&'static str> {
    EXPENSE_CATEGORIES.to_vec()
}

/// Each line's costs and the running total of a stock purchase form.
#[tauri::command]
pub async fn expense_items_total(items: Vec<ExpenseItemInput>) -> ItemsQuote {
    items_quote(&items)
}

#[tauri::command]
pub async fn expense_add(
    db: State<'_, Db>,
    session: State<'_, Session>,
    input: ExpenseInput,
) -> AppResult<Expense> {
    let out = expenses::add(&db, &input);
    note(&db, &session, &out, "Expense added", |r| {
        look(&db, Thing::Expense(r.id)).added()
    });
    out
}

#[tauri::command]
pub async fn expenses_list(
    db: State<'_, Db>,
    from_ms: i64,
    to_ms: i64,
    offset: i64,
    limit: i64,
) -> AppResult<ExpensePage> {
    expenses::page(&db, from_ms, to_ms, offset, limit)
}

/// Sales, expenses and sales minus expenses for a period.
#[tauri::command]
pub async fn cash_flow(db: State<'_, Db>, from_ms: i64, to_ms: i64) -> AppResult<CashFlow> {
    expenses::cash_flow(&db, from_ms, to_ms)
}

#[tauri::command]
pub async fn expense_delete(
    db: State<'_, Db>,
    session: State<'_, Session>,
    id: i64,
) -> AppResult<()> {
    let before = look(&db, Thing::Expense(id));
    let out = expenses::delete(&db, id);
    note(&db, &session, &out, "Expense deleted", |_| before.gone());
    out
}

/// Print Daily Expense → Edit → Update: the Cash Return of one expense.
#[tauri::command]
pub async fn expense_cash_return(
    db: State<'_, Db>,
    session: State<'_, Session>,
    id: i64,
    cash_return_cents: crate::domain::money::Cents,
) -> AppResult<Expense> {
    let before = look(&db, Thing::Expense(id));
    let out = expenses::set_cash_return(&db, id, cash_return_cents);
    note_change(
        &db,
        &session,
        &out,
        "Cash Return changed",
        &before,
        Thing::Expense(id),
    );
    out
}
