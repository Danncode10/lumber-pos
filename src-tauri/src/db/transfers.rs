//! Transaction → Stock Transfer - Delivery Item In / Item Out (their `stktrns1` / `stktrns0`) and Edit /Delete
//! Stock Transfer (`edstrns1`). Every stock change writes a `stock_moves` row (transfer_in / transfer_out on SAVE,
//! transfer_edit / transfer_delete on edits); a counted item never goes below zero.

use super::products::{last_move, sign_moves, start_at_zero};
use super::{Db, now_ms};
use crate::domain::stock::round_qty;
use crate::domain::transfers::{
    Direction, TransferInput, check_in_out, check_qty, clean, clean_head, clean_note,
};
use crate::error::{AppError, AppResult};
use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TransferItem {
    pub id: i64,
    pub product_id: i64,
    pub sku: String,
    pub name: String,
    pub unit: String,
    /// Qty In or Qty Out: most often the transfer's own, unless Edit moved it to the other box.
    pub direction: Direction,
    pub qty: f64,
    pub note: String,
}

/// Edit's item boxes: the item itself (Code, Description, Um), Qty In, Qty Out, Note.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TransferLineInput {
    pub item_id: i64,
    pub product_id: i64,
    pub qty_in: f64,
    pub qty_out: f64,
    #[serde(default)]
    pub note: String,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Transfer {
    pub id: i64,
    pub direction: Direction,
    /// INV TYPE: DELIVER (in) or STK TRA (out).
    pub inv_type: String,
    /// REF. NO: DLR12 / STK12.
    pub ref_no: String,
    pub inv_ref: String,
    pub reason: String,
    pub supplier: String,
    pub at: i64,
    pub lines: Vec<TransferItem>,
}

/// Edit's header boxes: Date, Inv No, Reason, Supplier.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TransferHeadInput {
    pub transfer_id: i64,
    pub at: i64,
    #[serde(default)]
    pub inv_ref: String,
    #[serde(default)]
    pub reason: String,
    #[serde(default)]
    pub supplier: String,
}

fn get_with(conn: &Connection, id: i64) -> AppResult<Transfer> {
    let mut t = conn
        .query_row(
            "SELECT id, direction, inv_ref, reason, supplier, at FROM stock_transfers WHERE id = ?1",
            [id],
            |r| {
                let d = Direction::parse(&r.get::<_, String>(1)?);
                Ok(Transfer {
                    id: r.get(0)?,
                    direction: d,
                    inv_type: d.inv_type().into(),
                    ref_no: d.ref_no(r.get(0)?),
                    inv_ref: r.get(2)?,
                    reason: r.get(3)?,
                    supplier: r.get(4)?,
                    at: r.get(5)?,
                    lines: Vec::new(),
                })
            },
        )
        .optional()?
        .ok_or_else(|| AppError::not_found("That stock transfer is no longer saved."))?;
    t.lines = conn
        .prepare(
            "SELECT id, product_id, sku, name, unit, direction, qty, note
               FROM stock_transfer_items WHERE transfer_id = ?1 ORDER BY id",
        )?
        .query_map([id], |r| {
            let own: String = r.get(5)?;
            Ok(TransferItem {
                id: r.get(0)?,
                product_id: r.get(1)?,
                sku: r.get(2)?,
                name: r.get(3)?,
                unit: r.get(4)?,
                direction: if own.is_empty() {
                    t.direction
                } else {
                    Direction::parse(&own)
                },
                qty: r.get(6)?,
                note: r.get(7)?,
            })
        })?
        .collect::<Result<_, _>>()?;
    Ok(t)
}

/// What a move says in Stock Movement: the Inv. Ref. No. when typed, else the REF. NO.
fn note_of(t: &Transfer) -> String {
    if t.inv_ref.is_empty() {
        t.ref_no.clone()
    } else {
        t.inv_ref.clone()
    }
}

fn party_of(t: &Transfer) -> String {
    if t.supplier.is_empty() {
        t.reason.clone()
    } else {
        t.supplier.clone()
    }
}

