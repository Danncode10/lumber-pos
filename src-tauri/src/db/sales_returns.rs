//! Transaction → Sales Return and Edit Delete Sales Return (their `sreturn`, `edsrtrn1`). Items of one saved invoice
//! come back: stock goes up (`sales_return` moves, their SRTRN) and the return's amount comes off the invoice's
//! balance (a CHARGE invoice owes less). Never more than was sold, less what already came back.

use super::products::start_at_zero;
use super::{Db, now_ms};
use crate::domain::money::Cents;
use crate::domain::returns::{ReturnInput, check_date, clean, line, ref_no, room};
use crate::domain::stock::round_qty;
use crate::error::{AppError, AppResult};
use rusqlite::{Connection, OptionalExtension, params};
use serde::Serialize;

const PREFIX: &str = "SRT";

/// One line of the invoice, with what can still come back.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SoldLine {
    pub sale_item_id: i64,
    pub product_id: i64,
    pub sku: String,
    pub name: String,
    pub unit: String,
    pub sold_qty: f64,
    pub returned_qty: f64,
    /// What one unit was sold for (after its discount): the Price offered.
    pub price_cents: Cents,
}

/// Sales Return's Inv. Ref. No.: the invoice, its customer and its lines.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ReturnableInvoice {
    pub sale_id: i64,
    pub inv_ref: String,
    pub customer: String,
    pub inv_type: String,
    pub sold_at: i64,
    pub lines: Vec<SoldLine>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ReturnItem {
    pub id: i64,
    pub sale_item_id: i64,
    pub product_id: i64,
    pub sku: String,
    pub name: String,
    pub unit: String,
    pub qty: f64,
    pub price_cents: Cents,
    pub amount_cents: Cents,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SalesReturn {
    pub id: i64,
    /// REF. NO: SRT12.
    pub ref_no: String,
    pub sale_id: i64,
    pub inv_ref: String,
    pub customer: String,
    pub reason: String,
    pub at: i64,
    pub total_cents: Cents,
    pub lines: Vec<ReturnItem>,
}

fn invoice_with(conn: &Connection, sale_id: i64) -> AppResult<ReturnableInvoice> {
    let mut inv = conn
        .query_row(
            "SELECT id, COALESCE(NULLIF(inv_ref, ''), receipt_no), customer, inv_type, created_at FROM sales WHERE id = ?1",
            [sale_id],
            |r| {
                Ok(ReturnableInvoice {
                    sale_id: r.get(0)?,
                    inv_ref: r.get(1)?,
                    customer: r.get(2)?,
                    inv_type: r.get(3)?,
                    sold_at: r.get(4)?,
                    lines: Vec::new(),
                })
            },
        )
        .optional()?
        .ok_or_else(|| AppError::not_found("That invoice is no longer saved."))?;
    inv.lines = conn
        .prepare(
            "SELECT i.id, i.product_id, i.sku, i.name, i.unit, i.qty, i.line_total_cents,
                    COALESCE((SELECT SUM(r.qty) FROM sales_return_items r WHERE r.sale_item_id = i.id), 0)
               FROM sale_items i WHERE i.sale_id = ?1 ORDER BY i.id",
        )?
        .query_map([sale_id], |r| {
            let qty: f64 = r.get(5)?;
            let total: Cents = r.get(6)?;
            #[allow(clippy::cast_precision_loss, clippy::cast_possible_truncation)]
            let price = if qty > 0.0 { (total as f64 / qty).round() as Cents } else { 0 };
            Ok(SoldLine {
                sale_item_id: r.get(0)?,
                product_id: r.get(1)?,
                sku: r.get(2)?,
                name: r.get(3)?,
                unit: r.get(4)?,
                sold_qty: qty,
                returned_qty: round_qty(r.get(7)?),
                price_cents: price,
            })
        })?
        .collect::<Result<_, _>>()?;
    Ok(inv)
}

/// Inv. Ref. No. typed: the invoice and what can come back.
pub fn invoice(db: &Db, inv_ref: &str) -> AppResult<ReturnableInvoice> {
    let no = inv_ref.split_whitespace().collect::<Vec<_>>().join(" ");
    if no.is_empty() {
        return Err(AppError::invalid("Type the Inv. Ref. No. of the sale."));
    }
    let conn = db.conn();
    let id: i64 = conn
        .query_row(
            "SELECT id FROM sales WHERE inv_ref = ?1 COLLATE NOCASE",
            [&no],
            |r| r.get(0),
        )
        .optional()?
        .ok_or_else(|| AppError::not_found(format!("There is no INV REF NO {no}.")))?;
    invoice_with(&conn, id)
}

fn get_with(conn: &Connection, id: i64) -> AppResult<SalesReturn> {
    let mut sr = conn
        .query_row(
            "SELECT r.id, r.sale_id, COALESCE(NULLIF(s.inv_ref, ''), s.receipt_no), s.customer, r.reason, r.at, r.total_cents
               FROM sales_returns r JOIN sales s ON s.id = r.sale_id WHERE r.id = ?1",
            [id],
            |r| {
                Ok(SalesReturn {
                    id: r.get(0)?,
                    ref_no: ref_no(PREFIX, r.get(0)?),
                    sale_id: r.get(1)?,
                    inv_ref: r.get(2)?,
                    customer: r.get(3)?,
                    reason: r.get(4)?,
                    at: r.get(5)?,
                    total_cents: r.get(6)?,
                    lines: Vec::new(),
                })
            },
        )
        .optional()?
        .ok_or_else(|| AppError::not_found("That sales return is no longer saved."))?;
    sr.lines = conn
        .prepare(
            "SELECT id, sale_item_id, product_id, sku, name, unit, qty, price_cents, amount_cents
               FROM sales_return_items WHERE return_id = ?1 ORDER BY id",
        )?
        .query_map([id], |r| {
            Ok(ReturnItem {
                id: r.get(0)?,
                sale_item_id: r.get(1)?,
                product_id: r.get(2)?,
                sku: r.get(3)?,
                name: r.get(4)?,
                unit: r.get(5)?,
                qty: r.get(6)?,
                price_cents: r.get(7)?,
                amount_cents: r.get(8)?,
            })
        })?
        .collect::<Result<_, _>>()?;
    Ok(sr)
}

/// Stock in (+) or out (−) because of a return, with a move; a counted item never goes below zero.
fn move_stock(
    conn: &Connection,
    sr: &SalesReturn,
    product_id: i64,
    delta: f64,
    reason: &str,
    note: &str,
    price: Cents,
) -> AppResult<()> {
    if reason == "sales_return" {
        start_at_zero(conn, product_id, sr.at)?;
    }
    let (name, unit, stock, counted): (String, String, f64, bool) = conn.query_row(
        "SELECT name, unit, stock, stock_counted FROM products WHERE id = ?1",
        [product_id],
        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
    )?;
    if delta < 0.0 && counted && stock + delta < -1e-9 {
        return Err(AppError::invalid(format!(
            "Only {} {unit} of {name} is left: the rest of what came back was already sold.",
            round_qty(stock)
        )));
    }
    let at = if reason == "sales_return" {
        sr.at
    } else {
        now_ms()
    };
    conn.execute(
        "UPDATE products SET stock = ROUND(stock + ?1, 3), updated_at = ?2 WHERE id = ?3",
        params![delta, now_ms(), product_id],
    )?;
    conn.execute(
        "INSERT INTO stock_moves (product_id, delta, reason, note, created_at, party, price_cents) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
        params![product_id, delta, reason, note, at, sr.customer, price],
    )?;
    Ok(())
}

fn retotal(conn: &Connection, id: i64) -> AppResult<()> {
    conn.execute(
        "UPDATE sales_returns SET total_cents = (SELECT COALESCE(SUM(amount_cents), 0) FROM sales_return_items WHERE return_id = ?1) WHERE id = ?1",
        [id],
    )?;
    Ok(())
}

fn note(sr: &SalesReturn, what: &str) -> String {
    format!("{} (INV REF NO {}){what}", sr.ref_no, sr.inv_ref)
}

/// The REF. NO the next SAVE gets (never reused after a delete).
pub fn next_ref(db: &Db) -> AppResult<String> {
    let id: i64 = db.conn().query_row(
        "SELECT MAX(COALESCE((SELECT seq FROM sqlite_sequence WHERE name = 'sales_returns'), 0),
                    COALESCE((SELECT MAX(id) FROM sales_returns), 0)) + 1",
        [],
        |r| r.get(0),
    )?;
    Ok(ref_no(PREFIX, id))
}

