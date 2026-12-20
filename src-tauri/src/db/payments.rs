//! Transaction → Payment ▸ Customer / Supplier: the unpaid CHARGE invoices (sales) or deliveries
//! (purchases) of one customer or supplier, and saving a payment on them in one transaction. An
//! invoice's balance is its total less its payment lines; Edit/Delete keep that true.

use super::{Db, now_ms};
use crate::domain::money::Cents;
use crate::domain::parties::Party;
use crate::domain::payments::{
    PayMode, PaymentInput, by_invoice, clean, is_pdc, next_check_no, spread,
};
use crate::error::{AppError, AppResult};
use rusqlite::{Connection, OptionalExtension, params};
use serde::Serialize;

/// One unpaid invoice ("Customers Unpaid Inv"): Inv no., Date, Due, Inv. Total, Paid, Balance.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OpenInvoice {
    pub id: i64,
    pub inv_ref: String,
    pub at: i64,
    pub due_at: i64,
    pub total_cents: Cents,
    pub paid_cents: Cents,
    pub balance_cents: Cents,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PaymentLine {
    pub id: i64,
    pub invoice_id: i64,
    pub inv_ref: String,
    pub amount_cents: Cents,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Payment {
    /// Payment ID.
    pub id: i64,
    pub party: Party,
    pub party_id: i64,
    pub party_name: String,
    pub paid_at: i64,
    pub mode: String,
    pub bank: String,
    pub check_no: String,
    pub check_date: Option<i64>,
    pub or_no: String,
    pub amount_cents: Cents,
    pub pdc: bool,
    pub lines: Vec<PaymentLine>,
}

const MAX_OPEN: i64 = 500;
const DAY_MS: i64 = 86_400_000;

/// Days in a sale's TERMS ("30_DAYS" → 30; DATED_CHK, CASH → 0).
pub fn terms_days(terms: &str) -> i64 {
    let digits: String = terms
        .trim()
        .chars()
        .take_while(char::is_ascii_digit)
        .collect();
    digits.parse().unwrap_or(0)
}

/// The most lines one Statement of Account takes (the same as the unpaid list).
pub(crate) const MAX_OPEN_LINES: usize = 500;

fn open_sql(party: Party) -> &'static str {
    match party {
        Party::Customer => {
            "SELECT s.id, s.inv_ref, s.created_at, s.terms, s.total_cents,
                    COALESCE((SELECT SUM(amount_cents) FROM payment_lines WHERE sale_id = s.id), 0)
                      + COALESCE((SELECT SUM(total_cents) FROM sales_returns WHERE sale_id = s.id), 0) AS paid
               FROM sales s
              WHERE s.customer_id = ?1 AND s.inv_type = 'CHARGE'"
        }
        Party::Supplier => {
            "SELECT p.id, p.inv_ref, p.purchased_at, p.terms_days, p.total_cents,
                    COALESCE((SELECT SUM(amount_cents) FROM payment_lines WHERE purchase_id = p.id), 0)
                      + COALESCE((SELECT SUM(total_cents) FROM purchase_returns WHERE purchase_id = p.id), 0) AS paid
               FROM purchases p
              WHERE p.supplier_id = ?1 AND p.inv_type = 'CHARGE'"
        }
    }
}

fn open_row(party: Party) -> impl Fn(&rusqlite::Row<'_>) -> rusqlite::Result<OpenInvoice> {
    move |r| {
        let at: i64 = r.get(2)?;
        let days = match party {
            Party::Customer => terms_days(&r.get::<_, String>(3)?),
            Party::Supplier => r.get(3)?,
        };
        let total: Cents = r.get(4)?;
        let paid: Cents = r.get(5)?;
        Ok(OpenInvoice {
            id: r.get(0)?,
            inv_ref: r.get(1)?,
            at,
            due_at: at + days * DAY_MS,
            total_cents: total,
            paid_cents: paid,
            balance_cents: total - paid,
        })
    }
}

/// The unpaid invoices of one customer / supplier, oldest first (at most 500).
pub fn unpaid(db: &Db, party: Party, party_id: i64) -> AppResult<Vec<OpenInvoice>> {
    unpaid_with(&db.conn(), party, party_id)
}

