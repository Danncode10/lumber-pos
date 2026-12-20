//! Transaction → Edit/Delete Payment ▸ Customer / Supplier (the old `edpymnt1` / `edpymnts`): every invoice
//! paid, newest first, searchable; Update changes one (its Amount, and the payment's date, mode, bank, check and
//! OR Number, which every invoice of that Payment ID shares, like theirs); Delete takes one invoice off its payment
//! (the payment goes when its last invoice does). Balances follow, as they are always total − payments.

use super::{Db, now_ms};
use crate::domain::money::{Cents, pesos};
use crate::domain::parties::Party;
use crate::domain::payments::{PayMode, PaymentInput, clean, is_pdc};
use crate::error::{AppError, AppResult};
use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};

/// One row of their grid: Trandate | Inv. no | Customer | Amount | M O P | Bank Name | Check No. | Check Date |
/// Orno | Remarks.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PaidRow {
    pub line_id: i64,
    pub payment_id: i64,
    pub paid_at: i64,
    pub inv_ref: String,
    pub party_name: String,
    pub amount_cents: Cents,
    pub mode: String,
    pub bank: String,
    pub check_no: String,
    pub check_date: Option<i64>,
    pub or_no: String,
    /// "PDC" for a check dated after the payment.
    pub remarks: String,
    /// The most this line can be: the invoice's balance plus this line.
    pub max_cents: Cents,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PaidPage {
    pub items: Vec<PaidRow>,
    pub total: i64,
}

/// Update: the line's Amount, and the details its payment shares with its other invoices.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PaidEdit {
    pub line_id: i64,
    pub paid_at: i64,
    pub mode: PayMode,
    #[serde(default)]
    pub bank: String,
    #[serde(default)]
    pub check_no: String,
    #[serde(default)]
    pub check_date: Option<i64>,
    #[serde(default)]
    pub or_no: String,
    pub amount_cents: Cents,
}

const MAX_PAGE: i64 = 200;

fn invoice_sql(party: Party) -> (&'static str, &'static str) {
    match party {
        Party::Customer => ("sales", "sale_id"),
        Party::Supplier => ("purchases", "purchase_id"),
    }
}

fn select(party: Party) -> String {
    let (table, col) = invoice_sql(party);
    // A Sales Return also comes off the invoice's balance.
    let returned = match party {
        Party::Customer => {
            "COALESCE((SELECT SUM(r.total_cents) FROM sales_returns r WHERE r.sale_id = l.sale_id), 0)"
        }
        Party::Supplier => {
            "COALESCE((SELECT SUM(r.total_cents) FROM purchase_returns r WHERE r.purchase_id = l.purchase_id), 0)"
        }
    };
    format!(
        "SELECT l.id, p.id, p.paid_at, i.inv_ref, p.party_name, l.amount_cents, p.mode, p.bank, p.check_no,
                p.check_date, p.or_no,
                i.total_cents - COALESCE((SELECT SUM(x.amount_cents) FROM payment_lines x WHERE x.{col} = l.{col}), 0)
                  + l.amount_cents - {returned}
           FROM payment_lines l
           JOIN payments p ON p.id = l.payment_id
           JOIN {table} i ON i.id = l.{col}
          WHERE p.party = ?1"
    )
}

fn row(r: &rusqlite::Row<'_>) -> rusqlite::Result<PaidRow> {
    let paid_at: i64 = r.get(2)?;
    let check_date: Option<i64> = r.get(9)?;
    Ok(PaidRow {
        line_id: r.get(0)?,
        payment_id: r.get(1)?,
        paid_at,
        inv_ref: r.get(3)?,
        party_name: r.get(4)?,
        amount_cents: r.get(5)?,
        mode: r.get(6)?,
        bank: r.get(7)?,
        check_no: r.get(8)?,
        check_date,
        or_no: r.get(10)?,
        remarks: if is_pdc(paid_at, check_date) {
            "PDC".into()
        } else {
            String::new()
        },
        max_cents: r.get(11)?,
    })
}