/// SAVE: every item or nothing.
pub fn save(db: &Db, input: &ReturnInput) -> AppResult<SalesReturn> {
    let now = now_ms();
    let mut conn = db.conn();
    let tx = conn.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
    let inv = invoice_with(&tx, input.invoice_id)?;
    let (at, reason) = clean(input, inv.sold_at, now)?;
    tx.execute(
        "INSERT INTO sales_returns (sale_id, reason, at, total_cents, created_at) VALUES (?1, ?2, ?3, 0, ?4)",
        params![inv.sale_id, reason, at, now],
    )?;
    let id = tx.last_insert_rowid();
    let sr = get_with(&tx, id)?;
    let mut taken: Vec<(i64, f64)> = Vec::new();
    for l in &input.lines {
        let sold = inv
            .lines
            .iter()
            .find(|s| s.sale_item_id == l.item_id)
            .ok_or_else(|| {
                AppError::invalid("An item picked is not on this invoice: REFRESH and pick again.")
            })?;
        let (qty, amount) = line(l.qty, l.price_cents)?;
        let before: f64 = taken
            .iter()
            .filter(|(i, _)| *i == l.item_id)
            .map(|(_, q)| q)
            .sum();
        let left = room(sold.sold_qty, sold.returned_qty + before);
        if qty > left + 1e-9 {
            return Err(AppError::invalid(format!(
                "Only {left} {} of {} can come back: {} sold, {} already returned.",
                sold.unit,
                sold.name,
                round_qty(sold.sold_qty),
                round_qty(sold.returned_qty + before)
            )));
        }
        taken.push((l.item_id, qty));
        tx.execute(
            "INSERT INTO sales_return_items (return_id, sale_item_id, product_id, sku, name, unit, qty, price_cents, amount_cents)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
            params![id, l.item_id, sold.product_id, sold.sku, sold.name, sold.unit, qty, l.price_cents, amount],
        )?;
        move_stock(
            &tx,
            &sr,
            sold.product_id,
            qty,
            "sales_return",
            &note(&sr, ""),
            l.price_cents,
        )?;
    }
    retotal(&tx, id)?;
    let sr = get_with(&tx, id)?;
    tx.commit()?;
    log::info!("sales return {} saved", sr.ref_no);
    Ok(sr)
}

