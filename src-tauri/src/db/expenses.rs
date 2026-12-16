//! Expenses and the stock a purchase adds. Rules live in `domain::expenses`.

use super::products::{add_stock, get_with as product_with, start_at_zero};
use super::{Db, now_ms};
use crate::domain::expenses::{ExpenseInput, validate};
use crate::domain::money::Cents;
use crate::domain::products::{MAX_PAGE, check_qty};
use crate::error::{AppError, AppResult};
use rusqlite::{Connection, OptionalExtension, Row, params};
use serde::Serialize;

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExpenseItem {
    pub product_id: i64,
    pub sku: String,
    pub name: String,
    pub unit: String,
    pub qty: f64,
    pub unit_cost_cents: Cents,
    pub line_total_cents: Cents,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Expense {
    pub id: i64,
    pub spent_at: i64,
    pub category: String,
    pub note: String,
    pub amount_cents: Cents,
    /// Products bought (stock purchases only).
    pub items: Vec<ExpenseItem>,
}

/// One page of expenses, plus the count and total of the whole period.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExpensePage {
    pub items: Vec<Expense>,
    pub total: i64,
    pub total_cents: Cents,
}

/// `amount_cents` is the Actual Exp: Cash Out less Cash Return.
const COLS: &str = "id, spent_at, category, note, amount_cents - cash_return_cents";

fn row_to_expense(r: &Row) -> rusqlite::Result<Expense> {
    Ok(Expense {
        id: r.get(0)?,
        spent_at: r.get(1)?,
        category: r.get(2)?,
        note: r.get(3)?,
        amount_cents: r.get(4)?,
        items: Vec::new(),
    })
}

fn with_items(conn: &Connection, mut e: Expense) -> AppResult<Expense> {
    let mut stmt = conn.prepare(
        "SELECT i.product_id, p.sku, p.name, p.unit, i.qty, i.unit_cost_cents, i.line_total_cents
         FROM expense_items i JOIN products p ON p.id = i.product_id
         WHERE i.expense_id = ?1 ORDER BY i.id",
    )?;
    let rows = stmt.query_map([e.id], |r| {
        Ok(ExpenseItem {
            product_id: r.get(0)?,
            sku: r.get(1)?,
            name: r.get(2)?,
            unit: r.get(3)?,
            qty: r.get(4)?,
            unit_cost_cents: r.get(5)?,
            line_total_cents: r.get(6)?,
        })
    })?;
    e.items = rows.collect::<Result<_, _>>()?;
    Ok(e)
}

fn get_with(conn: &Connection, id: i64) -> AppResult<Expense> {
    let e = conn
        .query_row(
            &format!("SELECT {COLS} FROM expenses WHERE id = ?1"),
            [id],
            row_to_expense,
        )
        .optional()?
        .ok_or_else(|| AppError::not_found("That expense no longer exists."))?;
    with_items(conn, e)
}

/// Save an expense. A stock purchase adds each product's quantity to stock, all or nothing.
pub fn add(db: &Db, input: &ExpenseInput) -> AppResult<Expense> {
    let e = validate(input)?;
    let mut conn = db.conn();
    let tx = conn.transaction()?;
    tx.execute(
        "INSERT INTO expenses (spent_at, category, note, amount_cents, created_at) VALUES (?1, ?2, ?3, ?4, ?5)",
        params![e.spent_at, e.category, e.note, e.amount_cents, now_ms()],
    )?;
    let id = tx.last_insert_rowid();
    for (item, line_total) in &e.items {
        let product = product_with(&tx, item.product_id)?;
        let qty = check_qty(item.qty, &product.unit)
            .map_err(|err| AppError::invalid(format!("{}: {err}", product.name)))?;
        tx.execute(
            "INSERT INTO expense_items (expense_id, product_id, qty, unit_cost_cents, line_total_cents)
             VALUES (?1, ?2, ?3, ?4, ?5)",
            params![id, product.id, qty, item.unit_cost_cents, line_total],
        )?;
        start_at_zero(&tx, product.id, e.spent_at)?;
        add_stock(&tx, product.id, qty, "receive", &format!("Expense #{id}"))?;
    }
    let saved = get_with(&tx, id)?;
    tx.commit()?;
    Ok(saved)
}

