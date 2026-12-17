//! Transaction → Purchase Return and Edit Delete Purchase Return (their `prreturn`, `edprtrn1`). Items of one saved
//! delivery go back to the supplier: stock goes down (`purchase_return` moves, their PRTRN) and the return's amount
//! comes off what the store owes on that delivery. Never more than was delivered, less what already went back.

use super::{Db, now_ms};
use crate::domain::money::Cents;
use crate::domain::returns::{ReturnInput, check_date, clean, line, ref_no, room};
use crate::domain::stock::round_qty;
use crate::error::{AppError, AppResult};
use rusqlite::{Connection, OptionalExtension, params};
use serde::Serialize;

const PREFIX: &str = "PRT";

/// One line of the delivery, with what can still go back.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BoughtLine {
    pub purchase_item_id: i64,
    pub product_id: i64,
    pub sku: String,
    pub name: String,
    pub unit: String,
    pub bought_qty: f64,
    pub returned_qty: f64,
    /// What one unit cost on the delivery: the Price offered.
    pub price_cents: Cents,
}

/// Purchase Return's Inv. Ref. No.: the delivery, its supplier and its lines.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ReturnableDelivery {
    pub purchase_id: i64,
    pub inv_ref: String,
    pub supplier: String,
    pub inv_type: String,
    pub bought_at: i64,
    pub lines: Vec<BoughtLine>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ReturnItem {
    pub id: i64,
    pub purchase_item_id: i64,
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
pub struct PurchaseReturn {
    pub id: i64,
    /// REF. NO: SRT12.
    pub ref_no: String,
    pub purchase_id: i64,
    pub inv_ref: String,
    pub supplier: String,
    pub reason: String,
    pub at: i64,
    pub total_cents: Cents,
    pub lines: Vec<ReturnItem>,
}

fn invoice_with(conn: &Connection, purchase_id: i64) -> AppResult<ReturnableDelivery> {
    let mut inv = conn
        .query_row(
            "SELECT id, inv_ref, supplier, inv_type, purchased_at FROM purchases WHERE id = ?1",
            [purchase_id],
            |r| {
                Ok(ReturnableDelivery {
                    purchase_id: r.get(0)?,
                    inv_ref: r.get(1)?,
                    supplier: r.get(2)?,
                    inv_type: r.get(3)?,
                    bought_at: r.get(4)?,
                    lines: Vec::new(),
                })
            },
        )
        .optional()?
        .ok_or_else(|| AppError::not_found("That delivery is no longer saved."))?;
    inv.lines = conn
        .prepare(
            "SELECT i.id, i.product_id, i.sku, i.name, i.unit, i.qty, i.amount_cents,
                    COALESCE((SELECT SUM(r.qty) FROM purchase_return_items r WHERE r.purchase_item_id = i.id), 0)
               FROM purchase_items i WHERE i.purchase_id = ?1 ORDER BY i.id",
        )?
        .query_map([purchase_id], |r| {
            let qty: f64 = r.get(5)?;
            let total: Cents = r.get(6)?;
            #[allow(clippy::cast_precision_loss, clippy::cast_possible_truncation)]
            let price = if qty > 0.0 { (total as f64 / qty).round() as Cents } else { 0 };
            Ok(BoughtLine {
                purchase_item_id: r.get(0)?,
                product_id: r.get(1)?,
                sku: r.get(2)?,
                name: r.get(3)?,
                unit: r.get(4)?,
                bought_qty: qty,
                returned_qty: round_qty(r.get(7)?),
                price_cents: price,
            })
        })?
        .collect::<Result<_, _>>()?;
    Ok(inv)
}

/// Inv. Ref. No. typed: the delivery and what can go back.
pub fn invoice(db: &Db, inv_ref: &str) -> AppResult<ReturnableDelivery> {
    let no = inv_ref.split_whitespace().collect::<Vec<_>>().join(" ");
    if no.is_empty() {
        return Err(AppError::invalid("Type the Inv. Ref. No. of the delivery."));
    }
    let conn = db.conn();
    let id: i64 = conn
        .query_row(
            "SELECT id FROM purchases WHERE inv_ref = ?1 COLLATE NOCASE",
            [&no],
            |r| r.get(0),
        )
        .optional()?
        .ok_or_else(|| {
            AppError::not_found(format!("There is no delivery with INV REF NO {no}."))
        })?;
    invoice_with(&conn, id)
}

fn get_with(conn: &Connection, id: i64) -> AppResult<PurchaseReturn> {
    let mut sr = conn
        .query_row(
            "SELECT r.id, r.purchase_id, s.inv_ref, s.supplier, r.reason, r.at, r.total_cents
               FROM purchase_returns r JOIN purchases s ON s.id = r.purchase_id WHERE r.id = ?1",
            [id],
            |r| {
                Ok(PurchaseReturn {
                    id: r.get(0)?,
                    ref_no: ref_no(PREFIX, r.get(0)?),
                    purchase_id: r.get(1)?,
                    inv_ref: r.get(2)?,
                    supplier: r.get(3)?,
                    reason: r.get(4)?,
                    at: r.get(5)?,
                    total_cents: r.get(6)?,
                    lines: Vec::new(),
                })
            },
        )
        .optional()?
        .ok_or_else(|| AppError::not_found("That purchase return is no longer saved."))?;
    sr.lines = conn
        .prepare(
            "SELECT id, purchase_item_id, product_id, sku, name, unit, qty, price_cents, amount_cents
               FROM purchase_return_items WHERE return_id = ?1 ORDER BY id",
        )?
        .query_map([id], |r| {
            Ok(ReturnItem {
                id: r.get(0)?,
                purchase_item_id: r.get(1)?,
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

/// Stock out (−) or back in (+) because of a return, with a move; a counted item never goes below zero.
fn move_stock(
    conn: &Connection,
    sr: &PurchaseReturn,
    product_id: i64,
    delta: f64,
    reason: &str,
    note: &str,
    price: Cents,
) -> AppResult<()> {
    let (name, unit, stock, counted): (String, String, f64, bool) = conn.query_row(
        "SELECT name, unit, stock, stock_counted FROM products WHERE id = ?1",
        [product_id],
        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
    )?;
    if delta < 0.0 && counted && stock + delta < -1e-9 {
        return Err(AppError::invalid(format!(
            "Only {} {unit} of {name} is in stock.",
            round_qty(stock)
        )));
    }
    let at = if reason == "purchase_return" {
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
        params![product_id, delta, reason, note, at, sr.supplier, price],
    )?;
    Ok(())
}

fn retotal(conn: &Connection, id: i64) -> AppResult<()> {
    conn.execute(
        "UPDATE purchase_returns SET total_cents = (SELECT COALESCE(SUM(amount_cents), 0) FROM purchase_return_items WHERE return_id = ?1) WHERE id = ?1",
        [id],
    )?;
    Ok(())
}

fn note(sr: &PurchaseReturn, what: &str) -> String {
    format!("{} (INV REF NO {}){what}", sr.ref_no, sr.inv_ref)
}

/// The REF. NO the next SAVE gets (never reused after a delete).
pub fn next_ref(db: &Db) -> AppResult<String> {
    let id: i64 = db.conn().query_row(
        "SELECT MAX(COALESCE((SELECT seq FROM sqlite_sequence WHERE name = 'purchase_returns'), 0),
                    COALESCE((SELECT MAX(id) FROM purchase_returns), 0)) + 1",
        [],
        |r| r.get(0),
    )?;
    Ok(ref_no(PREFIX, id))
}

/// SAVE: every item or nothing.
pub fn save(db: &Db, input: &ReturnInput) -> AppResult<PurchaseReturn> {
    let now = now_ms();
    let mut conn = db.conn();
    let tx = conn.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
    let inv = invoice_with(&tx, input.invoice_id)?;
    let (at, reason) = clean(input, inv.bought_at, now)?;
    tx.execute(
        "INSERT INTO purchase_returns (purchase_id, reason, at, total_cents, created_at) VALUES (?1, ?2, ?3, 0, ?4)",
        params![inv.purchase_id, reason, at, now],
    )?;
    let id = tx.last_insert_rowid();
    let sr = get_with(&tx, id)?;
    let mut taken: Vec<(i64, f64)> = Vec::new();
    for l in &input.lines {
        let bought = inv
            .lines
            .iter()
            .find(|s| s.purchase_item_id == l.item_id)
            .ok_or_else(|| {
                AppError::invalid("An item picked is not on this delivery: REFRESH and pick again.")
            })?;
        let (qty, amount) = line(l.qty, l.price_cents)?;
        let before: f64 = taken
            .iter()
            .filter(|(i, _)| *i == l.item_id)
            .map(|(_, q)| q)
            .sum();
        let left = room(bought.bought_qty, bought.returned_qty + before);
        if qty > left + 1e-9 {
            return Err(AppError::invalid(format!(
                "Only {left} {} of {} can go back: {} delivered, {} already returned.",
                bought.unit,
                bought.name,
                round_qty(bought.bought_qty),
                round_qty(bought.returned_qty + before)
            )));
        }
        taken.push((l.item_id, qty));
        tx.execute(
            "INSERT INTO purchase_return_items (return_id, purchase_item_id, product_id, sku, name, unit, qty, price_cents, amount_cents)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
            params![id, l.item_id, bought.product_id, bought.sku, bought.name, bought.unit, qty, l.price_cents, amount],
        )?;
        move_stock(
            &tx,
            &sr,
            bought.product_id,
            -qty,
            "purchase_return",
            &note(&sr, ""),
            l.price_cents,
        )?;
    }
    retotal(&tx, id)?;
    let sr = get_with(&tx, id)?;
    tx.commit()?;
    log::info!("purchase return {} saved", sr.ref_no);
    Ok(sr)
}

/// Edit's find: by REF. NO (PRT12) or the delivery's INV REF NO (its newest return).
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PurchaseReturnRow {
    pub id: i64,
    pub ref_no: String,
    pub inv_ref: String,
    pub supplier: String,
    pub reason: String,
    pub at: i64,
    pub total_cents: Cents,
    pub item_count: i64,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PurchaseReturnPage {
    pub items: Vec<PurchaseReturnRow>,
    pub total: i64,
}

/// Paginated saved purchase returns, newest first; searches REF. NO, Inv. Ref. No., supplier, reason or item.
pub fn list(db: &Db, query: &str, offset: i64, limit: i64) -> AppResult<PurchaseReturnPage> {
    let conn = db.conn();
    let q = query.trim();
    let like = format!("%{q}%");
    let by_ref = q
        .to_ascii_uppercase()
        .strip_prefix(PREFIX)
        .and_then(|n| n.parse::<i64>().ok())
        .unwrap_or(-1);
    let where_sql = "WHERE (?1 = '' OR r.id = ?2
        OR s.inv_ref LIKE ?3 COLLATE NOCASE
        OR s.supplier LIKE ?3 COLLATE NOCASE
        OR r.reason LIKE ?3 COLLATE NOCASE
        OR EXISTS (SELECT 1 FROM purchase_return_items i WHERE i.return_id = r.id AND (i.name LIKE ?3 COLLATE NOCASE OR i.sku LIKE ?3 COLLATE NOCASE)))";
    let total: i64 = conn.query_row(
        &format!("SELECT COUNT(*) FROM purchase_returns r JOIN purchases s ON s.id = r.purchase_id {where_sql}"),
        params![q, by_ref, like],
        |r| r.get(0),
    )?;
    let items = conn
        .prepare(&format!(
            "SELECT r.id, s.inv_ref, s.supplier, r.reason, r.at, r.total_cents,
                    (SELECT COUNT(*) FROM purchase_return_items i WHERE i.return_id = r.id)
               FROM purchase_returns r JOIN purchases s ON s.id = r.purchase_id
              {where_sql}
              ORDER BY r.at DESC, r.id DESC
              LIMIT ?4 OFFSET ?5"
        ))?
        .query_map(
            params![q, by_ref, like, limit.clamp(1, 200), offset.max(0)],
            |r| {
                let id: i64 = r.get(0)?;
                Ok(PurchaseReturnRow {
                    id,
                    ref_no: ref_no(PREFIX, id),
                    inv_ref: r.get(1)?,
                    supplier: r.get(2)?,
                    reason: r.get(3)?,
                    at: r.get(4)?,
                    total_cents: r.get(5)?,
                    item_count: r.get(6)?,
                })
            },
        )?
        .collect::<Result<_, _>>()?;
    Ok(PurchaseReturnPage { items, total })
}

pub fn find(db: &Db, no: &str) -> AppResult<PurchaseReturn> {
    let conn = db.conn();
    let no = no.trim();
    let by_ref = no
        .to_ascii_uppercase()
        .strip_prefix(PREFIX)
        .and_then(|n| n.parse::<i64>().ok());
    let id: Option<i64> = match by_ref {
        Some(id) => conn.query_row("SELECT id FROM purchase_returns WHERE id = ?1", [id], |r| r.get(0)).optional()?,
        None => conn
            .query_row(
                "SELECT r.id FROM purchase_returns r JOIN purchases s ON s.id = r.purchase_id
                  WHERE s.inv_ref = ?1 COLLATE NOCASE AND s.inv_ref <> '' ORDER BY r.id DESC LIMIT 1",
                [no],
                |r| r.get(0),
            )
            .optional()?,
    };
    let id = id.ok_or_else(|| {
        AppError::not_found(format!(
            "There is no purchase return with REF. NO / Inv. Ref. No. {no}."
        ))
    })?;
    get_with(&conn, id)
}

fn item_of(conn: &Connection, item_id: i64) -> AppResult<(PurchaseReturn, ReturnItem)> {
    let return_id: i64 = conn
        .query_row(
            "SELECT return_id FROM purchase_return_items WHERE id = ?1",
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
pub fn update_line(
    db: &Db,
    item_id: i64,
    qty: f64,
    price_cents: Cents,
) -> AppResult<PurchaseReturn> {
    let mut conn = db.conn();
    let tx = conn.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
    let (sr, item) = item_of(&tx, item_id)?;
    let (qty, amount) = line(qty, price_cents)?;
    let inv = invoice_with(&tx, sr.purchase_id)?;
    if let Some(bought) = inv
        .lines
        .iter()
        .find(|s| s.purchase_item_id == item.purchase_item_id)
    {
        let left = room(bought.bought_qty, bought.returned_qty - item.qty);
        if qty > left + 1e-9 {
            return Err(AppError::invalid(format!(
                "Only {left} {} of {} can go back: {} delivered.",
                bought.unit,
                bought.name,
                round_qty(bought.bought_qty)
            )));
        }
    }
    let delta = round_qty(qty - item.qty);
    if delta != 0.0 {
        move_stock(
            &tx,
            &sr,
            item.product_id,
            -delta,
            "purchase_return_edit",
            &note(&sr, " edited"),
            price_cents,
        )?;
    }
    tx.execute(
        "UPDATE purchase_return_items SET qty = ?2, price_cents = ?3, amount_cents = ?4 WHERE id = ?1",
        params![item_id, qty, price_cents, amount],
    )?;
    retotal(&tx, sr.id)?;
    let sr = get_with(&tx, sr.id)?;
    tx.commit()?;
    Ok(sr)
}

/// Delete Item: it goes back out of stock. The return goes with its last item.
pub fn delete_line(db: &Db, item_id: i64) -> AppResult<Option<PurchaseReturn>> {
    let mut conn = db.conn();
    let tx = conn.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
    let (sr, item) = item_of(&tx, item_id)?;
    move_stock(
        &tx,
        &sr,
        item.product_id,
        item.qty,
        "purchase_return_delete",
        &note(&sr, " deleted"),
        item.price_cents,
    )?;
    tx.execute("DELETE FROM purchase_return_items WHERE id = ?1", [item_id])?;
    let left = if sr.lines.len() == 1 {
        tx.execute("DELETE FROM purchase_returns WHERE id = ?1", [sr.id])?;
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
            item.qty,
            "purchase_return_delete",
            &note(&sr, " deleted"),
            item.price_cents,
        )?;
    }
    tx.execute(
        "DELETE FROM purchase_return_items WHERE return_id = ?1",
        [id],
    )?;
    tx.execute("DELETE FROM purchase_returns WHERE id = ?1", [id])?;
    tx.commit()?;
    log::info!("purchase return {} deleted", sr.ref_no);
    Ok(())
}

/// Update Date and Reason.
pub fn update_head(db: &Db, id: i64, at: i64, reason: &str) -> AppResult<PurchaseReturn> {
    let mut conn = db.conn();
    let tx = conn.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
    let sr = get_with(&tx, id)?;
    let inv = invoice_with(&tx, sr.purchase_id)?;
    let at = check_date(at, inv.bought_at, now_ms())?;
    let reason = reason.split_whitespace().collect::<Vec<_>>().join(" ");
    if reason.chars().count() > 200 {
        return Err(AppError::invalid("Reason must be at most 200 characters."));
    }
    tx.execute(
        "UPDATE purchase_returns SET at = ?2, reason = ?3 WHERE id = ?1",
        params![id, at, reason],
    )?;
    let sr = get_with(&tx, id)?;
    tx.commit()?;
    Ok(sr)
}

/// What went back on one delivery (what is owed on it goes down by this).
pub(crate) fn returned_on(conn: &Connection, purchase_id: i64) -> AppResult<Cents> {
    Ok(conn.query_row(
        "SELECT COALESCE(SUM(total_cents), 0) FROM purchase_returns WHERE purchase_id = ?1",
        [purchase_id],
        |r| r.get(0),
    )?)
}

/// Qty that went back of one delivery line (an edit can't go below it).
pub(crate) fn returned_qty(conn: &Connection, purchase_item_id: i64) -> AppResult<f64> {
    Ok(round_qty(conn.query_row(
        "SELECT COALESCE(SUM(qty), 0) FROM purchase_return_items WHERE purchase_item_id = ?1",
        [purchase_item_id],
        |r| r.get(0),
    )?))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::payments::{
        self, owed,
        tests::{pay, store},
        unpaid,
    };
    use crate::db::purchases::{
        self,
        tests::{delivery, supplier},
    };
    use crate::domain::parties::Party;
    use crate::domain::returns::ReturnLine;

    fn stock(db: &Db) -> f64 {
        db.conn()
            .query_row("SELECT stock FROM products WHERE id = 1", [], |r| r.get(0))
            .unwrap()
    }

    /// DR-1001: 10 sacks at ₱240 from Test Steel on CHARGE (₱2,400 owed). Returns (purchase id, supplier id).
    fn delivered(db: &Db) -> (i64, i64) {
        let sid = supplier(db, "Test Steel");
        (
            purchases::save(db, &delivery(1, 10.0, 24_000, 26_500))
                .unwrap()
                .id,
            sid,
        )
    }

    fn back(db: &Db, purchase_id: i64, qty: f64) -> ReturnInput {
        let d = invoice_with(&db.conn(), purchase_id).unwrap();
        ReturnInput {
            invoice_id: purchase_id,
            at: None,
            reason: "Damaged".into(),
            lines: vec![ReturnLine {
                item_id: d.lines[0].purchase_item_id,
                qty,
                price_cents: d.lines[0].price_cents,
            }],
        }
    }

    #[test]
    fn a_return_takes_stock_out_and_lowers_what_is_owed() {
        let db = store();
        let (pid, sid) = delivered(&db);
        let before = stock(&db);
        let d = invoice(&db, "dr-1001").unwrap();
        assert_eq!(
            (
                d.lines[0].bought_qty,
                d.lines[0].price_cents,
                d.supplier.as_str()
            ),
            (10.0, 24_000, "Test Steel")
        );
        assert_eq!(next_ref(&db).unwrap(), "PRT1");
        let pr = save(&db, &back(&db, pid, 2.0)).unwrap();
        assert_eq!((pr.ref_no.as_str(), pr.total_cents), ("PRT1", 48_000));
        assert_eq!(stock(&db), before - 2.0);
        assert_eq!(
            unpaid(&db, Party::Supplier, sid).unwrap()[0].balance_cents,
            192_000
        );
        assert_eq!(
            owed(&db, Party::Supplier, sid).unwrap().balance_cents,
            192_000
        );
        let err = payments::save(&db, &pay(Party::Supplier, sid, 200_000, vec![pid], ""))
            .unwrap_err()
            .user_message();
        assert!(err.contains("(₱1,920.00)"), "{err}");
    }

    #[test]
    fn never_more_than_delivered_less_returned() {
        let db = store();
        let (pid, _) = delivered(&db);
        save(&db, &back(&db, pid, 8.0)).unwrap();
        let err = save(&db, &back(&db, pid, 3.0)).unwrap_err().user_message();
        assert!(
            err.contains(
                "Only 2 sack of Portland cement 40kg can go back: 10 delivered, 8 already returned."
            ),
            "{err}"
        );
    }

    #[test]
    fn edit_delete_item_and_delete_all_follow_and_guard_the_delivery() {
        let db = store();
        let (pid, sid) = delivered(&db);
        let before = stock(&db);
        let pr = save(&db, &back(&db, pid, 3.0)).unwrap();
        let line = pr.lines[0].purchase_item_id;
        assert!(
            crate::db::purchase_edit::update_line(&db, line, 2.0, 24_000, 0)
                .unwrap_err()
                .user_message()
                .contains("can't go below that")
        );
        assert!(
            crate::db::purchase_edit::delete_all(&db, pid)
                .unwrap_err()
                .user_message()
                .contains("has a Purchase Return")
        );
        let pr = update_line(&db, pr.lines[0].id, 1.0, 24_000).unwrap();
        assert_eq!((stock(&db), pr.total_cents), (before - 1.0, 24_000));
        assert_eq!(find(&db, "DR-1001").unwrap().id, pr.id);
        assert_eq!(delete_line(&db, pr.lines[0].id).unwrap(), None);
        assert_eq!(stock(&db), before);
        assert_eq!(
            owed(&db, Party::Supplier, sid).unwrap().balance_cents,
            240_000
        );
        let pr = save(&db, &back(&db, pid, 1.0)).unwrap();
        assert_eq!(pr.ref_no, "PRT2");
        delete_all(&db, pr.id).unwrap();
        assert_eq!(stock(&db), before);
    }
}
