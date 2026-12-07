//! Report → Statement of Account - Customer (their `cstoac01`, printed with `stoact1.frx`): the customer's unpaid
//! CHARGE invoices (Customers Unpaid Inv), the payments of one invoice (Customer - Invoice Payment History), and the
//! statement made of the invoices picked: each with its amount, what was paid (payments and returns) and its balance,
//! the Avail Bal. running from the oldest, and PLEASE PAY THE AMOUNT OF = the sum of the balances.

use super::Db;
use super::payments::{MAX_OPEN_LINES, invoices_with, name_of};
use crate::domain::money::Cents;
use crate::domain::parties::Party;
use crate::error::{AppError, AppResult};
use rusqlite::{OptionalExtension, params};
use serde::Serialize;

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StatementLine {
    pub sale_id: i64,
    pub at: i64,
    pub inv_ref: String,
    pub due_at: i64,
    /// Ref. Amount: the invoice's total.
    pub amount_cents: Cents,
    /// Payments and returns on it so far.
    pub paid_cents: Cents,
    /// What is still unpaid of it.
    pub balance_cents: Cents,
    /// Avail Bal.: the balances from the oldest line to this one.
    pub running_cents: Cents,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Statement {
    pub name: String,
    pub address: String,
    pub lines: Vec<StatementLine>,
    /// PLEASE PAY THE AMOUNT OF.
    pub total_cents: Cents,
}

/// Compute: the statement of the picked invoices (oldest first), as the database has them now.
pub fn compute(db: &Db, customer_id: i64, sale_ids: &[i64]) -> AppResult<Statement> {
    if sale_ids.len() > MAX_OPEN_LINES {
        return Err(AppError::invalid(format!(
            "A statement takes at most {MAX_OPEN_LINES} invoices. Pick fewer."
        )));
    }
    let conn = db.conn();
    let name = name_of(&conn, Party::Customer, customer_id)?;
    let address: String = conn
        .query_row(
            "SELECT address FROM customers WHERE id = ?1",
            [customer_id],
            |r| r.get(0),
        )
        .optional()?
        .unwrap_or_default();
    let mut running: Cents = 0;
    let lines: Vec<StatementLine> = invoices_with(&conn, Party::Customer, customer_id, sale_ids)?
        .into_iter()
        .map(|i| {
            running += i.balance_cents;
            StatementLine {
                sale_id: i.id,
                at: i.at,
                inv_ref: i.inv_ref,
                due_at: i.due_at,
                amount_cents: i.total_cents,
                paid_cents: i.paid_cents,
                balance_cents: i.balance_cents,
                running_cents: running,
            }
        })
        .collect();
    Ok(Statement {
        name,
        address,
        lines,
        total_cents: running,
    })
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PaidLine {
    pub at: i64,
    pub inv_ref: String,
    pub amount_cents: Cents,
    /// What is left of the invoice after this line.
    pub balance_cents: Cents,
    /// Mode of Payment: Cash, Check, or Return (a sales return).
    pub mode: String,
    /// Payment ID (or the return's SRT number).
    pub payment_id: String,
    pub bank: String,
    pub check_no: String,
    pub check_date: Option<i64>,
    pub or_no: String,
}

/// Customer - Invoice Payment History: every payment (and return) on one CHARGE invoice, oldest first, with the
/// balance left after each.
pub fn history(db: &Db, sale_id: i64) -> AppResult<Vec<PaidLine>> {
    let conn = db.conn();
    let exists: Option<i64> = conn
        .query_row("SELECT id FROM sales WHERE id = ?1", [sale_id], |r| {
            r.get(0)
        })
        .optional()?;
    if exists.is_none() {
        return Err(AppError::not_found(
            "That invoice is no longer in the list.",
        ));
    }
    let rows = conn
        .prepare(
            "SELECT at, inv, amt, total - SUM(amt) OVER (ORDER BY at, k, id ROWS UNBOUNDED PRECEDING),
                    mode, pid, bank, chk, cdt, orno
               FROM (
                 SELECT p.paid_at AS at, 0 AS k, l.id AS id, s.inv_ref AS inv, l.amount_cents AS amt,
                        s.total_cents AS total, p.mode AS mode, CAST(p.id AS TEXT) AS pid, p.bank AS bank,
                        p.check_no AS chk, p.check_date AS cdt, p.or_no AS orno
                   FROM payment_lines l JOIN payments p ON p.id = l.payment_id JOIN sales s ON s.id = l.sale_id
                  WHERE l.sale_id = ?1
                 UNION ALL
                 SELECT r.at, 1, r.id, s.inv_ref, r.total_cents, s.total_cents, 'Return', 'SRT' || r.id, '', '',
                        NULL, ''
                   FROM sales_returns r JOIN sales s ON s.id = r.sale_id
                  WHERE r.sale_id = ?1
               )
              ORDER BY at, k, id",
        )?
        .query_map(params![sale_id], |r| {
            Ok(PaidLine {
                at: r.get(0)?,
                inv_ref: r.get(1)?,
                amount_cents: r.get(2)?,
                balance_cents: r.get(3)?,
                mode: r.get(4)?,
                payment_id: r.get(5)?,
                bank: r.get(6)?,
                check_no: r.get(7)?,
                check_date: r.get(8)?,
                or_no: r.get(9)?,
            })
        })?
        .collect::<Result<_, _>>()?;
    Ok(rows)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::payments::{
        self,
        tests::{charge, pay, store},
    };

    #[test]
    fn the_statement_sums_the_balances_of_the_picked_invoices() {
        let db = store();
        let (a, cid) = charge(&db, "T0001", 4.0); // 1,060
        let (b, _) = charge(&db, "T0002", 2.0); // 530
        let (c, _) = charge(&db, "T0003", 1.0); // 265
        payments::save(&db, &pay(Party::Customer, cid, 60_000, vec![a], "OR-1")).unwrap();
        let s = compute(&db, cid, &[c, a]).unwrap();
        assert_eq!(s.name, "Sample Builders");
        assert_eq!(
            s.lines
                .iter()
                .map(|l| l.inv_ref.as_str())
                .collect::<Vec<_>>(),
            vec!["T0001", "T0003"],
            "oldest first, only the picked ones"
        );
        assert_eq!(
            (
                s.lines[0].amount_cents,
                s.lines[0].paid_cents,
                s.lines[0].balance_cents
            ),
            (106_000, 60_000, 46_000)
        );
        assert_eq!(s.lines[1].running_cents, 46_000 + 26_500);
        assert_eq!(
            s.total_cents, 72_500,
            "PLEASE PAY = the sum of the balances"
        );
        assert!(s.lines.iter().all(|l| l.sale_id != b));
        let none = compute(&db, cid, &[]).unwrap();
        assert_eq!((none.lines.len(), none.total_cents), (0, 0));
    }

    #[test]
    fn an_invoice_not_theirs_is_left_out_and_too_many_are_refused() {
        let db = store();
        let (a, cid) = charge(&db, "T0001", 1.0);
        let cash = db
            .conn()
            .execute("UPDATE sales SET inv_type = 'CASH' WHERE id = ?1", [a])
            .unwrap();
        assert_eq!(cash, 1);
        let s = compute(&db, cid, &[a, 999]).unwrap();
        assert!(
            s.lines.is_empty(),
            "a CASH sale or a missing one is not on a statement"
        );
        let many: Vec<i64> = (0..=MAX_OPEN_LINES as i64).collect();
        let err = compute(&db, cid, &many).unwrap_err().user_message();
        assert!(err.contains("at most 500"), "{err}");
        assert!(compute(&db, 999, &[]).is_err(), "unknown customer");
    }

    #[test]
    fn the_history_shows_each_payment_with_the_balance_left() {
        let db = store();
        let (a, cid) = charge(&db, "T0001", 4.0); // 1,060
        payments::save(&db, &pay(Party::Customer, cid, 60_000, vec![a], "OR-1")).unwrap();
        payments::save(&db, &pay(Party::Customer, cid, 40_000, vec![a], "OR-2")).unwrap();
        let h = history(&db, a).unwrap();
        assert_eq!(
            h.iter()
                .map(|l| (l.or_no.as_str(), l.amount_cents, l.balance_cents))
                .collect::<Vec<_>>(),
            vec![("OR-1", 60_000, 46_000), ("OR-2", 40_000, 6_000)]
        );
        assert_eq!(h[0].mode, "Cash");
        assert!(history(&db, 999).is_err());
    }
}