fn unpaid_with(conn: &Connection, party: Party, party_id: i64) -> AppResult<Vec<OpenInvoice>> {
    let sql = format!(
        "{} AND paid < {}.total_cents ORDER BY 3, 1 LIMIT {MAX_OPEN}",
        open_sql(party),
        match party {
            Party::Customer => "s",
            Party::Supplier => "p",
        }
    );
    let rows = conn
        .prepare(&sql)?
        .query_map([party_id], open_row(party))?
        .collect::<Result<_, _>>()?;
    Ok(rows)
}

/// Some of one party's CHARGE invoices (paid or not), oldest first: a Statement of Account's lines.
pub(crate) fn invoices_with(
    conn: &Connection,
    party: Party,
    party_id: i64,
    ids: &[i64],
) -> AppResult<Vec<OpenInvoice>> {
    let alias = match party {
        Party::Customer => "s",
        Party::Supplier => "p",
    };
    let list = format!(
        "[{}]",
        ids.iter().map(i64::to_string).collect::<Vec<_>>().join(",")
    );
    let sql = format!(
        "{} AND {alias}.id IN (SELECT value FROM json_each(?2)) ORDER BY 3, 1 LIMIT {MAX_OPEN}",
        open_sql(party)
    );
    let rows = conn
        .prepare(&sql)?
        .query_map(params![party_id, list], open_row(party))?
        .collect::<Result<_, _>>()?;
    Ok(rows)
}

/// The name of an active customer / supplier, or a "no longer in the list" message.
pub(crate) fn name_of(conn: &Connection, party: Party, id: i64) -> AppResult<String> {
    conn.query_row(
        &format!("SELECT name FROM {} WHERE id = ?1", party.table()),
        [id],
        |r| r.get(0),
    )
    .optional()?
    .ok_or_else(|| {
        AppError::not_found(format!("That {} is no longer in the list.", party.as_str()))
    })
}

/// The Check Number offered for a supplier bank: its next number (Setup → Bank Name - Supplier).
pub fn next_check(db: &Db, bank: &str) -> AppResult<String> {
    Ok(db
        .conn()
        .query_row(
            "SELECT number FROM setup_lists WHERE list = 'bank_supplier' AND name = ?1 COLLATE NOCASE AND active = 1",
            [bank.trim()],
            |r| r.get(0),
        )
        .optional()?
        .unwrap_or_default())
}

/// The Payment ID the next payment gets.
pub fn next_id(db: &Db) -> AppResult<i64> {
    Ok(db.conn().query_row(
        "SELECT MAX(COALESCE((SELECT seq FROM sqlite_sequence WHERE name = 'payments'), 0),
                    COALESCE((SELECT MAX(id) FROM payments), 0)) + 1",
        [],
        |r| r.get(0),
    )?)
}

pub(crate) fn get_with(conn: &Connection, id: i64) -> AppResult<Payment> {
    let mut p = conn
        .query_row(
            "SELECT id, party, party_id, party_name, paid_at, mode, bank, check_no, check_date, or_no, amount_cents
               FROM payments WHERE id = ?1",
            [id],
            |r| {
                let party: String = r.get(1)?;
                let paid_at: i64 = r.get(4)?;
                let check_date: Option<i64> = r.get(8)?;
                Ok(Payment {
                    id: r.get(0)?,
                    party: if party == "supplier" { Party::Supplier } else { Party::Customer },
                    party_id: r.get(2)?,
                    party_name: r.get(3)?,
                    paid_at,
                    mode: r.get(5)?,
                    bank: r.get(6)?,
                    check_no: r.get(7)?,
                    check_date,
                    or_no: r.get(9)?,
                    amount_cents: r.get(10)?,
                    pdc: is_pdc(paid_at, check_date),
                    lines: Vec::new(),
                })
            },
        )
        .optional()?
        .ok_or_else(|| AppError::not_found("That payment is no longer saved."))?;
    p.lines = conn
        .prepare(
            "SELECT l.id, COALESCE(l.sale_id, l.purchase_id), COALESCE(s.inv_ref, u.inv_ref, ''), l.amount_cents
               FROM payment_lines l
               LEFT JOIN sales s ON s.id = l.sale_id
               LEFT JOIN purchases u ON u.id = l.purchase_id
              WHERE l.payment_id = ?1 ORDER BY l.id",
        )?
        .query_map([id], |r| Ok(PaymentLine { id: r.get(0)?, invoice_id: r.get(1)?, inv_ref: r.get(2)?, amount_cents: r.get(3)? }))?
        .collect::<Result<_, _>>()?;
    Ok(p)
}