/// Expenses paid between two moments, newest first, one page at a time.
pub fn page(db: &Db, from_ms: i64, to_ms: i64, offset: i64, limit: i64) -> AppResult<ExpensePage> {
    let conn = db.conn();
    let (total, total_cents) = totals_with(&conn, from_ms, to_ms)?;
    let limit = if limit <= 0 { 50 } else { limit.min(MAX_PAGE) };
    let mut stmt = conn.prepare(&format!(
        "SELECT {COLS} FROM expenses WHERE spent_at >= ?1 AND spent_at < ?2
         ORDER BY spent_at DESC, id DESC LIMIT ?3 OFFSET ?4"
    ))?;
    let rows = stmt
        .query_map(
            params![from_ms, to_ms, limit, offset.max(0)],
            row_to_expense,
        )?
        .collect::<Result<Vec<_>, _>>()?;
    let items = rows
        .into_iter()
        .map(|e| with_items(&conn, e))
        .collect::<AppResult<_>>()?;
    Ok(ExpensePage {
        items,
        total,
        total_cents,
    })
}

/// Money in and out for a period: the Transactions tab's tiles.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CashFlow {
    pub sales_count: i64,
    pub sales_cents: Cents,
    pub expense_count: i64,
    pub expense_cents: Cents,
    /// Sales minus expenses (can be below 0).
    pub net_cents: Cents,
}

pub fn cash_flow(db: &Db, from_ms: i64, to_ms: i64) -> AppResult<CashFlow> {
    let conn = db.conn();
    let (sales_count, sales_cents): (i64, Cents) = conn.query_row(
        "SELECT COUNT(*), COALESCE(SUM(total_cents), 0) FROM sales WHERE created_at >= ?1 AND created_at < ?2",
        [from_ms, to_ms],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )?;
    let (expense_count, expense_cents) = totals_with(&conn, from_ms, to_ms)?;
    Ok(CashFlow {
        sales_count,
        sales_cents,
        expense_count,
        expense_cents,
        net_cents: sales_cents - expense_cents,
    })
}

/// How many expenses and how much in all, between two moments.
pub(crate) fn totals_with(conn: &Connection, from_ms: i64, to_ms: i64) -> AppResult<(i64, Cents)> {
    Ok(conn.query_row(
        "SELECT COUNT(*), COALESCE(SUM(amount_cents - cash_return_cents), 0) FROM expenses WHERE spent_at >= ?1 AND spent_at < ?2",
        [from_ms, to_ms],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )?)
}

/// Print Daily Expense's Edit → Update: what the employee brought back of the Cash Out (0 to the Cash Out). Not for a
/// stock purchase (its amount is its products).
pub fn set_cash_return(db: &Db, id: i64, cash_return_cents: Cents) -> AppResult<Expense> {
    let mut conn = db.conn();
    let tx = conn.transaction()?;
    let e = get_with(&tx, id)?;
    if !e.items.is_empty() {
        return Err(AppError::invalid(
            "A stock purchase has no Cash Return: its amount is what its products cost.",
        ));
    }
    let cash_out: Cents = tx.query_row(
        "SELECT amount_cents FROM expenses WHERE id = ?1",
        [id],
        |r| r.get(0),
    )?;
    if !(0..=cash_out).contains(&cash_return_cents) {
        return Err(AppError::invalid(format!(
            "The Cash Return must be from ₱0.00 to the Cash Out (₱{}).",
            crate::domain::money::pesos(cash_out)
        )));
    }
    tx.execute(
        "UPDATE expenses SET cash_return_cents = ?2 WHERE id = ?1",
        params![id, cash_return_cents],
    )?;
    let e = get_with(&tx, id)?;
    tx.commit()?;
    Ok(e)
}

