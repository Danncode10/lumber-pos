//! Report → Print Inventory by Location (their `pdfinv1`) and Print Inv. Master List (`pmlist1`): the active items of
//! one Stante Location (or all), by description, with Stock on Hand (and the price and Total for the master list).
//! Sent a page at a time; the count and the grand Total are worked out in SQL. Printing asks for its lines by page,
//! or for the items picked one by one (`ids`).

use super::Db;
use crate::domain::money::Cents;
use crate::error::{AppError, AppResult};
use serde::{Deserialize, Serialize};

const MAX_PAGE: i64 = 500;
/// Items picked one by one (Add) for a print: more = use Select all.
pub const MAX_IDS: usize = 2_000;

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InvListQuery {
    /// Stante Location; `None` or empty = every location.
    pub location: Option<String>,
    /// Only these items (the ones picked with Add); `None` = every item of the location.
    pub ids: Option<Vec<i64>>,
    /// Update Pricelist's Description box: code or description containing it; `None` / empty = all.
    #[serde(default)]
    pub find: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InvLine {
    pub id: i64,
    pub code: String,
    pub description: String,
    pub um: String,
    /// Stock on Hand; `None` = not counted yet (blank, like the rest of the app).
    pub qty: Option<f64>,
    pub price_cents: Cents,
    /// Qty × Price, to the centavo; 0 when not counted.
    pub total_cents: Cents,
    /// Stante Location.
    pub location: String,
    /// Base Price (Unit Price), 30 Days (Credit), 60 Days (Price A), W S Price (Price B): Update Pricelist's columns.
    pub cost_cents: Cents,
    pub credit_cents: Cents,
    pub price_a_cents: Cents,
    pub price_b_cents: Cents,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InvListPage {
    pub items: Vec<InvLine>,
    pub total: i64,
    /// Sum of every line's Total (the master list's Total).
    pub total_cents: Cents,
}

/// One page of the list, by description.
pub fn page(db: &Db, q: &InvListQuery, offset: i64, limit: i64) -> AppResult<InvListPage> {
    if q.ids.as_ref().is_some_and(|ids| ids.len() > MAX_IDS) {
        return Err(AppError::invalid(format!(
            "Too many items picked (more than {MAX_IDS}). Use Select all instead."
        )));
    }
    let conn = db.conn();
    let location = q
        .location
        .as_deref()
        .map(str::trim)
        .filter(|l| !l.is_empty())
        .map(str::to_owned);
    let has_ids = q.ids.is_some();
    // The picked ids as a JSON array, read with json_each (numbers only, so nothing else can get in).
    let list = format!(
        "[{}]",
        q.ids
            .iter()
            .flatten()
            .map(i64::to_string)
            .collect::<Vec<_>>()
            .join(",")
    );
    let find = q
        .find
        .as_deref()
        .map(|f| f.split_whitespace().collect::<Vec<_>>().join(" "))
        .filter(|f| !f.is_empty())
        .map(|f| {
            format!(
                "%{}%",
                f.replace('\\', "\\\\")
                    .replace('%', "\\%")
                    .replace('_', "\\_")
            )
        });
    let filter = "active = 1
         AND (?1 IS NULL OR location = ?1 COLLATE NOCASE)
         AND (?2 = 0 OR id IN (SELECT value FROM json_each(?3)))
         AND (?4 IS NULL OR name LIKE ?4 ESCAPE '\\' OR sku LIKE ?4 ESCAPE '\\')";
    let total_expr =
        "CASE WHEN stock_counted = 1 THEN CAST(ROUND(stock * price_cents) AS INTEGER) ELSE 0 END";
    let (total, total_cents): (i64, Cents) = conn.query_row(
        &format!("SELECT COUNT(*), COALESCE(SUM({total_expr}), 0) FROM products WHERE {filter}"),
        rusqlite::params![location, has_ids, list, find],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )?;
    let items = conn
        .prepare(&format!(
            "SELECT id, sku, name, unit, CASE WHEN stock_counted = 1 THEN stock END, price_cents, {total_expr},
                    location, cost_cents, credit_cents, price_a_cents, price_b_cents
               FROM products WHERE {filter}
              ORDER BY name COLLATE NOCASE, id LIMIT ?5 OFFSET ?6"
        ))?
        .query_map(
            rusqlite::params![location, has_ids, list, find, limit.clamp(1, MAX_PAGE), offset.max(0)],
            |r| {
                Ok(InvLine {
                    id: r.get(0)?,
                    code: r.get(1)?,
                    description: r.get(2)?,
                    um: r.get(3)?,
                    qty: r.get(4)?,
                    price_cents: r.get(5)?,
                    total_cents: r.get(6)?,
                    location: r.get(7)?,
                    cost_cents: r.get(8)?,
                    credit_cents: r.get(9)?,
                    price_a_cents: r.get(10)?,
                    price_b_cents: r.get(11)?,
                })
            },
        )?
        .collect::<Result<_, _>>()?;
    Ok(InvListPage {
        items,
        total,
        total_cents,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::products::{self, tests::cement};

    fn item(db: &Db, sku: &str, name: &str, location: &str, stock: f64) -> i64 {
        let mut p = cement();
        p.sku = sku.into();
        p.name = name.into();
        p.location = location.into();
        p.initial_stock = stock;
        products::save(db, &p).unwrap().id
    }

    #[test]
    fn lists_one_location_by_description_with_the_total() {
        let db = Db::in_memory().unwrap();
        item(&db, "B-1", "Bolt", "RACK1", 4.0);
        let a = item(&db, "A-1", "Anchor", "rack1", 2.0);
        item(&db, "C-1", "Chain", "RACK2", 1.0);
        let hidden = item(&db, "D-1", "Drill", "RACK1", 1.0);
        products::set_active(&db, hidden, false).unwrap();
        let q = InvListQuery {
            location: Some("Rack1".into()),
            ids: None,
            find: None,
        };
        let p = page(&db, &q, 0, 50).unwrap();
        assert_eq!(
            p.items.iter().map(|l| l.code.as_str()).collect::<Vec<_>>(),
            vec!["A-1", "B-1"],
            "by description, hidden items left out"
        );
        assert_eq!(p.total, 2);
        assert_eq!(p.items[0].total_cents, 2 * 26_500);
        assert_eq!(p.total_cents, 6 * 26_500);
        let all = page(&db, &InvListQuery::default(), 0, 1).unwrap();
        assert_eq!(
            (all.total, all.items.len()),
            (3, 1),
            "every location, a page at a time"
        );
        let picked = page(
            &db,
            &InvListQuery {
                location: None,
                ids: Some(vec![a]),
                find: None,
            },
            0,
            50,
        )
        .unwrap();
        assert_eq!(picked.items.len(), 1);
        assert_eq!(picked.items[0].id, a);
        let found = page(
            &db,
            &InvListQuery {
                find: Some("  chai ".into()),
                ..InvListQuery::default()
            },
            0,
            50,
        )
        .unwrap();
        assert_eq!((found.total, found.items[0].code.as_str()), (1, "C-1"));
        assert_eq!(found.items[0].location, "RACK2");
        assert_eq!(found.items[0].cost_cents, 24_000);
    }

    #[test]
    fn an_item_not_counted_has_no_qty_and_no_total() {
        let db = Db::in_memory().unwrap();
        let id = item(&db, "A-1", "Anchor", "", 0.0);
        db.conn()
            .execute("UPDATE products SET stock_counted = 0 WHERE id = ?1", [id])
            .unwrap();
        let p = page(&db, &InvListQuery::default(), 0, 50).unwrap();
        assert_eq!(
            (p.items[0].qty, p.items[0].total_cents, p.total_cents),
            (None, 0, 0)
        );
    }

    #[test]
    fn too_many_picks_are_refused() {
        let db = Db::in_memory().unwrap();
        let q = InvListQuery {
            location: None,
            ids: Some((0..=MAX_IDS as i64).collect()),
            find: None,
        };
        assert!(
            page(&db, &q, 0, 50)
                .unwrap_err()
                .user_message()
                .contains("Select all")
        );
    }
}