/// Edit's find: by REF. NO (SRT12) or the invoice's INV REF NO (its newest return).
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SalesReturnRow {
    pub id: i64,
    pub ref_no: String,
    pub inv_ref: String,
    pub customer: String,
    pub reason: String,
    pub at: i64,
    pub total_cents: Cents,
    pub item_count: i64,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SalesReturnPage {
    pub items: Vec<SalesReturnRow>,
    pub total: i64,
}

/// Paginated saved sales returns, newest first; searches REF. NO, Inv. Ref. No., customer, reason or item.
pub fn list(db: &Db, query: &str, offset: i64, limit: i64) -> AppResult<SalesReturnPage> {
    let conn = db.conn();
    let q = query.trim();
    let like = format!("%{q}%");
    let by_ref = q
        .to_ascii_uppercase()
        .strip_prefix(PREFIX)
        .and_then(|n| n.parse::<i64>().ok())
        .unwrap_or(-1);
    let where_sql = "WHERE (?1 = '' OR r.id = ?2
        OR COALESCE(NULLIF(s.inv_ref, ''), s.receipt_no) LIKE ?3 COLLATE NOCASE
        OR s.customer LIKE ?3 COLLATE NOCASE
        OR r.reason LIKE ?3 COLLATE NOCASE
        OR EXISTS (SELECT 1 FROM sales_return_items i WHERE i.return_id = r.id AND (i.name LIKE ?3 COLLATE NOCASE OR i.sku LIKE ?3 COLLATE NOCASE)))";
    let total: i64 = conn.query_row(
        &format!(
            "SELECT COUNT(*) FROM sales_returns r JOIN sales s ON s.id = r.sale_id {where_sql}"
        ),
        params![q, by_ref, like],
        |r| r.get(0),
    )?;
    let items = conn
        .prepare(&format!(
            "SELECT r.id, COALESCE(NULLIF(s.inv_ref, ''), s.receipt_no), s.customer, r.reason, r.at, r.total_cents,
                    (SELECT COUNT(*) FROM sales_return_items i WHERE i.return_id = r.id)
               FROM sales_returns r JOIN sales s ON s.id = r.sale_id
              {where_sql}
              ORDER BY r.at DESC, r.id DESC
              LIMIT ?4 OFFSET ?5"
        ))?
        .query_map(params![q, by_ref, like, limit.clamp(1, 200), offset.max(0)], |r| {
            let id: i64 = r.get(0)?;
            Ok(SalesReturnRow {
                id,
                ref_no: ref_no(PREFIX, id),
                inv_ref: r.get(1)?,
                customer: r.get(2)?,
                reason: r.get(3)?,
                at: r.get(4)?,
                total_cents: r.get(5)?,
                item_count: r.get(6)?,
            })
        })?
        .collect::<Result<_, _>>()?;
    Ok(SalesReturnPage { items, total })
}