/// Save: the payment and its lines, spread over the picked invoices oldest first, all or nothing.
pub fn save(db: &Db, input: &PaymentInput) -> AppResult<Payment> {
    let now = now_ms();
    let c = clean(input, now)?;
    let mut conn = db.conn();
    let tx = conn.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
    let party = input.party;
    let name = name_of(&tx, party, input.party_id)?;
    if !c.or_no.is_empty() {
        let used: Option<i64> = tx
            .query_row(
                "SELECT id FROM payments WHERE party = ?1 AND or_no = ?2 COLLATE NOCASE",
                params![party.as_str(), c.or_no],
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
    super::payment_edit::check_unused(&tx, party, input.party_id, &c.check_no, None)?;
    // The picked invoices, as saved now (each must still be this party's and unpaid).
    let open = unpaid_with(&tx, party, input.party_id)?;
    let mut picked: Vec<&OpenInvoice> = Vec::with_capacity(input.invoices.len());
    for id in &input.invoices {
        let inv = open.iter().find(|o| o.id == *id).ok_or_else(|| {
            AppError::invalid("An invoice picked is already paid or no longer this one's: pick the invoices again.")
        })?;
        if !picked.iter().any(|p| p.id == inv.id) {
            picked.push(inv);
        }
    }
    picked.sort_by_key(|o| (o.at, o.id));
    let parts = if input.parts.is_empty() {
        let balances: Vec<Cents> = picked.iter().map(|o| o.balance_cents).collect();
        spread(input.amount_cents, &balances)?
    } else {
        let invoices: Vec<(i64, Cents)> = picked.iter().map(|o| (o.id, o.balance_cents)).collect();
        by_invoice(
            input.amount_cents,
            &invoices,
            &input.parts,
            input.allow_over,
        )?
    };

    tx.execute(
        "INSERT INTO payments (party, party_id, party_name, paid_at, mode, bank, check_no, check_date, or_no, amount_cents, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)",
        params![
            party.as_str(),
            input.party_id,
            name,
            c.paid_at,
            c.mode.as_str(),
            c.bank,
            c.check_no,
            c.check_date,
            c.or_no,
            input.amount_cents,
            now
        ],
    )?;
    let id = tx.last_insert_rowid();
    let col = match party {
        Party::Customer => "sale_id",
        Party::Supplier => "purchase_id",
    };
    for (inv, part) in picked.iter().zip(parts).filter(|(_, p)| *p > 0) {
        tx.execute(
            &format!(
                "INSERT INTO payment_lines (payment_id, {col}, amount_cents) VALUES (?1, ?2, ?3)"
            ),
            params![id, inv.id, part],
        )?;
    }
    // A supplier check: the bank's next Check Number moves on (their bank counter).
    if let (Party::Supplier, PayMode::Check, Some(next)) =
        (party, c.mode, next_check_no(&c.check_no))
    {
        tx.execute(
            "UPDATE setup_lists SET number = ?2 WHERE list = 'bank_supplier' AND name = ?1 COLLATE NOCASE",
            params![c.bank, next],
        )?;
    }
    let p = get_with(&tx, id)?;
    tx.commit()?;
    log::info!("payment {} saved", p.id);
    Ok(p)
}

/// What one customer / supplier owes now, and the PDC checks not yet due (Customer's Entry's
/// Avail. Balance and PDC).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Owed {
    pub balance_cents: Cents,
    pub pdc_cents: Cents,
}

pub(crate) fn owed_with(
    conn: &Connection,
    party: Party,
    party_id: i64,
    now: i64,
) -> AppResult<Owed> {
    let sql = match party {
        Party::Customer => {
            "SELECT COALESCE(SUM(total_cents), 0) - COALESCE((SELECT SUM(l.amount_cents) FROM payment_lines l
                      JOIN sales s2 ON s2.id = l.sale_id WHERE s2.customer_id = ?1 AND s2.inv_type = 'CHARGE'), 0)
                    - COALESCE((SELECT SUM(r.total_cents) FROM sales_returns r
                      JOIN sales s3 ON s3.id = r.sale_id WHERE s3.customer_id = ?1 AND s3.inv_type = 'CHARGE'), 0)
               FROM sales WHERE customer_id = ?1 AND inv_type = 'CHARGE'"
        }
        Party::Supplier => {
            "SELECT COALESCE(SUM(total_cents), 0) - COALESCE((SELECT SUM(l.amount_cents) FROM payment_lines l
                      JOIN purchases p2 ON p2.id = l.purchase_id WHERE p2.supplier_id = ?1 AND p2.inv_type = 'CHARGE'), 0)
                    - COALESCE((SELECT SUM(r.total_cents) FROM purchase_returns r
                      JOIN purchases p3 ON p3.id = r.purchase_id WHERE p3.supplier_id = ?1 AND p3.inv_type = 'CHARGE'), 0)
               FROM purchases WHERE supplier_id = ?1 AND inv_type = 'CHARGE'"
        }
    };
    let opening: Cents = conn
        .query_row(
            "SELECT amount_cents FROM opening_balances WHERE party = ?1 AND party_id = ?2",
            params![party.as_str(), party_id],
            |r| r.get(0),
        )
        .optional()?
        .unwrap_or(0);
    let balance: Cents = conn.query_row(sql, [party_id], |r| r.get(0))?;
    let adjusted = super::adjustments::net_with(conn, party, party_id)?;
    let pdc: Cents = conn.query_row(
        "SELECT COALESCE(SUM(amount_cents), 0) FROM payments
          WHERE party = ?1 AND party_id = ?2 AND mode = 'Check' AND check_date > ?3",
        params![party.as_str(), party_id, now],
        |r| r.get(0),
    )?;
    Ok(Owed {
        balance_cents: opening + balance + adjusted,
        pdc_cents: pdc,
    })
}

