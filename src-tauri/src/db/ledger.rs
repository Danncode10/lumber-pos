//! Monitoring → AR Ledger - Customer / - Supplier (their `s1`, `slgr1`): one customer's (or supplier's) running
//! balance: Beg. Bal, each CHARGE invoice (or delivery), each payment line with its check, each adjustment and
//! each return, oldest to newest, with the Avail Bal. after each. Worked out in SQL (a window sum), sent a page at
//! a time, newest first. The last Avail Bal. is the balance Payment and Customer's Entry show.

use super::Db;
use super::payments::owed_with;
use crate::domain::money::Cents;
use crate::domain::parties::Party;
use crate::error::{AppError, AppResult};
use rusqlite::{OptionalExtension, params};
use serde::Serialize;

const MAX_PAGE: i64 = 200;

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LedgerRow {
    pub at: i64,
    /// Inv. No.: the invoice (or delivery) the line is about; an adjustment's Ref. No.
    pub inv_no: String,
    pub description: String,
    pub debit_cents: Cents,
    pub credit_cents: Cents,
    /// Avail Bal. after this line.
    pub balance_cents: Cents,
    pub mode: String,
    pub bank: String,
    pub check_no: String,
    pub check_date: Option<i64>,
    pub or_no: String,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Ledger {
    pub name: String,
    pub address: String,
    pub credit_limit_cents: Cents,
    /// Total PDC: post-dated checks not yet due.
    pub pdc_cents: Cents,
    pub balance_cents: Cents,
    pub items: Vec<LedgerRow>,
    pub total: i64,
}

/// Every line of one party, as rows (at, k, id, inv, dsc, dr, cr, mode, bank, chk, cdt, orno). `k` keeps a day's
/// lines in a fixed order: Beg. Bal, invoices, payments, adjustments, returns.
fn lines_sql(party: Party) -> &'static str {
    match party {
        Party::Customer => {
            "SELECT as_of AS at, 0 AS k, id, '' AS inv, 'Beg. Bal' AS dsc, amount_cents AS dr, 0 AS cr,
                    '' AS mode, '' AS bank, '' AS chk, NULL AS cdt, '' AS orno
               FROM opening_balances WHERE party = 'customer' AND party_id = ?1 AND amount_cents <> 0
             UNION ALL
             SELECT created_at, 1, id, inv_ref, 'CHARGE', total_cents, 0, '', '', '', NULL, ''
               FROM sales WHERE customer_id = ?1 AND inv_type = 'CHARGE'
             UNION ALL
             SELECT p.paid_at, 2, l.id, s.inv_ref, 'Payment', 0, l.amount_cents, p.mode, p.bank, p.check_no,
                    p.check_date, p.or_no
               FROM payment_lines l JOIN payments p ON p.id = l.payment_id JOIN sales s ON s.id = l.sale_id
              WHERE s.customer_id = ?1 AND s.inv_type = 'CHARGE'
             UNION ALL
             SELECT at, 3, id, ref_no,
                    CASE kind WHEN 'plus' THEN 'Adjustment +' ELSE 'Adjustment -' END
                      || CASE WHEN description <> '' THEN ': ' || description ELSE '' END,
                    CASE kind WHEN 'plus' THEN amount_cents ELSE 0 END,
                    CASE kind WHEN 'minus' THEN amount_cents ELSE 0 END, '', '', '', NULL, ''
               FROM adjustments WHERE party = 'customer' AND party_id = ?1
             UNION ALL
             SELECT r.at, 4, r.id, s.inv_ref, 'Sales Return SRT' || r.id, 0, r.total_cents, '', '', '', NULL, ''
               FROM sales_returns r JOIN sales s ON s.id = r.sale_id
              WHERE s.customer_id = ?1 AND s.inv_type = 'CHARGE'"
        }
        Party::Supplier => {
            "SELECT as_of AS at, 0 AS k, id, '' AS inv, 'Beg. Bal' AS dsc, amount_cents AS dr, 0 AS cr,
                    '' AS mode, '' AS bank, '' AS chk, NULL AS cdt, '' AS orno
               FROM opening_balances WHERE party = 'supplier' AND party_id = ?1 AND amount_cents <> 0
             UNION ALL
             SELECT purchased_at, 1, id, inv_ref, 'CHARGE', total_cents, 0, '', '', '', NULL, ''
               FROM purchases WHERE supplier_id = ?1 AND inv_type = 'CHARGE'
             UNION ALL
             SELECT p.paid_at, 2, l.id, d.inv_ref, 'Payment', 0, l.amount_cents, p.mode, p.bank, p.check_no,
                    p.check_date, p.or_no
               FROM payment_lines l JOIN payments p ON p.id = l.payment_id JOIN purchases d ON d.id = l.purchase_id
              WHERE d.supplier_id = ?1 AND d.inv_type = 'CHARGE'
             UNION ALL
             SELECT at, 3, id, ref_no,
                    CASE kind WHEN 'plus' THEN 'Adjustment +' ELSE 'Adjustment -' END
                      || CASE WHEN description <> '' THEN ': ' || description ELSE '' END,
                    CASE kind WHEN 'plus' THEN amount_cents ELSE 0 END,
                    CASE kind WHEN 'minus' THEN amount_cents ELSE 0 END, '', '', '', NULL, ''
               FROM adjustments WHERE party = 'supplier' AND party_id = ?1
             UNION ALL
             SELECT r.at, 4, r.id, d.inv_ref, 'Purchase Return PRT' || r.id, 0, r.total_cents, '', '', '', NULL, ''
               FROM purchase_returns r JOIN purchases d ON d.id = r.purchase_id
              WHERE d.supplier_id = ?1 AND d.inv_type = 'CHARGE'"
        }
    }
}