pub fn find(db: &Db, no: &str) -> AppResult<SalesReturn> {
    let conn = db.conn();
    let no = no.trim();
    let by_ref = no
        .to_ascii_uppercase()
        .strip_prefix(PREFIX)
        .and_then(|n| n.parse::<i64>().ok());
    let id: Option<i64> = match by_ref {
        Some(id) => conn.query_row("SELECT id FROM sales_returns WHERE id = ?1", [id], |r| r.get(0)).optional()?,
        None => conn
            .query_row(
                "SELECT r.id FROM sales_returns r JOIN sales s ON s.id = r.sale_id
                  WHERE s.inv_ref = ?1 COLLATE NOCASE AND s.inv_ref <> '' ORDER BY r.id DESC LIMIT 1",
                [no],
                |r| r.get(0),
            )
            .optional()?,
    };
    let id = id.ok_or_else(|| {
        AppError::not_found(format!(
            "There is no sales return with REF. NO / Inv. Ref. No. {no}."
        ))
    })?;
    get_with(&conn, id)
}

fn item_of(conn: &Connection, item_id: i64) -> AppResult<(SalesReturn, ReturnItem)> {
    let return_id: i64 = conn
        .query_row(
            "SELECT return_id FROM sales_return_items WHERE id = ?1",
            [item_id],
            |r| r.get(0),
        )
        .optional()?
        .ok_or_else(|| {
            AppError::not_found("That item is no longer on the return: find it again.")
        })?;
    let sr = get_with(conn, return_id)?;
    let item = sr
        .lines
        .iter()
        .find(|l| l.id == item_id)
        .cloned()
        .ok_or_else(|| AppError::not_found("That item is no longer on the return."))?;
    Ok((sr, item))
}

/// Update one item: Qty and S-Price. Stock follows the Qty; the amount follows both.
pub fn update_line(db: &Db, item_id: i64, qty: f64, price_cents: Cents) -> AppResult<SalesReturn> {
    let mut conn = db.conn();
    let tx = conn.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
    let (sr, item) = item_of(&tx, item_id)?;
    let (qty, amount) = line(qty, price_cents)?;
    let inv = invoice_with(&tx, sr.sale_id)?;
    if let Some(sold) = inv
        .lines
        .iter()
        .find(|s| s.sale_item_id == item.sale_item_id)
    {
        let left = room(sold.sold_qty, sold.returned_qty - item.qty);
        if qty > left + 1e-9 {
            return Err(AppError::invalid(format!(
                "Only {left} {} of {} can come back: {} sold.",
                sold.unit,
                sold.name,
                round_qty(sold.sold_qty)
            )));
        }
    }
    let delta = round_qty(qty - item.qty);
    if delta != 0.0 {
        move_stock(
            &tx,
            &sr,
            item.product_id,
            delta,
            "sales_return_edit",
            &note(&sr, " edited"),
            price_cents,
        )?;
    }
    tx.execute(
        "UPDATE sales_return_items SET qty = ?2, price_cents = ?3, amount_cents = ?4 WHERE id = ?1",
        params![item_id, qty, price_cents, amount],
    )?;
    retotal(&tx, sr.id)?;
    let sr = get_with(&tx, sr.id)?;
    tx.commit()?;
    Ok(sr)
}

