//! Stock Movement: one item's stored stock changes, matched to their sale or purchase
//! (`domain::stock` builds the ledger). No new table: `stock_moves` already records every change.

use super::Db;
use super::products::NAN_NOTE;
use crate::domain::customers::WALK_IN;
use crate::domain::stock::{
    LedgerRow, Move, difference, kind_label, ledger, round_qty, staff_line,
};
use crate::error::{AppError, AppResult};
use rusqlite::{Connection, params};
use serde::Serialize;

/// Most ledger lines sent to the screen, the newest (older ones are added into Beg. Bal; the CSV has every line).
pub const MAX_LEDGER_ROWS: usize = 1000;

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LedgerItem {
    pub id: i64,
    pub sku: String,
    pub name: String,
    pub unit: String,
    pub stock: f64,
    /// False = NaN (not counted yet).
    pub stock_counted: bool,
    /// Cash Price and Unit Price now, for Price history.
    pub price_cents: i64,
    pub cost_cents: i64,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StockLedger {
    pub item: LedgerItem,
    /// "Beg. Bal" first, then the period's lines (at most `MAX_LEDGER_ROWS`).
    pub rows: Vec<LedgerRow>,
    /// Lines in the period, also the ones not sent.
    pub total_rows: usize,
    /// Balance at the end of the period.
    pub closing: f64,
    /// Stock on Hand minus the balance of every line ever; `None` when they agree.
    pub difference: Option<f64>,
}

/// Every stock change of one item, oldest first, with the date, reference, customer, price and
/// encoder of its sale or purchase.
fn moves(conn: &Connection, product_id: i64) -> AppResult<Vec<Move>> {
    let mut stmt = conn.prepare(
        "SELECT sm.id, sm.delta, sm.reason, sm.note, sm.created_at,
                s.id, s.created_at, s.inv_ref, s.receipt_no, s.customer, s.encoded_by,
                e.id, e.spent_at, e.note, sm.party, sm.price_cents,
                COALESCE(NULLIF(sm.encoder, ''), p.encoded_by, ''), COALESCE(u.staff_name, ''), COALESCE(s.agent, '')
           FROM stock_moves sm
           LEFT JOIN sales s ON sm.reason = 'sale' AND s.receipt_no = sm.note
           LEFT JOIN purchases p ON sm.reason = 'delivery' AND p.inv_ref = sm.note COLLATE NOCASE
           LEFT JOIN users u ON u.username = COALESCE(NULLIF(sm.encoder, ''), p.encoded_by)
           LEFT JOIN expenses e ON sm.reason = 'receive' AND sm.note LIKE 'Expense #%'
                AND e.id = CAST(substr(sm.note, 10) AS INTEGER)
          WHERE sm.product_id = ?1",
    )?;
    struct Raw {
        id: i64,
        delta: f64,
        reason: String,
        note: String,
        saved_at: i64,
        party: String,
        price_cents: i64,
        encoder: String,
        staff: String,
        agent: String,
        sale: Option<(i64, i64, String, String, String, String)>,
        expense: Option<(i64, i64, String)>,
    }
    let raws: Vec<Raw> = stmt
        .query_map([product_id], |r| {
            let sale_id: Option<i64> = r.get(5)?;
            let exp_id: Option<i64> = r.get(11)?;
            Ok(Raw {
                id: r.get(0)?,
                delta: r.get(1)?,
                reason: r.get(2)?,
                note: r.get(3)?,
                saved_at: r.get(4)?,
                party: r.get(14)?,
                price_cents: r.get(15)?,
                encoder: r.get(16)?,
                staff: r.get(17)?,
                agent: r.get(18)?,
                sale: match sale_id {
                    Some(id) => Some((id, r.get(6)?, r.get(7)?, r.get(8)?, r.get(9)?, r.get(10)?)),
                    None => None,
                },
                expense: match exp_id {
                    Some(id) => Some((id, r.get(12)?, r.get(13)?)),
                    None => None,
                },
            })
        })?
        .collect::<Result<_, _>>()?;

    // Price of the line that made the move (the closest quantity if one item is on two lines).
    let mut sale_price = conn.prepare(
        "SELECT price_cents FROM sale_items WHERE sale_id = ?1 AND product_id = ?2
          ORDER BY ABS(qty + ?3), id LIMIT 1",
    )?;
    let mut buy_price = conn.prepare(
        "SELECT unit_cost_cents FROM expense_items WHERE expense_id = ?1 AND product_id = ?2
          ORDER BY ABS(qty - ?3), id LIMIT 1",
    )?;
    let mut out = Vec::with_capacity(raws.len());
    let mut order = Vec::with_capacity(raws.len());
    for raw in raws {
        let m = match (&raw.sale, &raw.expense) {
            (Some((sale_id, at, inv_ref, receipt_no, customer, encoder)), _) => Move {
                at_ms: *at,
                reason: raw.reason.clone(),
                delta: raw.delta,
                reference: if inv_ref.is_empty() {
                    receipt_no.clone()
                } else {
                    inv_ref.clone()
                },
                party: if customer.trim().is_empty() {
                    WALK_IN.into()
                } else {
                    customer.clone()
                },
                price_cents: sale_price
                    .query_row(params![sale_id, product_id, raw.delta], |r| r.get(0))
                    .unwrap_or(0),
                agent: raw.agent.clone(),
                sec_no: receipt_no.clone(),
                encoder: encoder.clone(),
            },
            (None, Some((exp_id, at, note))) => Move {
                at_ms: *at,
                reason: raw.reason.clone(),
                delta: raw.delta,
                reference: raw.note.clone(),
                party: note.clone(),
                price_cents: buy_price
                    .query_row(params![exp_id, product_id, raw.delta], |r| r.get(0))
                    .unwrap_or(0),
                agent: String::new(),
                sec_no: String::new(),
                encoder: String::new(),
            },
            (None, None) => Move {
                at_ms: raw.saved_at,
                reason: raw.reason.clone(),
                delta: raw.delta,
                reference: if raw.note.trim().is_empty() {
                    kind_label(&raw.reason).to_string()
                } else {
                    raw.note.clone()
                },
                party: if raw.party.is_empty() {
                    let who = if raw.staff.is_empty() {
                        &raw.encoder
                    } else {
                        &raw.staff
                    };
                    staff_line(&raw.reason, raw.note == NAN_NOTE, who)
                } else {
                    raw.party.clone()
                },
                price_cents: raw.price_cents,
                agent: String::new(),
                sec_no: String::new(),
                encoder: raw.encoder.clone(),
            },
        };
        order.push((m.at_ms, raw.id));
        out.push(m);
    }
    // Oldest first; the same moment keeps the order it was saved in.
    let mut idx: Vec<usize> = (0..out.len()).collect();
    idx.sort_by_key(|&i| order[i]);
    Ok(idx.into_iter().map(|i| out[i].clone()).collect())
}

/// The ledger of one item from `from_ms` (inclusive) to `to_ms` (exclusive), for the screen
/// (at most `MAX_LEDGER_ROWS` lines).
pub fn item_ledger(db: &Db, product_id: i64, from_ms: i64, to_ms: i64) -> AppResult<StockLedger> {
    ledger_upto(db, product_id, from_ms, to_ms, MAX_LEDGER_ROWS)
}

/// The same ledger with every line (CSV).
pub fn item_ledger_full(
    db: &Db,
    product_id: i64,
    from_ms: i64,
    to_ms: i64,
) -> AppResult<StockLedger> {
    ledger_upto(db, product_id, from_ms, to_ms, usize::MAX - 1)
}

fn ledger_upto(
    db: &Db,
    product_id: i64,
    from_ms: i64,
    to_ms: i64,
    max_rows: usize,
) -> AppResult<StockLedger> {
    if to_ms <= from_ms {
        return Err(AppError::invalid(
            "Check the dates: \"to\" must be after \"from\".",
        ));
    }
    let conn = db.conn();
    let item = conn
        .query_row(
            "SELECT id, sku, name, unit, stock, stock_counted, price_cents, cost_cents FROM products WHERE id = ?1",
            [product_id],
            |r| {
                Ok(LedgerItem {
                    id: r.get(0)?,
                    sku: r.get(1)?,
                    name: r.get(2)?,
                    unit: r.get(3)?,
                    stock: r.get(4)?,
                    stock_counted: r.get(5)?,
                    price_cents: r.get(6)?,
                    cost_cents: r.get(7)?,
                })
            },
        )
        .map_err(|e| match e {
            rusqlite::Error::QueryReturnedNoRows => {
                AppError::not_found("That item no longer exists.")
            }
            other => other.into(),
        })?;
    let all = moves(&conn, product_id)?;
    let ever: f64 = round_qty(all.iter().map(|m| m.delta).sum());
    let opening: f64 = round_qty(
        all.iter()
            .filter(|m| m.at_ms < from_ms)
            .map(|m| m.delta)
            .sum(),
    );
    let mut period: Vec<Move> = all
        .into_iter()
        .filter(|m| m.at_ms >= from_ms && m.at_ms < to_ms)
        .collect();
    let total_rows = period.len();
    // Too many lines: keep the newest; the older ones go into Beg. Bal (years of history in one item).
    let skip = total_rows.saturating_sub(max_rows);
    let opening = round_qty(opening + period.drain(..skip).map(|m| m.delta).sum::<f64>());
    let rows = ledger(opening, from_ms, &period);
    let closing = rows.last().map_or(opening, |r| r.balance);
    Ok(StockLedger {
        difference: difference(ever, item.stock),
        item,
        rows,
        total_rows,
        closing,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::expenses::{self};
    use crate::db::products::{self, tests::cement};
    use crate::db::sales::{CartLine, CheckoutInput, checkout};
    use crate::domain::expenses::{ExpenseInput, ExpenseItemInput, STOCK_PURCHASE};
    use crate::domain::invoice::InvoiceInput;
    use crate::domain::sale::{Discount, PaymentInput, PaymentMethod};

    const DAY: i64 = 86_400_000;
    const JAN_2026: i64 = 1_767_225_600_000;
    const FAR: i64 = 4_102_444_800_000; // 2100

    fn encode(db: &Db, product_id: i64, qty: f64, inv_ref: &str, sold_at: i64) {
        checkout(
            db,
            &CheckoutInput {
                discount_below_cost_ok: false,
                lines: vec![CartLine {
                    adjust: Default::default(),
                    level: Default::default(),
                    product_id,
                    qty,
                }],
                discount: Discount::default(),
                payment: PaymentInput {
                    method: PaymentMethod::Cash,
                    tendered_cents: 0,
                    reference: String::new(),
                },
                customer: "SAMPLE BUILDERS".into(),
                with_vat: true,
                invoice: Some(InvoiceInput {
                    inv_ref: inv_ref.into(),
                    encoded_by: "ana".into(),
                    sold_at: Some(sold_at),
                    ..InvoiceInput::default()
                }),
                supervisor: None,
            },
        )
        .unwrap();
    }

    /// The opening stock of a new product is saved "now"; date it at the start of 2026.
    fn new_cement(db: &Db) -> i64 {
        let p = products::save(db, &cement()).unwrap(); // 50 sacks
        db.conn()
            .execute(
                "UPDATE stock_moves SET created_at = ?1 WHERE product_id = ?2",
                [JAN_2026, p.id],
            )
            .unwrap();
        p.id
    }

    fn purchase(db: &Db, product_id: i64, qty: f64, spent_at: i64) -> i64 {
        expenses::add(
            db,
            &ExpenseInput {
                spent_at,
                category: STOCK_PURCHASE.into(),
                note: "TEST SUPPLY".into(),
                amount_cents: 0,
                items: vec![ExpenseItemInput {
                    product_id,
                    qty,
                    unit_cost_cents: 24_000,
                    line_total_cents: None,
                }],
            },
        )
        .unwrap()
        .id
    }

    #[test]
    fn every_change_is_in_the_ledger_with_its_running_balance() {
        let db = Db::in_memory().unwrap();
        let id = new_cement(&db);
        let p = products::get(&db, id).unwrap();
        encode(&db, p.id, 2.0, "T0001", JAN_2026 + 10 * DAY);
        let e = purchase(&db, p.id, 20.0, JAN_2026 + 11 * DAY);
        encode(&db, p.id, 5.0, "T0002", JAN_2026 + 12 * DAY);
        expenses::delete(&db, purchase(&db, p.id, 3.0, JAN_2026 + 13 * DAY)).unwrap();

        let l = item_ledger(&db, p.id, 0, FAR).unwrap();
        assert_eq!(l.difference, None, "balance equals Stock on Hand");
        assert_eq!((l.closing, l.item.stock), (63.0, 63.0));
        let lines: Vec<(&str, f64, f64, f64)> = l.rows[1..]
            .iter()
            .map(|r| (r.reference.as_str(), r.qty_in, r.qty_out, r.balance))
            .collect();
        let exp = format!("Expense #{e}");
        assert_eq!(
            &lines[0..4],
            &[
                ("Opening stock", 50.0, 0.0, 50.0),
                ("T0001", 0.0, 2.0, 48.0),
                (exp.as_str(), 20.0, 0.0, 68.0),
                ("T0002", 0.0, 5.0, 63.0),
            ]
        );
        // The deleted purchase: in and back out.
        assert_eq!(lines.len(), 6);
        assert_eq!(lines[5].2, 3.0);
        let sale = &l.rows[2];
        assert_eq!(
            (
                sale.party.as_str(),
                sale.encoder.as_str(),
                sale.kind.as_str()
            ),
            ("SAMPLE BUILDERS", "ana", "SALES")
        );
        assert_eq!(sale.price_cents, 26_500);
        assert!(sale.sec_no.len() > 3, "slip no. in Sec no.");
        let delivery = &l.rows[3];
        assert_eq!(
            (
                delivery.party.as_str(),
                delivery.price_cents,
                delivery.kind.as_str()
            ),
            ("TEST SUPPLY", 24_000, "Dlvry")
        );
    }

    #[test]
    fn a_period_starts_with_the_balance_before_it() {
        let db = Db::in_memory().unwrap();
        let id = new_cement(&db);
        encode(&db, id, 2.0, "T0001", JAN_2026 + 10 * DAY);
        encode(&db, id, 5.0, "T0002", JAN_2026 + 12 * DAY);
        let l = item_ledger(&db, id, JAN_2026 + 12 * DAY, JAN_2026 + 13 * DAY).unwrap();
        assert_eq!(
            (l.rows[0].reference.as_str(), l.rows[0].balance),
            ("Beg. Bal", 48.0)
        );
        assert_eq!((l.total_rows, l.closing), (1, 43.0));
        assert_eq!(l.difference, None);
    }

    #[test]
    fn a_stock_on_hand_that_disagrees_is_reported_not_changed() {
        let db = Db::in_memory().unwrap();
        let p = products::save(&db, &cement()).unwrap();
        db.conn()
            .execute("UPDATE products SET stock = 47 WHERE id = ?1", [p.id])
            .unwrap();
        let l = item_ledger(&db, p.id, 0, FAR).unwrap();
        assert_eq!(l.difference, Some(-3.0));
        assert_eq!(
            products::get(&db, p.id).unwrap().stock,
            47.0,
            "viewing never changes stock"
        );
    }

    #[test]
    fn old_system_moves_show_their_supplier_price_and_kind() {
        // Made-up rows like the store's history: a delivery and a stock transfer out.
        let db = Db::in_memory().unwrap();
        let id = new_cement(&db);
        db.conn()
            .execute_batch(&format!(
                "INSERT INTO stock_moves (product_id, delta, reason, note, created_at, party, price_cents)
                 VALUES ({id}, 10, 'receive', '0284', {d1}, 'SAMPLE SUPPLY', 24000),
                        ({id}, -4, 'transfer_out', 'STK0001', {d2}, '', 0)",
                d1 = JAN_2026 + DAY,
                d2 = JAN_2026 + 2 * DAY
            ))
            .unwrap();
        let l = item_ledger(&db, id, JAN_2026 + 1, FAR).unwrap();
        let r = &l.rows[1];
        assert_eq!(
            (
                r.reference.as_str(),
                r.party.as_str(),
                r.price_cents,
                r.kind.as_str()
            ),
            ("0284", "SAMPLE SUPPLY", 24_000, "Dlvry")
        );
        assert_eq!((l.rows[2].kind.as_str(), l.closing), ("STK--", 56.0));
    }

    #[test]
    fn too_many_lines_keep_the_newest_and_the_rest_go_into_beg_bal() {
        let db = Db::in_memory().unwrap();
        let id = new_cement(&db);
        for (n, day) in [1, 2, 3].iter().enumerate() {
            encode(&db, id, 1.0, &format!("T{n}"), JAN_2026 + day * DAY);
        }
        let l = ledger_upto(&db, id, JAN_2026 + 1, FAR, 2).unwrap();
        let refs: Vec<&str> = l.rows.iter().map(|r| r.reference.as_str()).collect();
        assert_eq!(refs, ["Beg. Bal", "T1", "T2"]);
        assert_eq!(
            (l.rows[0].balance, l.total_rows, l.closing),
            (49.0, 3, 47.0)
        );
    }

    #[test]
    fn an_item_without_movement_and_bad_input() {
        let db = Db::in_memory().unwrap();
        let mut input = cement();
        input.initial_stock = 0.0;
        let p = products::save(&db, &input).unwrap();
        let l = item_ledger(&db, p.id, 0, FAR).unwrap();
        assert_eq!(
            (l.rows.len(), l.total_rows, l.closing, l.difference),
            (1, 0, 0.0, None)
        );
        assert!(item_ledger(&db, p.id, 5, 5).is_err());
        assert!(item_ledger(&db, 999, 0, FAR).is_err());
    }
}