/// Every invoice paid, newest first; Search matches the name, Inv. no, OR Number or Check No.
pub fn list(db: &Db, party: Party, query: &str, offset: i64, limit: i64) -> AppResult<PaidPage> {
    let conn = db.conn();
    let q = query.trim();
    let pattern = format!(
        "%{}%",
        q.replace('\\', "\\\\")
            .replace('%', "\\%")
            .replace('_', "\\_")
    );
    let filter = "(?2 = '%%' OR p.party_name LIKE ?2 ESCAPE '\\' OR i.inv_ref LIKE ?2 ESCAPE '\\'
                   OR p.or_no LIKE ?2 ESCAPE '\\' OR p.check_no LIKE ?2 ESCAPE '\\')";
    let base = select(party);
    let (table, col) = invoice_sql(party);
    let total: i64 = conn.query_row(
        &format!(
            "SELECT COUNT(*) FROM payment_lines l JOIN payments p ON p.id = l.payment_id
               JOIN {table} i ON i.id = l.{col} WHERE p.party = ?1 AND {filter}"
        ),
        params![party.as_str(), pattern],
        |r| r.get(0),
    )?;
    let items = conn
        .prepare(&format!(
            "{base} AND {filter} ORDER BY p.paid_at DESC, l.id DESC LIMIT ?3 OFFSET ?4"
        ))?
        .query_map(
            params![
                party.as_str(),
                pattern,
                limit.clamp(1, MAX_PAGE),
                offset.max(0)
            ],
            row,
        )?
        .collect::<Result<_, _>>()?;
    Ok(PaidPage { items, total })
}

fn load(conn: &Connection, party: Party, line_id: i64) -> AppResult<(PaidRow, i64)> {
    conn.query_row(
        &format!("{} AND l.id = ?2", select(party)),
        params![party.as_str(), line_id],
        |r| Ok((row(r)?, r.get::<_, i64>(1)?)),
    )
    .optional()?
    .ok_or_else(|| AppError::not_found("That payment is no longer saved: search again."))
}

/// Update one row: refused like Save (OR Number once, check boxes, no future date) and when the Amount is more
/// than the invoice's balance. "Check Number Already Exist" like theirs: one check number per customer/supplier.
pub fn update(db: &Db, party: Party, edit: &PaidEdit) -> AppResult<PaidRow> {
    let mut conn = db.conn();
    let tx = conn.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
    let (before, payment_id) = load(&tx, party, edit.line_id)?;
    let party_id: i64 = tx.query_row(
        "SELECT party_id FROM payments WHERE id = ?1",
        [payment_id],
        |r| r.get(0),
    )?;
    let c = clean(
        &PaymentInput {
            party,
            party_id,
            paid_at: Some(edit.paid_at),
            mode: edit.mode,
            bank: edit.bank.clone(),
            check_no: edit.check_no.clone(),
            check_date: edit.check_date,
            or_no: edit.or_no.clone(),
            amount_cents: edit.amount_cents,
            invoices: vec![edit.line_id],
            parts: vec![],
            allow_over: false,
        },
        now_ms(),
    )
    .map_err(|e| match e.user_message().as_str() {
        "Type the TOTAL PAYMENT." => AppError::invalid("Type the Amount."),
        _ => e,
    })?;
    if edit.amount_cents > before.max_cents {
        return Err(AppError::invalid(format!(
            "The Amount ₱{} is more than INV REF NO {}'s balance (₱{}).",
            pesos(edit.amount_cents),
            before.inv_ref,
            pesos(before.max_cents)
        )));
    }
    if !c.or_no.is_empty() {
        let used: Option<i64> = tx
            .query_row(
                "SELECT id FROM payments WHERE party = ?1 AND or_no = ?2 COLLATE NOCASE AND id <> ?3",
                params![party.as_str(), c.or_no, payment_id],
                |r| r.get(0),
            )
            .optional()?;
        if let Some(id) = used {
            return Err(AppError::invalid(format!(
                "OR Number {} is already used (Payment ID {id}).",
                c.or_no
            )));
        }
    }
    check_unused(&tx, party, party_id, &c.check_no, Some(payment_id))?;
    tx.execute(
        "UPDATE payment_lines SET amount_cents = ?2 WHERE id = ?1",
        params![edit.line_id, edit.amount_cents],
    )?;
    tx.execute(
        "UPDATE payments SET paid_at = ?2, mode = ?3, bank = ?4, check_no = ?5, check_date = ?6, or_no = ?7,
                amount_cents = (SELECT SUM(amount_cents) FROM payment_lines WHERE payment_id = ?1)
          WHERE id = ?1",
        params![payment_id, c.paid_at, c.mode.as_str(), c.bank, c.check_no, c.check_date, c.or_no],
    )?;
    let (after, _) = load(&tx, party, edit.line_id)?;
    tx.commit()?;
    log::info!("payment {payment_id} line {} updated", edit.line_id);
    Ok(after)
}