/// Delete Item: it goes back out of stock. The return goes with its last item.
pub fn delete_line(db: &Db, item_id: i64) -> AppResult<Option<SalesReturn>> {
    let mut conn = db.conn();
    let tx = conn.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
    let (sr, item) = item_of(&tx, item_id)?;
    move_stock(
        &tx,
        &sr,
        item.product_id,
        -item.qty,
        "sales_return_delete",
        &note(&sr, " deleted"),
        item.price_cents,
    )?;
    tx.execute("DELETE FROM sales_return_items WHERE id = ?1", [item_id])?;
    let left = if sr.lines.len() == 1 {
        tx.execute("DELETE FROM sales_returns WHERE id = ?1", [sr.id])?;
        None
    } else {
        retotal(&tx, sr.id)?;
        Some(get_with(&tx, sr.id)?)
    };
    tx.commit()?;
    Ok(left)
}

/// Delete All: every item goes back out of stock, then the return.
pub fn delete_all(db: &Db, id: i64) -> AppResult<()> {
    let mut conn = db.conn();
    let tx = conn.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
    let sr = get_with(&tx, id)?;
    for item in &sr.lines {
        move_stock(
            &tx,
            &sr,
            item.product_id,
            -item.qty,
            "sales_return_delete",
            &note(&sr, " deleted"),
            item.price_cents,
        )?;
    }
    tx.execute("DELETE FROM sales_return_items WHERE return_id = ?1", [id])?;
    tx.execute("DELETE FROM sales_returns WHERE id = ?1", [id])?;
    tx.commit()?;
    log::info!("sales return {} deleted", sr.ref_no);
    Ok(())
}

/// Update Date and Reason.
pub fn update_head(db: &Db, id: i64, at: i64, reason: &str) -> AppResult<SalesReturn> {
    let mut conn = db.conn();
    let tx = conn.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
    let sr = get_with(&tx, id)?;
    let inv = invoice_with(&tx, sr.sale_id)?;
    let at = check_date(at, inv.sold_at, now_ms())?;
    let reason = reason.split_whitespace().collect::<Vec<_>>().join(" ");
    if reason.chars().count() > 200 {
        return Err(AppError::invalid("Reason must be at most 200 characters."));
    }
    tx.execute(
        "UPDATE sales_returns SET at = ?2, reason = ?3 WHERE id = ?1",
        params![id, at, reason],
    )?;
    let sr = get_with(&tx, id)?;
    tx.commit()?;
    Ok(sr)
}

/// What came back on one sale (its balance goes down by this).
pub(crate) fn returned_on(conn: &Connection, sale_id: i64) -> AppResult<Cents> {
    Ok(conn.query_row(
        "SELECT COALESCE(SUM(total_cents), 0) FROM sales_returns WHERE sale_id = ?1",
        [sale_id],
        |r| r.get(0),
    )?)
}