/// Display Ledger: one page of a customer's (or supplier's) ledger, newest first, with the Avail Bal. after each
/// line, plus CREDIT LIMIT and Total PDC.
pub fn page(
    db: &Db,
    party: Party,
    party_id: i64,
    offset: i64,
    limit: i64,
    now: i64,
) -> AppResult<Ledger> {
    let conn = db.conn();
    let (table, credit) = match party {
        Party::Customer => ("customers", "credit_limit_cents"),
        Party::Supplier => ("suppliers", "0"),
    };
    let (name, address, credit_limit_cents): (String, String, Cents) = conn
        .query_row(
            &format!("SELECT name, address, {credit} FROM {table} WHERE id = ?1"),
            [party_id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )
        .optional()?
        .ok_or_else(|| AppError::not_found("That name is no longer in the list."))?;
    let owed = owed_with(&conn, party, party_id, now)?;
    let lines = lines_sql(party);
    let total: i64 = conn.query_row(
        &format!("SELECT COUNT(*) FROM ({lines})"),
        [party_id],
        |r| r.get(0),
    )?;
    let items = conn
        .prepare(&format!(
            "SELECT at, inv, dsc, dr, cr, bal, mode, bank, chk, cdt, orno FROM (
               SELECT *, SUM(dr - cr) OVER (ORDER BY at, k, id ROWS UNBOUNDED PRECEDING) AS bal FROM ({lines})
             ) ORDER BY at DESC, k DESC, id DESC LIMIT ?2 OFFSET ?3"
        ))?
        .query_map(params![party_id, limit.clamp(1, MAX_PAGE), offset.max(0)], |r| {
            Ok(LedgerRow {
                at: r.get(0)?,
                inv_no: r.get(1)?,
                description: r.get(2)?,
                debit_cents: r.get(3)?,
                credit_cents: r.get(4)?,
                balance_cents: r.get(5)?,
                mode: r.get(6)?,
                bank: r.get(7)?,
                check_no: r.get(8)?,
                check_date: r.get(9)?,
                or_no: r.get(10)?,
            })
        })?
        .collect::<Result<_, _>>()?;
    Ok(Ledger {
        name,
        address,
        credit_limit_cents,
        pdc_cents: owed.pdc_cents,
        balance_cents: owed.balance_cents,
        items,
        total,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::now_ms;
    use crate::db::payments::{
        self,
        tests::{charge, pay, store},
    };
    use crate::domain::adjustments::{AdjKind, AdjustmentInput};

    #[test]
    fn the_ledger_runs_from_charge_to_payment_and_ends_on_the_balance() {
        let db = store();
        let (a, cid) = charge(&db, "T0001", 4.0); // 1,060
        charge(&db, "T0002", 2.0); // 530
        payments::save(&db, &pay(Party::Customer, cid, 60_000, vec![a], "OR-1")).unwrap();
        crate::db::adjustments::save(
            &db,
            &AdjustmentInput {
                party: Party::Customer,
                party_id: cid,
                kind: AdjKind::Minus,
                at: None,
                ref_no: "ADJ-1".into(),
                description: "Rounding".into(),
                amount_cents: 1_000,
            },
        )
        .unwrap();
        let l = page(&db, Party::Customer, cid, 0, 50, now_ms()).unwrap();
        assert_eq!(l.total, 4);
        assert_eq!(
            l.items[0].balance_cents, l.balance_cents,
            "newest line ends on the balance"
        );
        assert_eq!(l.balance_cents, 106_000 + 53_000 - 60_000 - 1_000);
        let paid = l.items.iter().find(|r| r.description == "Payment").unwrap();
        assert_eq!(
            (
                paid.inv_no.as_str(),
                paid.credit_cents,
                paid.or_no.as_str(),
                paid.mode.as_str()
            ),
            ("T0001", 60_000, "OR-1", "Cash")
        );
        assert!(
            l.items
                .iter()
                .any(|r| r.description == "Adjustment -: Rounding" && r.credit_cents == 1_000)
        );
        let oldest = l.items.last().unwrap();
        assert_eq!(
            (
                oldest.inv_no.as_str(),
                oldest.debit_cents,
                oldest.balance_cents
            ),
            ("T0001", 106_000, 106_000)
        );
        let second = page(&db, Party::Customer, cid, 1, 2, now_ms()).unwrap();
        assert_eq!(second.items.len(), 2, "a page at a time");
        assert_eq!(second.items[0], l.items[1]);
    }

    #[test]
    fn a_supplier_ledger_has_its_deliveries_and_returns() {
        let db = store();
        let sid = crate::db::purchases::tests::supplier(&db, "Test Steel");
        let d = crate::db::purchases::save(
            &db,
            &crate::db::purchases::tests::delivery(1, 10.0, 24_000, 26_500),
        )
        .unwrap();
        let line = d.items[0].id;
        crate::db::purchase_returns::save(
            &db,
            &crate::domain::returns::ReturnInput {
                invoice_id: d.id,
                at: None,
                reason: String::new(),
                lines: vec![crate::domain::returns::ReturnLine {
                    item_id: line,
                    qty: 1.0,
                    price_cents: 24_000,
                }],
            },
        )
        .unwrap();
        let l = page(&db, Party::Supplier, sid, 0, 50, now_ms()).unwrap();
        assert_eq!(l.name, "Test Steel");
        assert_eq!(
            l.items
                .iter()
                .map(|r| r.description.as_str())
                .collect::<Vec<_>>(),
            vec!["Purchase Return PRT1", "CHARGE"]
        );
        assert_eq!(l.items[0].balance_cents, 216_000);
        assert_eq!(l.balance_cents, 216_000);
    }
}