/// Their "Check Number Already Exist": a check number is used once per customer / supplier.
pub(crate) fn check_unused(
    conn: &Connection,
    party: Party,
    party_id: i64,
    check_no: &str,
    except: Option<i64>,
) -> AppResult<()> {
    if check_no.is_empty() {
        return Ok(());
    }
    let used: Option<i64> = conn
        .query_row(
            "SELECT id FROM payments WHERE party = ?1 AND party_id = ?2 AND mode = 'Check'
                AND check_no = ?3 COLLATE NOCASE AND id <> ?4",
            params![party.as_str(), party_id, check_no, except.unwrap_or(0)],
            |r| r.get(0),
        )
        .optional()?;
    match used {
        Some(id) => Err(AppError::invalid(format!(
            "Check Number {check_no} Already Exist (Payment ID {id})."
        ))),
        None => Ok(()),
    }
}

/// Delete one row: the invoice gets its balance back; the payment goes with its last invoice.
pub fn delete(db: &Db, party: Party, line_id: i64) -> AppResult<()> {
    let mut conn = db.conn();
    let tx = conn.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
    let (_, payment_id) = load(&tx, party, line_id)?;
    tx.execute("DELETE FROM payment_lines WHERE id = ?1", [line_id])?;
    let left: Option<Cents> = tx.query_row(
        "SELECT SUM(amount_cents) FROM payment_lines WHERE payment_id = ?1",
        [payment_id],
        |r| r.get(0),
    )?;
    match left {
        Some(sum) => tx.execute(
            "UPDATE payments SET amount_cents = ?2 WHERE id = ?1",
            params![payment_id, sum],
        )?,
        None => tx.execute("DELETE FROM payments WHERE id = ?1", [payment_id])?,
    };
    tx.commit()?;
    log::info!("payment {payment_id} line {line_id} deleted");
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::payments::{
        self,
        tests::{charge, pay, store},
        unpaid,
    };

    const DAY: i64 = 86_400_000;

    fn two_invoices_paid() -> (Db, i64, i64, i64) {
        let db = store();
        let (a, cid) = charge(&db, "T0001", 2.0); // 530
        let (b, _) = charge(&db, "T0002", 4.0); // 1,060
        payments::save(&db, &pay(Party::Customer, cid, 80_000, vec![a, b], "OR-1")).unwrap(); // 530 + 270
        (db, cid, a, b)
    }

    fn edit_of(row: &PaidRow, amount: Cents) -> PaidEdit {
        PaidEdit {
            line_id: row.line_id,
            paid_at: row.paid_at,
            mode: PayMode::Cash,
            bank: String::new(),
            check_no: String::new(),
            check_date: None,
            or_no: row.or_no.clone(),
            amount_cents: amount,
        }
    }

    #[test]
    fn lists_each_invoice_paid_newest_first_and_searches() {
        let (db, _, _, _) = two_invoices_paid();
        let page = list(&db, Party::Customer, "", 0, 50).unwrap();
        assert_eq!(page.total, 2);
        assert_eq!(
            page.items
                .iter()
                .map(|r| (r.inv_ref.as_str(), r.amount_cents, r.max_cents))
                .collect::<Vec<_>>(),
            vec![("T0002", 27_000, 106_000), ("T0001", 53_000, 53_000)]
        );
        assert_eq!(list(&db, Party::Customer, "t0001", 0, 50).unwrap().total, 1);
        assert_eq!(list(&db, Party::Customer, "or-1", 0, 50).unwrap().total, 2);
        assert_eq!(list(&db, Party::Supplier, "", 0, 50).unwrap().total, 0);
    }

    #[test]
    fn update_changes_the_amount_and_the_payment_details_balances_follow() {
        let (db, cid, _, b) = two_invoices_paid();
        let row = list(&db, Party::Customer, "T0002", 0, 50)
            .unwrap()
            .items
            .remove(0);
        let mut e = edit_of(&row, 100_000);
        e.mode = PayMode::Check;
        e.bank = "Test Bank".into();
        e.check_no = "0001".into();
        e.check_date = Some(row.paid_at + 10 * DAY);
        e.or_no = "OR-2".into();
        let after = update(&db, Party::Customer, &e).unwrap();
        assert_eq!(
            (
                after.amount_cents,
                after.remarks.as_str(),
                after.or_no.as_str()
            ),
            (100_000, "PDC", "OR-2")
        );
        let open = unpaid(&db, Party::Customer, cid).unwrap();
        assert_eq!(
            open.iter().find(|o| o.id == b).map(|o| o.balance_cents),
            Some(6_000)
        );
        // The other invoice of the same Payment ID shares the details; the payment's total follows.
        let other = list(&db, Party::Customer, "T0001", 0, 50)
            .unwrap()
            .items
            .remove(0);
        assert_eq!(
            (other.mode.as_str(), other.or_no.as_str()),
            ("Check", "OR-2")
        );
        let total: Cents = db
            .conn()
            .query_row("SELECT amount_cents FROM payments", [], |r| r.get(0))
            .unwrap();
        assert_eq!(total, 153_000);
    }

    #[test]
    fn update_refuses_too_much_a_used_or_or_check_and_keeps_everything() {
        let (db, cid, a, _) = two_invoices_paid();
        let (c, _) = charge(&db, "T0003", 1.0); // 265
        let mut chk = pay(Party::Customer, cid, 26_500, vec![c], "OR-9");
        chk.mode = PayMode::Check;
        chk.bank = "Test Bank".into();
        chk.check_no = "777".into();
        chk.check_date = Some(now_ms());
        payments::save(&db, &chk).unwrap();
        let row = list(&db, Party::Customer, "T0002", 0, 50)
            .unwrap()
            .items
            .remove(0);
        let err = update(&db, Party::Customer, &edit_of(&row, 106_001))
            .unwrap_err()
            .user_message();
        assert!(
            err.contains("more than INV REF NO T0002's balance (₱1,060.00)"),
            "{err}"
        );
        let mut e = edit_of(&row, 27_000);
        e.or_no = "or-9".into();
        assert!(
            update(&db, Party::Customer, &e)
                .unwrap_err()
                .user_message()
                .contains("OR Number or-9 is already used")
        );
        let mut e = edit_of(&row, 27_000);
        e.mode = PayMode::Check;
        e.bank = "Test Bank".into();
        e.check_no = "777".into();
        e.check_date = Some(row.paid_at);
        assert!(
            update(&db, Party::Customer, &e)
                .unwrap_err()
                .user_message()
                .contains("Check Number 777 Already Exist")
        );
        assert!(
            update(&db, Party::Customer, &edit_of(&row, 0))
                .unwrap_err()
                .user_message()
                .contains("Type the Amount")
        );
        assert_eq!(
            payments::paid_on(&db.conn(), Party::Customer, a).unwrap(),
            53_000
        );
        assert_eq!(
            list(&db, Party::Customer, "T0002", 0, 50).unwrap().items[0].amount_cents,
            27_000
        );
    }

    #[test]
    fn delete_gives_the_balance_back_and_the_last_line_takes_the_payment() {
        let (db, cid, a, _) = two_invoices_paid();
        let rows = list(&db, Party::Customer, "", 0, 50).unwrap().items;
        delete(&db, Party::Customer, rows[0].line_id).unwrap();
        let total: Cents = db
            .conn()
            .query_row("SELECT amount_cents FROM payments", [], |r| r.get(0))
            .unwrap();
        assert_eq!(total, 53_000);
        assert_eq!(unpaid(&db, Party::Customer, cid).unwrap().len(), 1);
        assert!(
            delete(&db, Party::Supplier, rows[1].line_id).is_err(),
            "a customer's row is not a supplier's"
        );
        delete(&db, Party::Customer, rows[1].line_id).unwrap();
        let n: i64 = db
            .conn()
            .query_row("SELECT COUNT(*) FROM payments", [], |r| r.get(0))
            .unwrap();
        assert_eq!(n, 0);
        assert_eq!(
            payments::paid_on(&db.conn(), Party::Customer, a).unwrap(),
            0
        );
        assert!(
            delete(&db, Party::Customer, rows[1].line_id)
                .unwrap_err()
                .user_message()
                .contains("no longer saved")
        );
    }
}