/// Qty that came back of one sale line (an edit can't go below it).
pub(crate) fn returned_qty(conn: &Connection, sale_item_id: i64) -> AppResult<f64> {
    Ok(round_qty(conn.query_row(
        "SELECT COALESCE(SUM(qty), 0) FROM sales_return_items WHERE sale_item_id = ?1",
        [sale_item_id],
        |r| r.get(0),
    )?))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::payments::{
        self, owed,
        tests::{charge, pay, store},
        unpaid,
    };
    use crate::domain::parties::Party;
    use crate::domain::returns::ReturnLine;

    fn stock(db: &Db) -> f64 {
        db.conn()
            .query_row("SELECT stock FROM products WHERE id = 1", [], |r| r.get(0))
            .unwrap()
    }

    fn back(db: &Db, sale_id: i64, qty: f64) -> ReturnInput {
        let inv = invoice_with(&db.conn(), sale_id).unwrap();
        ReturnInput {
            invoice_id: sale_id,
            at: None,
            reason: "Wrong item".into(),
            lines: vec![ReturnLine {
                item_id: inv.lines[0].sale_item_id,
                qty,
                price_cents: inv.lines[0].price_cents,
            }],
        }
    }

    #[test]
    fn a_return_puts_stock_back_and_lowers_the_balance() {
        let db = store();
        let (sale, cid) = charge(&db, "T0001", 4.0); // 4 × 265 = 1,060
        let before = stock(&db);
        let inv = invoice(&db, "t0001").unwrap();
        assert_eq!(
            (inv.lines[0].sold_qty, inv.lines[0].price_cents),
            (4.0, 26_500)
        );
        assert_eq!(next_ref(&db).unwrap(), "SRT1");
        let sr = save(&db, &back(&db, sale, 1.0)).unwrap();
        assert_eq!(
            (sr.ref_no.as_str(), sr.total_cents, sr.inv_ref.as_str()),
            ("SRT1", 26_500, "T0001")
        );
        assert_eq!(stock(&db), before + 1.0);
        assert_eq!(
            unpaid(&db, Party::Customer, cid).unwrap()[0].balance_cents,
            79_500
        );
        assert_eq!(
            owed(&db, Party::Customer, cid).unwrap().balance_cents,
            79_500
        );
        let note: String = db
            .conn()
            .query_row(
                "SELECT note FROM stock_moves WHERE reason = 'sales_return'",
                [],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(note, "SRT1 (INV REF NO T0001)");
    }

    #[test]
    fn a_return_makes_a_nan_item_known_starting_from_zero() {
        let db = store();
        let (sale, _) = charge(&db, "T0001", 4.0);
        crate::db::products::tests::make_nan(&db, 1, -4.0);
        save(&db, &back(&db, sale, 1.0)).unwrap();
        let p = crate::db::products::get(&db, 1).unwrap();
        assert_eq!((p.stock, p.stock_counted), (1.0, true));
    }

    #[test]
    fn never_more_than_sold_less_returned() {
        let db = store();
        let (sale, _) = charge(&db, "T0001", 4.0);
        save(&db, &back(&db, sale, 3.0)).unwrap();
        let err = save(&db, &back(&db, sale, 2.0)).unwrap_err().user_message();
        assert!(
            err.contains(
                "Only 1 sack of Portland cement 40kg can come back: 4 sold, 3 already returned."
            ),
            "{err}"
        );
        assert_eq!(invoice(&db, "T0001").unwrap().lines[0].returned_qty, 3.0);
    }

    #[test]
    fn edit_delete_item_and_delete_all_follow_in_stock_and_balance() {
        let db = store();
        let (sale, cid) = charge(&db, "T0001", 4.0);
        let before = stock(&db);
        let sr = save(&db, &back(&db, sale, 2.0)).unwrap();
        let sr = update_line(&db, sr.lines[0].id, 1.0, 20_000).unwrap();
        assert_eq!((stock(&db), sr.total_cents), (before + 1.0, 20_000));
        assert!(
            update_line(&db, sr.lines[0].id, 5.0, 20_000)
                .unwrap_err()
                .user_message()
                .contains("can come back")
        );
        assert_eq!(find(&db, "T0001").unwrap().id, sr.id);
        assert_eq!(delete_line(&db, sr.lines[0].id).unwrap(), None);
        assert_eq!(stock(&db), before);
        assert_eq!(
            owed(&db, Party::Customer, cid).unwrap().balance_cents,
            106_000
        );
        let sr = save(&db, &back(&db, sale, 1.0)).unwrap();
        assert_eq!(sr.ref_no, "SRT2", "a REF. NO is never used again");
        delete_all(&db, sr.id).unwrap();
        assert_eq!(stock(&db), before);
        assert!(find(&db, "SRT2").is_err());
    }

    #[test]
    fn a_return_counts_like_a_payment_for_the_invoice() {
        let db = store();
        let (sale, cid) = charge(&db, "T0001", 4.0); // 1,060
        save(&db, &back(&db, sale, 2.0)).unwrap(); // 530 back
        let err = payments::save(&db, &pay(Party::Customer, cid, 60_000, vec![sale], "OR-1"))
            .unwrap_err()
            .user_message();
        assert!(err.contains("(₱530.00)"), "{err}");
        payments::save(&db, &pay(Party::Customer, cid, 53_000, vec![sale], "OR-1")).unwrap();
        assert!(unpaid(&db, Party::Customer, cid).unwrap().is_empty());
    }
}