pub fn owed(db: &Db, party: Party, party_id: i64) -> AppResult<Owed> {
    owed_with(&db.conn(), party, party_id, now_ms())
}

/// Payments on one sale (or delivery), for the edit screens: a total that would go below them is refused.
pub(crate) fn paid_on(conn: &Connection, party: Party, invoice_id: i64) -> AppResult<Cents> {
    let col = match party {
        Party::Customer => "sale_id",
        Party::Supplier => "purchase_id",
    };
    Ok(conn.query_row(
        &format!("SELECT COALESCE(SUM(amount_cents), 0) FROM payment_lines WHERE {col} = ?1"),
        [invoice_id],
        |r| r.get(0),
    )?)
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;
    use crate::db::products::{self, tests::cement};
    use crate::db::purchases::{
        self,
        tests::{delivery, supplier},
    };
    use crate::db::sales::{CartLine, CheckoutInput, checkout};
    use crate::domain::invoice::{InvType, InvoiceInput, PriceLevel};
    use crate::domain::sale::{Discount, PaymentInput as SalePay, PaymentMethod};

    /// A CHARGE invoice of `sacks` cement (₱265 each) to Sample Builders; returns (sale id, customer id).
    pub fn charge(db: &Db, no: &str, sacks: f64) -> (i64, i64) {
        let s = checkout(
            db,
            &CheckoutInput {
                discount_below_cost_ok: false,
                lines: vec![CartLine {
                    adjust: Default::default(),
                    level: PriceLevel::Retail,
                    product_id: 1,
                    qty: sacks,
                }],
                discount: Discount::default(),
                payment: SalePay {
                    method: PaymentMethod::Cash,
                    tendered_cents: 0,
                    reference: String::new(),
                },
                customer: "Sample Builders".into(),
                with_vat: true,
                invoice: Some(InvoiceInput {
                    inv_ref: no.into(),
                    inv_type: InvType::Charge,
                    terms: "30_DAYS".into(),
                    ..InvoiceInput::default()
                }),
                supervisor: None,
            },
        )
        .unwrap();
        let cid: i64 = db
            .conn()
            .query_row("SELECT customer_id FROM sales WHERE id = ?1", [s.id], |r| {
                r.get(0)
            })
            .unwrap();
        (s.id, cid)
    }

    pub fn pay(
        party: Party,
        party_id: i64,
        amount: Cents,
        invoices: Vec<i64>,
        or_no: &str,
    ) -> PaymentInput {
        PaymentInput {
            party,
            party_id,
            paid_at: None,
            mode: PayMode::Cash,
            bank: String::new(),
            check_no: String::new(),
            check_date: None,
            or_no: or_no.into(),
            amount_cents: amount,
            invoices,
            parts: vec![],
            allow_over: false,
        }
    }

    pub fn store() -> Db {
        let db = Db::in_memory().unwrap();
        products::save(&db, &cement()).unwrap();
        db
    }

    #[test]
    fn unpaid_lists_charge_invoices_oldest_first_with_balance_and_due() {
        let db = store();
        let (a, cid) = charge(&db, "T0001", 2.0); // 530
        let (b, _) = charge(&db, "T0002", 4.0); // 1,060
        let open = unpaid(&db, Party::Customer, cid).unwrap();
        assert_eq!(
            open.iter()
                .map(|o| (o.id, o.balance_cents))
                .collect::<Vec<_>>(),
            vec![(a, 53_000), (b, 106_000)]
        );
        assert_eq!(open[0].due_at - open[0].at, 30 * DAY_MS);
        assert_eq!(
            owed(&db, Party::Customer, cid).unwrap().balance_cents,
            159_000
        );
    }

    #[test]
    fn a_payment_is_spread_oldest_first_and_balances_follow() {
        let db = store();
        let (a, cid) = charge(&db, "T0001", 2.0);
        let (b, _) = charge(&db, "T0002", 4.0);
        // Picked newest first: still pays the oldest first.
        let p = save(&db, &pay(Party::Customer, cid, 80_000, vec![b, a], "OR-1")).unwrap();
        assert_eq!(
            p.lines
                .iter()
                .map(|l| (l.inv_ref.as_str(), l.amount_cents))
                .collect::<Vec<_>>(),
            vec![("T0001", 53_000), ("T0002", 27_000)]
        );
        assert_eq!(
            (p.party_name.as_str(), p.mode.as_str()),
            ("Sample Builders", "Cash")
        );
        let open = unpaid(&db, Party::Customer, cid).unwrap();
        assert_eq!(
            open.iter()
                .map(|o| (o.id, o.balance_cents))
                .collect::<Vec<_>>(),
            vec![(b, 79_000)]
        );
        assert_eq!(
            owed(&db, Party::Customer, cid).unwrap().balance_cents,
            79_000
        );
        assert_eq!(next_id(&db).unwrap(), p.id + 1);
    }

    #[test]
    fn one_invoice_paid_by_three_checks_and_an_uneven_split() {
        use crate::domain::payments::InvoicePart;
        let db = store();
        let (a, cid) = charge(&db, "T0001", 2.0); // 530
        let (b, _) = charge(&db, "T0002", 4.0); // 1,060
        let part = |invoice_id, amount_cents| InvoicePart {
            invoice_id,
            amount_cents,
        };
        // Uneven split: ₱100 on the old one, ₱300 on the new one.
        let mut one = pay(Party::Customer, cid, 40_000, vec![a, b], "OR-1");
        one.parts = vec![part(b, 30_000), part(a, 10_000)];
        let p = save(&db, &one).unwrap();
        assert_eq!(
            p.lines
                .iter()
                .map(|l| (l.inv_ref.as_str(), l.amount_cents))
                .collect::<Vec<_>>(),
            vec![("T0001", 10_000), ("T0002", 30_000)]
        );
        // The rest of T0001 (₱430) in two more checks; each pays only part of it.
        for (or, c) in [("OR-2", 20_000), ("OR-3", 23_000)] {
            let mut x = pay(Party::Customer, cid, c, vec![a], or);
            x.parts = vec![part(a, c)];
            save(&db, &x).unwrap();
        }
        let open = unpaid(&db, Party::Customer, cid).unwrap();
        assert_eq!(
            open.iter()
                .map(|o| (o.id, o.balance_cents))
                .collect::<Vec<_>>(),
            vec![(b, 76_000)]
        );
        // Over a balance, or not adding up to the total: refused, nothing saved.
        let mut bad = pay(Party::Customer, cid, 76_001, vec![b], "OR-4");
        bad.parts = vec![part(b, 76_001)];
        assert!(save(&db, &bad).is_err());
        // ...unless the user said yes to "more than the invoice's balance": the supplier/customer is then in credit.
        bad.allow_over = true;
        save(&db, &bad).unwrap();
        assert!(unpaid(&db, Party::Customer, cid).unwrap().is_empty());
        assert_eq!(owed(&db, Party::Customer, cid).unwrap().balance_cents, -1);
        let mut bad = pay(Party::Customer, cid, 50_000, vec![b], "OR-5");
        bad.parts = vec![part(b, 40_000)];
        assert!(save(&db, &bad).is_err());
    }

    #[test]
    fn or_number_once_paid_invoices_and_too_much_are_refused() {
        let db = store();
        let (a, cid) = charge(&db, "T0001", 2.0);
        let (b, _) = charge(&db, "T0002", 2.0);
        save(&db, &pay(Party::Customer, cid, 53_000, vec![a], "OR-1")).unwrap();
        let err = save(&db, &pay(Party::Customer, cid, 1_000, vec![b], "or-1"))
            .unwrap_err()
            .user_message();
        assert!(err.starts_with("OR Number or-1 is already used"), "{err}");
        assert!(
            save(&db, &pay(Party::Customer, cid, 1_000, vec![a], "OR-2"))
                .unwrap_err()
                .user_message()
                .contains("already paid")
        );
        assert!(
            save(&db, &pay(Party::Customer, cid, 53_001, vec![b], "OR-2"))
                .unwrap_err()
                .user_message()
                .contains("more than")
        );
        let n: i64 = db
            .conn()
            .query_row("SELECT COUNT(*) FROM payments", [], |r| r.get(0))
            .unwrap();
        assert_eq!(n, 1);
    }

    #[test]
    fn supplier_check_moves_the_bank_number_and_counts_as_pdc() {
        let db = store();
        let sid = supplier(&db, "Test Steel");
        let d = purchases::save(&db, &delivery(1, 10.0, 24_000, 26_500)).unwrap(); // 2,400 owed
        db.conn()
            .execute("INSERT INTO setup_lists (list, name, number, created_at) VALUES ('bank_supplier', 'Test Bank', '000120', 0)", [])
            .unwrap();
        assert_eq!(next_check(&db, "test bank").unwrap(), "000120");
        let mut input = pay(Party::Supplier, sid, 100_000, vec![d.id], "");
        input.mode = PayMode::Check;
        input.bank = "Test Bank".into();
        input.check_no = "000120".into();
        input.check_date = Some(now_ms() + 30 * DAY_MS);
        let p = save(&db, &input).unwrap();
        assert!(p.pdc);
        assert_eq!(next_check(&db, "Test Bank").unwrap(), "000121");
        let o = owed(&db, Party::Supplier, sid).unwrap();
        assert_eq!((o.balance_cents, o.pdc_cents), (140_000, 100_000));
    }

    #[test]
    fn terms_days_reads_their_terms() {
        assert_eq!(
            (
                terms_days("30_DAYS"),
                terms_days("DATED_CHK"),
                terms_days("CASH")
            ),
            (30, 0, 0)
        );
    }
}