/// Why a move is written: SAVE (on the transfer's date), an edited Qty or a delete (now).
#[derive(Clone, Copy, PartialEq, Eq)]
enum Why {
    Save,
    Edit,
    Delete,
}

/// Add `delta` to the stock of an item going `way` with a move. A counted item can't go below zero.
fn move_stock(
    conn: &Connection,
    t: &Transfer,
    way: Direction,
    product_id: i64,
    delta: f64,
    why: Why,
) -> AppResult<()> {
    if why == Why::Save && way == Direction::In {
        start_at_zero(conn, product_id, t.at)?;
    }
    let (name, unit, stock, counted): (String, String, f64, bool) = conn.query_row(
        "SELECT name, unit, stock, stock_counted FROM products WHERE id = ?1",
        [product_id],
        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
    )?;
    if delta < 0.0 && counted && stock + delta < -1e-9 {
        let short = if why == Why::Delete || (why == Why::Edit && way == Direction::In) {
            SHORT_BACK
        } else {
            SHORT_OUT
        };
        return Err(AppError::invalid(format!(
            "Only {} {unit} of {name} {short}",
            round_qty(stock)
        )));
    }
    let (reason, note, at) = match why {
        Why::Save => (way.reason(), note_of(t), t.at),
        Why::Edit => ("transfer_edit", format!("{} edited", note_of(t)), now_ms()),
        Why::Delete => (
            "transfer_delete",
            format!("{} deleted", note_of(t)),
            now_ms(),
        ),
    };
    conn.execute(
        "UPDATE products SET stock = ROUND(stock + ?1, 3), updated_at = ?2 WHERE id = ?3",
        params![delta, now_ms(), product_id],
    )?;
    conn.execute(
        "INSERT INTO stock_moves (product_id, delta, reason, note, created_at, party, price_cents) VALUES (?1, ?2, ?3, ?4, ?5, ?6, 0)",
        params![product_id, delta, reason, note, at, party_of(t)],
    )?;
    Ok(())
}

const SHORT_OUT: &str = "is in stock.";
const SHORT_BACK: &str = "is left: the rest was already sold or moved out.";

/// The REF. NO the next SAVE gets (never reused after a delete).
pub fn next_ref(db: &Db, direction: Direction) -> AppResult<String> {
    let id: i64 = db.conn().query_row(
        "SELECT MAX(COALESCE((SELECT seq FROM sqlite_sequence WHERE name = 'stock_transfers'), 0),
                    COALESCE((SELECT MAX(id) FROM stock_transfers), 0)) + 1",
        [],
        |r| r.get(0),
    )?;
    Ok(direction.ref_no(id))
}