/// Delete an expense entered by mistake. A stock purchase takes its products back out of
/// stock; refused if some were already sold (fix the stock in Products first).
pub fn delete(db: &Db, id: i64) -> AppResult<()> {
    let mut conn = db.conn();
    let tx = conn.transaction()?;
    let e = get_with(&tx, id)?;
    for item in &e.items {
        let product = product_with(&tx, item.product_id)?;
        if product.stock + 1e-9 < item.qty {
            return Err(AppError::invalid(format!(
                "Can't delete: this purchase added {} {unit} of {name}, but only {} {unit} are left. Correct the stock of {name} in Products (Edit), then delete it.",
                item.qty,
                product.stock,
                unit = product.unit,
                name = product.name,
            )));
        }
        add_stock(
            &tx,
            product.id,
            -item.qty,
            "receive_undo",
            &format!("Expense #{id} deleted"),
        )?;
    }
    tx.execute("DELETE FROM expenses WHERE id = ?1", [id])?;
    tx.commit()?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::products::{self, tests::cement};
    use crate::domain::expenses::{ExpenseItemInput, STOCK_PURCHASE};

    const DAY: i64 = 1_796_054_400_000;

    fn bill(amount_cents: Cents) -> ExpenseInput {
        ExpenseInput {
            spent_at: DAY + 3_600_000,
            category: "Rent".into(),
            note: String::new(),
            amount_cents,
            items: vec![],
        }
    }

    #[test]
    fn bills_are_listed_by_period_with_their_total() {
        let db = Db::in_memory().unwrap();
        add(&db, &bill(1_500_000)).unwrap();
        add(&db, &bill(250_000)).unwrap();
        add(
            &db,
            &ExpenseInput {
                spent_at: DAY - 1,
                ..bill(99)
            },
        )
        .unwrap(); // the day before
        let p = page(&db, DAY, DAY + 86_400_000, 0, 50).unwrap();
        assert_eq!((p.total, p.total_cents, p.items.len()), (2, 1_750_000, 2));
        assert_eq!(
            page(&db, DAY, DAY + 86_400_000, 1, 1).unwrap().items.len(),
            1
        );
    }

    #[test]
    fn a_stock_purchase_adds_stock_and_deleting_takes_it_back() {
        let db = Db::in_memory().unwrap();
        let p = products::save(&db, &cement()).unwrap(); // 50 sacks
        let e = add(
            &db,
            &ExpenseInput {
                category: STOCK_PURCHASE.into(),
                items: vec![ExpenseItemInput {
                    product_id: p.id,
                    qty: 20.0,
                    unit_cost_cents: 24_000,
                    line_total_cents: None,
                }],
                ..bill(0)
            },
        )
        .unwrap();
        assert_eq!(e.amount_cents, 480_000);
        assert_eq!(e.items[0].name, p.name);
        assert_eq!(products::get(&db, p.id).unwrap().stock, 70.0);
        let note: String = db
            .conn()
            .query_row(
                "SELECT note FROM stock_moves ORDER BY id DESC LIMIT 1",
                [],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(note, format!("Expense #{}", e.id));

        delete(&db, e.id).unwrap();
        assert_eq!(products::get(&db, p.id).unwrap().stock, 50.0);
        assert_eq!(page(&db, 0, i64::MAX, 0, 50).unwrap().total, 0);
    }

    #[test]
    fn cash_flow_is_sales_minus_expenses() {
        let db = Db::in_memory().unwrap();
        add(&db, &bill(100_000)).unwrap();
        let f = cash_flow(&db, DAY, DAY + 86_400_000).unwrap();
        assert_eq!(
            (f.sales_cents, f.expense_cents, f.net_cents, f.expense_count),
            (0, 100_000, -100_000, 1)
        );
    }

    #[test]
    fn a_bad_quantity_saves_nothing() {
        let db = Db::in_memory().unwrap();
        let p = products::save(&db, &cement()).unwrap();
        let input = ExpenseInput {
            category: STOCK_PURCHASE.into(),
            items: vec![ExpenseItemInput {
                product_id: p.id,
                qty: 2.5, // sacks are whole
                unit_cost_cents: 24_000,
                line_total_cents: None,
            }],
            ..bill(0)
        };
        let err = add(&db, &input).unwrap_err().to_string();
        assert!(err.contains("Portland cement"), "{err}");
        assert_eq!(products::get(&db, p.id).unwrap().stock, 50.0);
        assert_eq!(page(&db, 0, i64::MAX, 0, 50).unwrap().total, 0);
    }

    #[test]
    fn a_purchase_already_sold_cant_be_deleted() {
        let db = Db::in_memory().unwrap();
        let empty = crate::domain::products::ProductInput {
            initial_stock: 0.0,
            ..cement()
        };
        let p = products::save(&db, &empty).unwrap();
        let e = add(
            &db,
            &ExpenseInput {
                category: STOCK_PURCHASE.into(),
                items: vec![ExpenseItemInput {
                    product_id: p.id,
                    qty: 5.0,
                    unit_cost_cents: 100,
                    line_total_cents: None,
                }],
                ..bill(0)
            },
        )
        .unwrap();
        products::change_stock(&db, p.id, products::StockReason::Count, 2.0, "").unwrap();
        assert!(delete(&db, e.id).is_err());
        assert_eq!(products::get(&db, p.id).unwrap().stock, 2.0);
    }

    #[test]
    fn a_cash_return_lowers_the_actual_expense_and_its_totals() {
        let db = Db::in_memory().unwrap();
        let e = add(&db, &bill(150_000)).unwrap();
        let e = set_cash_return(&db, e.id, 20_000).unwrap();
        assert_eq!(
            e.amount_cents, 130_000,
            "Actual Exp = Cash Out - Cash Return"
        );
        let (_, total) = totals_with(&db.conn(), 0, i64::MAX).unwrap();
        assert_eq!(total, 130_000);
        let err = set_cash_return(&db, e.id, 150_001)
            .unwrap_err()
            .user_message();
        assert!(err.contains("to the Cash Out (₱1,500.00)"), "{err}");
        assert!(set_cash_return(&db, e.id, -1).is_err());
    }
}
