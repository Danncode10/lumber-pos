//! Stock on Hand check (Settings, after loading the old system's data). Where their stored Stock on Hand
//! differed from what their history adds up to, the load wrote one closing line "Stock on Hand in the old
//! system". The owner looks at each and keeps their figure or the history's; either way the line is marked
//! checked, and using the history's number is a logged count.

use super::{Db, products::record_move};
use crate::domain::stock::round_qty;
use crate::error::{AppError, AppResult};
use rusqlite::{OptionalExtension, params};
use serde::Serialize;

/// The note of a closing line still to check (also in the v19 index).
pub const CLOSING_NOTE: &str = "Stock on Hand in the old system";
/// The note once the owner has decided.
pub const CHECKED_NOTE: &str = "Stock on Hand in the old system (checked)";
const MAX_PAGE: i64 = 200;

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CheckRow {
    /// The closing line to decide on.
    pub move_id: i64,
    pub product_id: i64,
    pub sku: String,
    pub name: String,
    pub unit: String,
    /// Their figure: Stock on Hand now.
    pub stock: f64,
    /// What the history adds up to: Stock on Hand without the closing line.
    pub from_history: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CheckPage {
    pub items: Vec<CheckRow>,
    pub total: i64,
}

/// Items still to check, biggest difference first (counted items only: NaN items have no closing line).
pub fn list(db: &Db, offset: i64, limit: i64) -> AppResult<CheckPage> {
    let conn = db.conn();
    let limit = limit.clamp(1, MAX_PAGE);
    let total: i64 = conn.query_row(
        "SELECT COUNT(*) FROM stock_moves m JOIN products p ON p.id = m.product_id
          WHERE m.reason = 'import' AND m.note = ?1 AND p.stock_counted = 1",
        [CLOSING_NOTE],
        |r| r.get(0),
    )?;
    let mut stmt = conn.prepare(
        "SELECT m.id, p.id, p.sku, p.name, p.unit, p.stock, m.delta
           FROM stock_moves m JOIN products p ON p.id = m.product_id
          WHERE m.reason = 'import' AND m.note = ?1 AND p.stock_counted = 1
          ORDER BY abs(m.delta) DESC, p.name COLLATE NOCASE, m.id
          LIMIT ?2 OFFSET ?3",
    )?;
    let items = stmt
        .query_map(params![CLOSING_NOTE, limit, offset.max(0)], |r| {
            let stock: f64 = r.get(5)?;
            let delta: f64 = r.get(6)?;
            Ok(CheckRow {
                move_id: r.get(0)?,
                product_id: r.get(1)?,
                sku: r.get(2)?,
                name: r.get(3)?,
                unit: r.get(4)?,
                stock: round_qty(stock),
                from_history: round_qty(stock - delta),
            })
        })?
        .collect::<Result<_, _>>()?;
    Ok(CheckPage { items, total })
}

/// Decide one item: keep their figure, or use the history's (a logged count that takes the closing line back).
pub fn decide(db: &Db, move_id: i64, use_history: bool) -> AppResult<()> {
    let mut conn = db.conn();
    let tx = conn.transaction()?;
    let found: Option<(i64, f64)> = tx
        .query_row(
            "SELECT product_id, delta FROM stock_moves WHERE id = ?1 AND reason = 'import' AND note = ?2",
            params![move_id, CLOSING_NOTE],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()?;
    let Some((product_id, delta)) = found else {
        return Err(AppError::not_found(
            "That item was already checked. Press Try again to see the list now.",
        ));
    };
    if use_history {
        record_move(
            &tx,
            product_id,
            -delta,
            "count",
            "Stock on Hand check: the history's number kept",
        )?;
        tx.execute(
            "UPDATE products SET stock = round(stock - ?2, 3) WHERE id = ?1",
            params![product_id, delta],
        )?;
    }
    tx.execute(
        "UPDATE stock_moves SET note = ?2 WHERE id = ?1",
        params![move_id, CHECKED_NOTE],
    )?;
    tx.commit()?;
    log::info!(
        "stock check: product {product_id} {}",
        if use_history {
            "uses the history"
        } else {
            "keeps their figure"
        }
    );
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::products::{self, tests::cement};

    /// An item whose history adds up to 12 while their figure was 10: closing line −2.
    fn item_with_closing(db: &Db) -> (i64, i64) {
        let p = products::save(db, &cement()).unwrap();
        let conn = db.conn();
        conn.execute("UPDATE products SET stock = 10 WHERE id = ?1", [p.id])
            .unwrap();
        record_move(&conn, p.id, -2.0, "import", CLOSING_NOTE).unwrap();
        (p.id, conn.last_insert_rowid())
    }

    fn stock(db: &Db, id: i64) -> f64 {
        db.conn()
            .query_row("SELECT stock FROM products WHERE id = ?1", [id], |r| {
                r.get(0)
            })
            .unwrap()
    }

    #[test]
    fn lists_their_figure_and_the_historys_and_keeping_theirs_changes_no_stock() {
        let db = Db::in_memory().unwrap();
        let (pid, mid) = item_with_closing(&db);
        let page = list(&db, 0, 50).unwrap();
        assert_eq!(page.total, 1);
        assert_eq!(
            (
                page.items[0].move_id,
                page.items[0].stock,
                page.items[0].from_history
            ),
            (mid, 10.0, 12.0)
        );
        decide(&db, mid, false).unwrap();
        assert_eq!(stock(&db, pid), 10.0);
        assert_eq!(list(&db, 0, 50).unwrap().total, 0);
        let err = decide(&db, mid, true).unwrap_err().user_message();
        assert!(err.contains("already checked"), "{err}");
    }

    #[test]
    fn using_the_history_is_a_logged_count_and_stock_still_matches_its_moves() {
        let db = Db::in_memory().unwrap();
        let (pid, mid) = item_with_closing(&db);
        decide(&db, mid, true).unwrap();
        assert_eq!(stock(&db, pid), 12.0);
        let (count_delta, note): (f64, String) = db
            .conn()
            .query_row(
                "SELECT delta, note FROM stock_moves WHERE product_id = ?1 AND reason = 'count'",
                [pid],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .unwrap();
        assert_eq!(count_delta, 2.0);
        assert!(note.contains("history"));
        let checked: String = db
            .conn()
            .query_row("SELECT note FROM stock_moves WHERE id = ?1", [mid], |r| {
                r.get(0)
            })
            .unwrap();
        assert_eq!(checked, CHECKED_NOTE);
    }

    #[test]
    fn nan_items_are_not_listed() {
        let db = Db::in_memory().unwrap();
        let (pid, _) = item_with_closing(&db);
        db.conn()
            .execute("UPDATE products SET stock_counted = 0 WHERE id = ?1", [pid])
            .unwrap();
        assert_eq!(list(&db, 0, 50).unwrap().total, 0);
    }
}
