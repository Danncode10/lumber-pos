//! Stock Movement rules: one item's ledger with a running balance, like the old program's
//! Stock Movement screen (`ledger1`): Date | Inv. No. | Customer / Supplier | Price | Qty-in |
//! Qty-out | Avail Bal. | Agent | Sec no. | Encoder, starting with a "Beg. Bal" line.
//!
//! Unlike the old screen, viewing the ledger never changes the item's Stock on Hand: when the
//! balance and Stock on Hand disagree, the difference is shown instead.

use super::money::Cents;
use super::report::{csv_money, csv_qty, csv_text, local_date_time};
use serde::Serialize;

/// Quantities are kept to 3 decimals (kilos, metres), like `products.stock`.
/// Never -0 (an empty sum or a tiny minus rounds to it), which would show as "-0.00".
pub fn round_qty(q: f64) -> f64 {
    (q * 1000.0).round() / 1000.0 + 0.0
}

/// A balance that is off by less than this is the same balance (floating point noise).
const SAME: f64 = 0.0005;

/// What a stored stock change was, in the old program's words where it has them
/// (`SALES`, `Dlvry` in its ledger).
pub fn kind_label(reason: &str) -> &'static str {
    match reason {
        "sale" => "SALES",
        "receive" => "Dlvry",
        "delivery" => "Dlvry",
        "delivery_edit" => "Dlvry edited",
        "delivery_delete" => "Dlvry deleted",
        "receive_undo" => "Dlvry deleted",
        "sale_edit" => "SALES edited",
        "sale_delete" => "SALES deleted",
        "count" => "Count",
        // Old system kinds (their `rm` words), loaded with the store's history.
        "transfer_out" => "STK--",
        "transfer_in" => "STK-+",
        "transfer_edit" => "STK edited",
        "transfer_delete" => "STK deleted",
        "sales_return" => "SRTRN",
        "sales_return_edit" => "SRTRN edited",
        "sales_return_delete" => "SRTRN deleted",
        "purchase_return" => "PRTRN",
        "purchase_return_edit" => "PRTRN edited",
        "purchase_return_delete" => "PRTRN deleted",
        "import" => "Old system",
        "initial" => "Opening stock",
        _ => "Other",
    }
}

/// Customer / Supplier of a change made by staff, where there is none: "Stock counted by Ana" (the user,
/// 2026-12-16). Without a name (older lines) it says only what happened. `from_nan`: a NaN item started from 0.
pub fn staff_line(reason: &str, from_nan: bool, who: &str) -> String {
    let what = match reason {
        "count" if from_nan => "Started from 0 (was NaN)",
        "count" => "Stock counted",
        "receive" => "Stock added",
        "initial" => "Opening stock",
        _ => return String::new(),
    };
    if who.trim().is_empty() {
        what.into()
    } else {
        format!("{what} by {}", who.trim())
    }
}