/// An item to put on a transfer: its Code, Description and Um. Gone or hidden is refused.
fn item_to_move(conn: &Connection, product_id: i64) -> AppResult<(String, String, String)> {
    let (sku, name, unit, active): (String, String, String, bool) = conn
        .query_row(
            "SELECT sku, name, unit, active FROM products WHERE id = ?1",
            [product_id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
        )
        .optional()?
        .ok_or_else(|| {
            AppError::not_found(
                "An item on this transfer is no longer in the list: REFRESH and add it again.",
            )
        })?;
    if !active {
        return Err(AppError::invalid(format!(
            "{name} is hidden: show it in Product Entry first."
        )));
    }
    Ok((sku, name, unit))
}

/// SAVE: every item or nothing. `who` (the username) goes on each stock line, for Stock Movement.
pub fn save(db: &Db, input: &TransferInput, who: &str) -> AppResult<Transfer> {
    let now = now_ms();
    let head = clean(input, now)?;
    let mut conn = db.conn();
    let tx = conn.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
    tx.execute(
        "INSERT INTO stock_transfers (direction, inv_ref, reason, supplier, at, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        params![input.direction.as_str(), head.inv_ref, head.reason, head.supplier, head.at, now],
    )?;
    let id = tx.last_insert_rowid();
    let since = last_move(&tx)?;
    let t = get_with(&tx, id)?;
    for l in &input.lines {
        let qty = check_qty(l.qty)?;
        let (sku, name, unit) = item_to_move(&tx, l.product_id)?;
        tx.execute(
            "INSERT INTO stock_transfer_items (transfer_id, product_id, sku, name, unit, qty) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
            params![id, l.product_id, sku, name, unit, qty],
        )?;
        move_stock(
            &tx,
            &t,
            input.direction,
            l.product_id,
            input.direction.signed(qty),
            Why::Save,
        )?;
    }
    sign_moves(&tx, since, who)?;
    let t = get_with(&tx, id)?;
    tx.commit()?;
    log::info!("stock transfer {} saved", t.ref_no);
    Ok(t)
}

/// Edit's find: by REF. NO (DLR12 / STK12) or by Inv. Ref. No. (the newest with it).
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TransferRow {
    pub id: i64,
    pub direction: Direction,
    pub inv_type: String,
    pub ref_no: String,
    pub inv_ref: String,
    pub reason: String,
    pub supplier: String,
    pub at: i64,
    pub item_count: i64,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TransferPage {
    pub items: Vec<TransferRow>,
    pub total: i64,
}

/// Paginated saved stock transfers, newest first; optional direction filter, searches REF. NO, Inv No, supplier, reason or item.
pub fn list(
    db: &Db,
    direction: Option<Direction>,
    query: &str,
    offset: i64,
    limit: i64,
) -> AppResult<TransferPage> {
    let conn = db.conn();
    let q = query.trim();
    let like = format!("%{q}%");
    let upper = q.to_ascii_uppercase();
    let by_ref = ["DLR", "STK"]
        .iter()
        .find_map(|p| upper.strip_prefix(p).and_then(|n| n.parse::<i64>().ok()))
        .unwrap_or(-1);
    let dir_str = match direction {
        Some(Direction::In) => "in",
        Some(Direction::Out) => "out",
        None => "",
    };
    let where_sql = "WHERE (?1 = '' OR t.direction = ?1)
        AND (?2 = '' OR t.id = ?3
            OR t.inv_ref LIKE ?4 COLLATE NOCASE
            OR t.supplier LIKE ?4 COLLATE NOCASE
            OR t.reason LIKE ?4 COLLATE NOCASE
            OR EXISTS (SELECT 1 FROM stock_transfer_items i WHERE i.transfer_id = t.id AND (i.name LIKE ?4 COLLATE NOCASE OR i.sku LIKE ?4 COLLATE NOCASE)))";
    let total: i64 = conn.query_row(
        &format!("SELECT COUNT(*) FROM stock_transfers t {where_sql}"),
        params![dir_str, q, by_ref, like],
        |r| r.get(0),
    )?;
    let items = conn
        .prepare(&format!(
            "SELECT t.id, t.direction, t.inv_ref, t.reason, t.supplier, t.at,
                    (SELECT COUNT(*) FROM stock_transfer_items i WHERE i.transfer_id = t.id)
               FROM stock_transfers t
              {where_sql}
              ORDER BY t.at DESC, t.id DESC
              LIMIT ?5 OFFSET ?6"
        ))?
        .query_map(
            params![dir_str, q, by_ref, like, limit.clamp(1, 200), offset.max(0)],
            |r| {
                let id: i64 = r.get(0)?;
                let d = Direction::parse(&r.get::<_, String>(1)?);
                Ok(TransferRow {
                    id,
                    direction: d,
                    inv_type: d.inv_type().into(),
                    ref_no: d.ref_no(id),
                    inv_ref: r.get(2)?,
                    reason: r.get(3)?,
                    supplier: r.get(4)?,
                    at: r.get(5)?,
                    item_count: r.get(6)?,
                })
            },
        )?
        .collect::<Result<_, _>>()?;
    Ok(TransferPage { items, total })
}

pub fn find(db: &Db, no: &str) -> AppResult<Transfer> {
    let conn = db.conn();
    let no = no.trim();
    let upper = no.to_ascii_uppercase();
    let by_ref = ["DLR", "STK"].iter().find_map(|p| {
        upper
            .strip_prefix(p)
            .and_then(|n| n.parse::<i64>().ok())
            .map(|id| (*p, id))
    });
    let id: Option<i64> = match by_ref {
        Some((p, id)) => conn
            .query_row(
                "SELECT id FROM stock_transfers WHERE id = ?1 AND direction = ?2",
                params![id, if p == "DLR" { "in" } else { "out" }],
                |r| r.get(0),
            )
            .optional()?,
        None => conn
            .query_row(
                "SELECT id FROM stock_transfers WHERE inv_ref = ?1 COLLATE NOCASE AND inv_ref <> '' ORDER BY id DESC LIMIT 1",
                [no],
                |r| r.get(0),
            )
            .optional()?,
    };
    let id = id.ok_or_else(|| {
        AppError::not_found(format!(
            "There is no stock transfer with Ref no / Inv No {no}."
        ))
    })?;
    get_with(&conn, id)
}

fn item_of(conn: &Connection, item_id: i64) -> AppResult<(Transfer, TransferItem)> {
    let transfer_id: i64 = conn
        .query_row(
            "SELECT transfer_id FROM stock_transfer_items WHERE id = ?1",
            [item_id],
            |r| r.get(0),
        )
        .optional()?
        .ok_or_else(|| {
            AppError::not_found("That item is no longer on the transfer: find it again.")
        })?;
    let t = get_with(conn, transfer_id)?;
    let item = t
        .lines
        .iter()
        .find(|l| l.id == item_id)
        .cloned()
        .ok_or_else(|| AppError::not_found("That item is no longer on the transfer."))?;
    Ok((t, item))
}

/// Update everything on one item, like theirs: another item, Qty In or Qty Out, Note. Stock follows: by the
/// difference when only the Qty changed; else the old item's goes back and the new one's moves.
pub fn update_line(db: &Db, input: &TransferLineInput, who: &str) -> AppResult<Transfer> {
    let (way, qty) = check_in_out(input.qty_in, input.qty_out)?;
    let note = clean_note(&input.note)?;
    let mut conn = db.conn();
    let tx = conn.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
    let since = last_move(&tx)?;
    let (t, item) = item_of(&tx, input.item_id)?;
    let same_item = input.product_id == item.product_id;
    let (sku, name, unit) = if same_item {
        (item.sku.clone(), item.name.clone(), item.unit.clone())
    } else {
        item_to_move(&tx, input.product_id)?
    };
    if same_item && way == item.direction {
        let delta = way.signed(qty - item.qty);
        if delta.abs() > 1e-9 {
            move_stock(&tx, &t, way, item.product_id, delta, Why::Edit)?;
        }
    } else {
        undo(&tx, &t, &item, Why::Edit)?;
        if way == Direction::In {
            start_at_zero(&tx, input.product_id, t.at)?;
        }
        move_stock(&tx, &t, way, input.product_id, way.signed(qty), Why::Edit)?;
    }
    tx.execute(
        "UPDATE stock_transfer_items
            SET product_id = ?2, sku = ?3, name = ?4, unit = ?5, direction = ?6, qty = ?7, note = ?8 WHERE id = ?1",
        params![item.id, input.product_id, sku, name, unit, way.as_str(), qty, note],
    )?;
    sign_moves(&tx, since, who)?;
    let t = get_with(&tx, t.id)?;
    tx.commit()?;
    Ok(t)
}

/// Take back what this item moved.
fn undo(conn: &Connection, t: &Transfer, item: &TransferItem, why: Why) -> AppResult<()> {
    move_stock(
        conn,
        t,
        item.direction,
        item.product_id,
        -item.direction.signed(item.qty),
        why,
    )
}

/// Delete Item: its stock goes back. The transfer goes with its last item.
pub fn delete_line(db: &Db, item_id: i64, who: &str) -> AppResult<Option<Transfer>> {
    let mut conn = db.conn();
    let tx = conn.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
    let since = last_move(&tx)?;
    let (t, item) = item_of(&tx, item_id)?;
    undo(&tx, &t, &item, Why::Delete)?;
    sign_moves(&tx, since, who)?;
    tx.execute("DELETE FROM stock_transfer_items WHERE id = ?1", [item_id])?;
    let left = if t.lines.len() == 1 {
        tx.execute("DELETE FROM stock_transfers WHERE id = ?1", [t.id])?;
        None
    } else {
        Some(get_with(&tx, t.id)?)
    };
    tx.commit()?;
    Ok(left)
}

/// Delete All: every item's stock goes back, then the transfer.
pub fn delete_all(db: &Db, transfer_id: i64, who: &str) -> AppResult<()> {
    let mut conn = db.conn();
    let tx = conn.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
    let since = last_move(&tx)?;
    let t = get_with(&tx, transfer_id)?;
    for item in &t.lines {
        undo(&tx, &t, item, Why::Delete)?;
    }
    sign_moves(&tx, since, who)?;
    tx.execute(
        "DELETE FROM stock_transfer_items WHERE transfer_id = ?1",
        [t.id],
    )?;
    tx.execute("DELETE FROM stock_transfers WHERE id = ?1", [t.id])?;
    tx.commit()?;
    log::info!("stock transfer {} deleted", t.ref_no);
    Ok(())
}

/// Update the header: Date, Inv No, Reason, Supplier (stock doesn't change).
pub fn update_head(db: &Db, h: &TransferHeadInput) -> AppResult<Transfer> {
    let head = clean_head(Some(h.at), &h.inv_ref, &h.reason, &h.supplier, now_ms())?;
    let mut conn = db.conn();
    let tx = conn.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
    get_with(&tx, h.transfer_id)?;
    tx.execute(
        "UPDATE stock_transfers SET at = ?2, inv_ref = ?3, reason = ?4, supplier = ?5 WHERE id = ?1",
        params![h.transfer_id, head.at, head.inv_ref, head.reason, head.supplier],
    )?;
    let t = get_with(&tx, h.transfer_id)?;
    tx.commit()?;
    Ok(t)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::payments::tests::store;
    use crate::domain::transfers::TransferLine;

    fn stock(db: &Db) -> f64 {
        db.conn()
            .query_row("SELECT stock FROM products WHERE id = 1", [], |r| r.get(0))
            .unwrap()
    }

    fn moves(db: &Db) -> Vec<(String, f64, String)> {
        db.conn()
            .prepare("SELECT reason, delta, note FROM stock_moves WHERE reason LIKE 'transfer%' ORDER BY id")
            .unwrap()
            .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))
            .unwrap()
            .collect::<Result<_, _>>()
            .unwrap()
    }

    fn input(direction: Direction, qty: f64) -> TransferInput {
        TransferInput {
            direction,
            at: None,
            inv_ref: String::new(),
            reason: "REPACKED".into(),
            supplier: String::new(),
            lines: vec![TransferLine { product_id: 1, qty }],
        }
    }

    /// Edit's boxes as they open on the first item, with these Qty.
    fn edit(t: &Transfer, qty_in: f64, qty_out: f64) -> TransferLineInput {
        let l = &t.lines[0];
        TransferLineInput {
            item_id: l.id,
            product_id: l.product_id,
            qty_in,
            qty_out,
            note: l.note.clone(),
        }
    }

    fn stock_of(db: &Db, id: i64) -> f64 {
        crate::db::products::get(db, id).unwrap().stock
    }

    /// A second made-up item with 10 on hand.
    fn nails(db: &Db) -> i64 {
        let mut p = crate::db::products::tests::cement();
        p.sku = "NAI-1".into();
        p.name = "TEST NAILS".into();
        p.unit = "kg".into();
        let id = crate::db::products::save(db, &p).unwrap().id;
        db.conn()
            .execute(
                "UPDATE products SET stock = 10, stock_counted = 1 WHERE id = ?1",
                [id],
            )
            .unwrap();
        id
    }

    #[test]
    fn edit_changes_the_item_itself_and_both_stocks_follow() {
        let db = store();
        let (before, nails) = (stock(&db), nails(&db));
        let t = save(&db, &input(Direction::Out, 3.0), "ana").unwrap();
        let mut e = edit(&t, 0.0, 2.0);
        e.product_id = nails;
        e.note = " wrong  item ".into();
        let l = update_line(&db, &e, "ben").unwrap().lines[0].clone();
        assert_eq!(
            (
                l.sku.as_str(),
                l.name.as_str(),
                l.unit.as_str(),
                l.note.as_str()
            ),
            ("NAI-1", "TEST NAILS", "kg", "wrong item")
        );
        assert_eq!((stock(&db), stock_of(&db, nails)), (before, 8.0));
        // More than the new item has: nothing changes, not even the old item's stock.
        let t = find(&db, &t.ref_no).unwrap();
        let err = update_line(&db, &edit(&t, 0.0, 11.0), "ben")
            .unwrap_err()
            .user_message();
        assert!(err.contains("is in stock."), "{err}");
        assert_eq!((stock(&db), stock_of(&db, nails)), (before, 8.0));
        // Stock Movement says who.
        let who: Vec<String> = db
            .conn()
            .prepare("SELECT encoder FROM stock_moves WHERE reason LIKE 'transfer%' ORDER BY id")
            .unwrap()
            .query_map([], |r| r.get(0))
            .unwrap()
            .collect::<Result<_, _>>()
            .unwrap();
        assert_eq!(who, ["ana", "ben", "ben"]);
    }

    #[test]
    fn edit_moves_a_qty_out_to_qty_in_and_delete_puts_it_back() {
        let db = store();
        let before = stock(&db);
        let t = save(&db, &input(Direction::Out, 4.0), "ana").unwrap();
        let t = update_line(&db, &edit(&t, 5.0, 0.0), "ana").unwrap();
        assert_eq!(
            (t.ref_no.as_str(), t.lines[0].direction, t.lines[0].qty),
            ("STK1", Direction::In, 5.0)
        );
        assert_eq!(stock(&db), before + 5.0);
        let t = update_line(&db, &edit(&t, 6.0, 0.0), "ana").unwrap();
        assert_eq!(stock(&db), before + 6.0);
        assert!(update_line(&db, &edit(&t, 1.0, 1.0), "ana").is_err());
        delete_all(&db, t.id, "ana").unwrap();
        assert_eq!(stock(&db), before);
    }

    #[test]
    fn a_changed_item_says_every_box_old_and_new_in_the_activity_log() {
        use crate::db::activity::{Thing, look};
        let db = store();
        let nails = nails(&db);
        let t = save(&db, &input(Direction::Out, 3.0), "ana").unwrap();
        let line = Thing::TransferLine(t.lines[0].id);
        let was = look(&db, line);
        let mut e = edit(&t, 2.0, 0.0);
        e.product_id = nails;
        e.note = "Wrong item".into();
        update_line(&db, &e, "ben").unwrap();
        let said = was.changes(&look(&db, line)).unwrap();
        for part in [
            "→ NAI-1",
            "→ TEST NAILS",
            "→ kg",
            "Qty In",
            "Qty Out",
            "→ Wrong item",
        ] {
            assert!(said.contains(part), "{part} in {said}");
        }
    }

    #[test]
    fn item_in_and_out_move_stock_with_a_ref_no() {
        let db = store();
        let before = stock(&db);
        assert_eq!(next_ref(&db, Direction::In).unwrap(), "DLR1");
        let a = save(&db, &input(Direction::In, 10.0), "ana").unwrap();
        let b = save(&db, &input(Direction::Out, 4.0), "ana").unwrap();
        assert_eq!(
            (
                a.ref_no.as_str(),
                a.inv_type.as_str(),
                b.ref_no.as_str(),
                b.inv_type.as_str()
            ),
            ("DLR1", "DELIVER", "STK2", "STK TRA")
        );
        assert_eq!(stock(&db), before + 6.0);
        assert_eq!(
            moves(&db),
            vec![
                ("transfer_in".into(), 10.0, "DLR1".into()),
                ("transfer_out".into(), -4.0, "STK2".into())
            ]
        );
        assert_eq!(find(&db, "stk2").unwrap().id, b.id);
    }

    #[test]
    fn item_in_makes_a_nan_item_known_and_item_out_does_not() {
        let db = store();
        crate::db::products::tests::make_nan(&db, 1, -5.0);
        let counted = |db: &Db| crate::db::products::get(db, 1).unwrap().stock_counted;
        save(&db, &input(Direction::Out, 1.0), "ana").unwrap();
        assert!(!counted(&db));
        let t = save(&db, &input(Direction::In, 10.0), "ana").unwrap();
        assert_eq!((stock(&db), counted(&db)), (10.0, true));
        delete_all(&db, t.id, "ana").unwrap();
        assert_eq!(stock(&db), 0.0);
    }

    #[test]
    fn item_out_refuses_more_than_in_stock_and_saves_nothing() {
        let db = store();
        let have = stock(&db);
        let err = save(&db, &input(Direction::Out, have + 1.0), "ana")
            .unwrap_err()
            .user_message();
        assert!(err.contains("is in stock."), "{err}");
        assert_eq!(stock(&db), have);
        let n: i64 = db
            .conn()
            .query_row("SELECT COUNT(*) FROM stock_transfers", [], |r| r.get(0))
            .unwrap();
        assert_eq!(n, 0);
    }

    #[test]
    fn edit_qty_delete_item_and_delete_all_put_stock_back() {
        let db = store();
        let before = stock(&db);
        let mut two = input(Direction::Out, 3.0);
        two.inv_ref = "17633".into();
        two.lines.push(TransferLine {
            product_id: 1,
            qty: 2.0,
        });
        let t = save(&db, &two, "ana").unwrap();
        assert_eq!(stock(&db), before - 5.0);
        let t = update_line(&db, &edit(&t, 0.0, 1.0), "ana").unwrap();
        assert_eq!(stock(&db), before - 3.0);
        assert_eq!(find(&db, "17633").unwrap().lines[0].qty, 1.0);
        let left = delete_line(&db, t.lines[0].id, "ana").unwrap().unwrap();
        assert_eq!(stock(&db), before - 2.0);
        delete_all(&db, left.id, "ana").unwrap();
        assert_eq!(stock(&db), before);
        assert!(find(&db, "17633").is_err());
        assert_eq!(
            next_ref(&db, Direction::Out).unwrap(),
            "STK2",
            "a REF. NO is never used again"
        );
        assert!(
            moves(&db)
                .iter()
                .any(|m| m.0 == "transfer_delete" && m.2 == "17633 deleted")
        );
    }

    #[test]
    fn taking_back_an_item_in_already_sold_is_refused() {
        let db = store();
        let have = stock(&db);
        let t = save(&db, &input(Direction::In, 5.0), "ana").unwrap();
        save(&db, &input(Direction::Out, have + 5.0), "ana").unwrap();
        let err = delete_all(&db, t.id, "ana").unwrap_err().user_message();
        assert!(err.contains("already sold or moved out"), "{err}");
        let h = TransferHeadInput {
            transfer_id: t.id,
            at: t.at,
            inv_ref: "DR-9".into(),
            reason: "Display".into(),
            supplier: "Test Steel".into(),
        };
        let after = update_head(&db, &h).unwrap();
        assert_eq!(
            (after.inv_ref.as_str(), after.supplier.as_str()),
            ("DR-9", "Test Steel")
        );
    }
}