/// One stored change, already matched to its sale or purchase.
#[derive(Debug, Clone, PartialEq)]
pub struct Move {
    /// When it happened: the invoice date of a sale, the date of a purchase, else when it was saved.
    pub at_ms: i64,
    pub reason: String,
    pub delta: f64,
    /// Their "Inv. No.": INV REF NO of a sale (or its slip no.), "Expense #N", or the note.
    pub reference: String,
    pub party: String,
    /// Selling price of a sale line, unit cost of a purchase line; 0 when there is none.
    pub price_cents: Cents,
    pub agent: String,
    /// Their "Sec no.": our slip (receipt) number of a sale.
    pub sec_no: String,
    pub encoder: String,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LedgerRow {
    pub at_ms: i64,
    pub reference: String,
    pub party: String,
    pub price_cents: Cents,
    pub qty_in: f64,
    pub qty_out: f64,
    /// "Avail Bal." after this line.
    pub balance: f64,
    pub agent: String,
    pub sec_no: String,
    pub encoder: String,
    /// What it was (SALES, Dlvry, Count…): extra column at the end, not in the old screen.
    pub kind: String,
    /// The first line: the balance before the period ("Beg. Bal").
    pub opening: bool,
}

/// The ledger: a "Beg. Bal" line with `opening`, then every move in order with its running balance.
/// `moves` must already be sorted by date (oldest first).
pub fn ledger(opening: f64, from_ms: i64, moves: &[Move]) -> Vec<LedgerRow> {
    let mut balance = round_qty(opening);
    let mut rows = Vec::with_capacity(moves.len() + 1);
    rows.push(LedgerRow {
        at_ms: from_ms,
        reference: "Beg. Bal".into(),
        party: String::new(),
        price_cents: 0,
        qty_in: 0.0,
        qty_out: 0.0,
        balance,
        agent: String::new(),
        sec_no: String::new(),
        encoder: String::new(),
        kind: String::new(),
        opening: true,
    });
    for m in moves {
        balance = round_qty(balance + m.delta);
        rows.push(LedgerRow {
            at_ms: m.at_ms,
            reference: m.reference.clone(),
            party: m.party.clone(),
            price_cents: m.price_cents,
            qty_in: if m.delta > 0.0 {
                round_qty(m.delta)
            } else {
                0.0
            },
            qty_out: if m.delta < 0.0 {
                round_qty(-m.delta)
            } else {
                0.0
            },
            balance,
            agent: m.agent.clone(),
            sec_no: m.sec_no.clone(),
            encoder: m.encoder.clone(),
            kind: kind_label(&m.reason).into(),
            opening: false,
        });
    }
    rows
}

/// Stock on Hand minus the ledger's balance, or `None` when they agree.
pub fn difference(balance: f64, stock_on_hand: f64) -> Option<f64> {
    let d = round_qty(stock_on_hand - balance);
    (d.abs() >= SAME).then_some(d)
}

/// CSV of a ledger, in the screen's column order and the screen's order: newest line first, Beg. Bal last.
pub fn csv(rows: &[LedgerRow], tz_offset_min: i32) -> String {
    let mut out = String::from(
        "Date,Inv. No.,Customer / Supplier,Price,Qty-in,Qty-out,Avail Bal.,Agent,Sec no.,Encoder,Type\n",
    );
    for r in rows.iter().rev() {
        let (date, _) = local_date_time(r.at_ms, tz_offset_min);
        let line = [
            date,
            csv_text(&r.reference),
            csv_text(&r.party),
            if r.opening {
                String::new()
            } else {
                csv_money(r.price_cents)
            },
            csv_qty(r.qty_in),
            csv_qty(r.qty_out),
            csv_qty(r.balance),
            csv_text(&r.agent),
            csv_text(&r.sec_no),
            csv_text(&r.encoder),
            csv_text(&r.kind),
        ];
        out.push_str(&line.join(","));
        out.push('\n');
    }
    out
}

/// File name for a ledger CSV: `stock-movement-<code>.csv`, the code reduced to safe characters.
pub fn csv_file_name(sku: &str) -> String {
    let safe: String = sku
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '-' {
                c
            } else {
                '_'
            }
        })
        .take(40)
        .collect();
    format!(
        "stock-movement-{}.csv",
        if safe.is_empty() { "item" } else { &safe }
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn nothing_before_the_period_is_zero_not_minus_zero() {
        let empty: f64 = Vec::<f64>::new().into_iter().sum();
        let rows = ledger(empty, 0, &[]);
        assert!(rows[0].balance.is_sign_positive(), "Beg. Bal showed -0.00");
        assert!(round_qty(-0.0004).is_sign_positive());
    }

    fn mv(at_ms: i64, reason: &str, delta: f64) -> Move {
        Move {
            at_ms,
            reason: reason.into(),
            delta,
            reference: format!("R{at_ms}"),
            party: String::new(),
            price_cents: 0,
            agent: String::new(),
            sec_no: String::new(),
            encoder: String::new(),
        }
    }

    #[test]
    fn the_running_balance_starts_from_the_beginning_balance() {
        let rows = ledger(
            10.0,
            100,
            &[
                mv(200, "sale", -3.0),
                mv(300, "receive", 5.5),
                mv(400, "sale", -0.25),
            ],
        );
        assert_eq!(rows.len(), 4);
        assert!(rows[0].opening);
        assert_eq!(
            (rows[0].reference.as_str(), rows[0].balance),
            ("Beg. Bal", 10.0)
        );
        let b: Vec<(f64, f64, f64)> = rows[1..]
            .iter()
            .map(|r| (r.qty_in, r.qty_out, r.balance))
            .collect();
        assert_eq!(
            b,
            vec![(0.0, 3.0, 7.0), (5.5, 0.0, 12.5), (0.0, 0.25, 12.25)]
        );
        assert_eq!(rows[1].kind, "SALES");
        assert_eq!(rows[2].kind, "Dlvry");
    }

    #[test]
    fn decimals_do_not_drift() {
        let moves: Vec<Move> = (0..10).map(|i| mv(i, "sale", -0.1)).collect();
        let rows = ledger(1.0, 0, &moves);
        assert_eq!(rows.last().unwrap().balance, 0.0);
    }

    #[test]
    fn a_difference_is_only_reported_when_it_is_real() {
        assert_eq!(difference(12.25, 12.25), None);
        assert_eq!(difference(12.25, 12.2501), None);
        assert_eq!(difference(10.0, 12.0), Some(2.0));
        assert_eq!(difference(10.0, 9.5), Some(-0.5));
    }

    #[test]
    fn reasons_read_in_the_old_words() {
        assert_eq!(kind_label("sale"), "SALES");
        assert_eq!(kind_label("receive"), "Dlvry");
        assert_eq!(staff_line("count", false, "Ana"), "Stock counted by Ana");
        assert_eq!(staff_line("count", true, ""), "Started from 0 (was NaN)");
        assert_eq!(staff_line("receive", false, " "), "Stock added");
        assert_eq!(staff_line("sale_edit", false, "Ana"), "");
        assert_eq!(kind_label("import"), "Old system");
        assert_eq!(kind_label("whatever"), "Other");
    }

    #[test]
    fn csv_has_the_old_columns_and_a_blank_price_on_the_beginning_line() {
        let mut m = mv(86_400_000, "sale", -2.0);
        m.price_cents = 25_050;
        m.party = "=SAMPLE".into();
        let text = csv(&ledger(5.0, 0, &[m]), 0);
        let lines: Vec<&str> = text.lines().collect();
        assert!(
            lines[0]
                .starts_with("Date,Inv. No.,Customer / Supplier,Price,Qty-in,Qty-out,Avail Bal.")
        );
        // Newest first, like the screen; Beg. Bal last.
        assert_eq!(
            lines[1],
            "1970-01-02,R86400000,'=SAMPLE,250.50,0,2,3,,,,SALES"
        );
        assert_eq!(lines[2], "1970-01-01,Beg. Bal,,,0,0,5,,,,");
    }

    #[test]
    fn file_names_are_safe() {
        assert_eq!(csv_file_name("TOO25661"), "stock-movement-TOO25661.csv");
        assert_eq!(csv_file_name("../a b"), "stock-movement-___a_b.csv");
        assert_eq!(csv_file_name(""), "stock-movement-item.csv");
    }
}
