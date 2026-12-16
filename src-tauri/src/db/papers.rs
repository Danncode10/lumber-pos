//! Finding a saved paper without knowing its number (Edit/Delete Cust. Sales Entry, Edit/Delete Purchase): the saved
//! invoices or deliveries, newest first, whose INV REF NO, customer / supplier or an item contains what is typed.

use super::Db;
use crate::domain::money::Cents;
use crate::error::AppResult;
use rusqlite::params;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum PaperKind {
    Sale,
    Purchase,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Paper {
    pub at: i64,
    pub inv_ref: String,
    /// The customer or supplier.
    pub party: String,
    pub inv_type: String,
    pub total_cents: Cents,
    /// The item that matches what was typed, else the first one.
    pub item: String,
    pub unit: String,
    pub qty: f64,
    /// How many lines the paper has.
    pub lines: i64,
}

#[derive(Debug, Serialize)]
pub struct PaperPage {
    pub items: Vec<Paper>,
    pub total: i64,
}

/// Table, date, party, its lines' table and their link, and the paid-so-far link column.
struct Names {
    table: &'static str,
    at: &'static str,
    party: &'static str,
    lines: &'static str,
    link: &'static str,
    returns: &'static str,
}

fn names(kind: PaperKind) -> Names {
    match kind {
        PaperKind::Sale => Names {
            table: "sales",
            at: "created_at",
            party: "customer",
            lines: "sale_items",
            link: "sale_id",
            returns: "sales_returns",
        },
        PaperKind::Purchase => Names {
            table: "purchases",
            at: "purchased_at",
            party: "supplier",
            lines: "purchase_items",
            link: "purchase_id",
            returns: "purchase_returns",
        },
    }
}

/// One page of the papers that match, newest first. Nothing typed = all of them.
pub fn page(
    db: &Db,
    kind: PaperKind,
    query: &str,
    offset: i64,
    limit: i64,
) -> AppResult<PaperPage> {
    let typed = query.split_whitespace().collect::<Vec<_>>().join(" ");
    let like = format!(
        "%{}%",
        typed
            .replace('\\', "\\\\")
            .replace('%', "\\%")
            .replace('_', "\\_")
    );
    let Names {
        table,
        at,
        party,
        lines,
        link,
        ..
    } = names(kind);
    let filter = if typed.is_empty() {
        // ?1 stays bound.
        "inv_ref <> '' AND ?1 IS NOT NULL".to_string()
    } else {
        format!(
            "inv_ref <> '' AND (inv_ref LIKE ?1 ESCAPE '\\' OR {party} LIKE ?1 ESCAPE '\\'
              OR id IN (SELECT i.{link} FROM products pr JOIN {lines} i ON i.product_id = pr.id
                         WHERE pr.name LIKE ?1 ESCAPE '\\' OR pr.sku LIKE ?1 ESCAPE '\\'))"
        )
    };
    let conn = db.conn();
    let total = conn.query_row(
        &format!("SELECT COUNT(*) FROM {table} WHERE {filter}"),
        [&like],
        |r| r.get(0),
    )?;
    // The page first, then its item lines: only for the rows shown.
    let sql = format!(
        "SELECT p.{at}, p.inv_ref, p.{party}, p.inv_type, p.total_cents,
                COALESCE(i.name, ''), COALESCE(i.unit, ''), COALESCE(i.qty, 0),
                (SELECT COUNT(*) FROM {lines} WHERE {link} = p.id)
           FROM (SELECT * FROM {table} WHERE {filter} ORDER BY {at} DESC, id DESC LIMIT ?2 OFFSET ?3) p
           LEFT JOIN {lines} i ON i.id =
                (SELECT x.id FROM {lines} x JOIN products pr ON pr.id = x.product_id WHERE x.{link} = p.id
                  ORDER BY (pr.name LIKE ?1 ESCAPE '\\' OR pr.sku LIKE ?1 ESCAPE '\\') DESC, x.id LIMIT 1)
          ORDER BY p.{at} DESC, p.id DESC"
    );
    let mut stmt = conn.prepare(&sql)?;
    let items = stmt
        .query_map(params![like, limit.clamp(1, 200), offset.max(0)], |r| {
            Ok(Paper {
                at: r.get(0)?,
                inv_ref: r.get(1)?,
                party: r.get(2)?,
                inv_type: r.get(3)?,
                total_cents: r.get(4)?,
                item: r.get(5)?,
                unit: r.get(6)?,
                qty: r.get(7)?,
                lines: r.get(8)?,
            })
        })?
        .collect::<rusqlite::Result<_>>()?;
    Ok(PaperPage { items, total })
}

/// What is still owed on a paper: a CHARGE one's total less its payments and returns; 0 for CASH.
pub fn balance(db: &Db, kind: PaperKind, id: i64) -> AppResult<Cents> {
    let Names {
        table,
        link,
        returns,
        ..
    } = names(kind);
    Ok(db.conn().query_row(
        &format!(
            "SELECT CASE WHEN inv_type <> 'CHARGE' THEN 0 ELSE MAX(0, total_cents
                      - COALESCE((SELECT SUM(amount_cents) FROM payment_lines WHERE {link} = ?1), 0)
                      - COALESCE((SELECT SUM(total_cents) FROM {returns} WHERE {link} = ?1), 0)) END
               FROM {table} WHERE id = ?1"
        ),
        [id],
        |r| r.get(0),
    )?)
}

/// The INV REF NO saved last (not the newest date: the last one typed in), "" when there is none.
pub fn last_ref(db: &Db, kind: PaperKind) -> AppResult<String> {
    let table = names(kind).table;
    Ok(db.conn().query_row(
        &format!("SELECT COALESCE((SELECT inv_ref FROM {table} WHERE inv_ref <> '' ORDER BY id DESC LIMIT 1), '')"),
        [],
        |r| r.get(0),
    )?)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::products::{self, tests::cement};
    use crate::db::purchases::{
        self,
        tests::{delivery, supplier},
    };

    #[test]
    fn a_delivery_is_found_by_number_supplier_or_item() {
        let db = Db::in_memory().unwrap();
        supplier(&db, "Test Steel");
        supplier(&db, "Other Supply");
        let c = products::save(&db, &cement()).unwrap();
        let mut nail = cement();
        nail.sku = "NAI-3".into();
        nail.name = "TEST NAIL 100%".into();
        let n = products::save(&db, &nail).unwrap();
        let mut first = delivery(c.id, 20.0, 25_000, 26_500);
        first
            .lines
            .push(delivery(n.id, 5.0, 100, 200).lines.remove(0));
        purchases::save(&db, &first).unwrap();
        let mut second = delivery(c.id, 2.0, 25_000, 26_500);
        second.inv_ref = "X-77".into();
        second.supplier = "Other Supply".into();
        second.inv_type = crate::domain::invoice::InvType::Cash;
        // An older paper typed in later: below in the list, but the last one saved.
        second.purchased_at = Some(1_700_000_000_000);
        let cash = purchases::save(&db, &second).unwrap();

        let refs = |q: &str| -> Vec<String> {
            let p = page(&db, PaperKind::Purchase, q, 0, 50).unwrap();
            assert_eq!(p.total, i64::try_from(p.items.len()).unwrap());
            p.items.into_iter().map(|x| x.inv_ref).collect()
        };
        assert_eq!(refs(""), ["DR-1001", "X-77"]);
        assert_eq!(refs("x-7"), ["X-77"]);
        assert_eq!(refs("other"), ["X-77"]);
        assert_eq!(refs(" test  nail "), ["DR-1001"]);
        assert_eq!(refs("100%"), ["DR-1001"]);
        assert!(refs("1_0").is_empty());

        // The matching item is the one shown, else the first.
        let one = |q: &str| {
            page(&db, PaperKind::Purchase, q, 0, 1)
                .unwrap()
                .items
                .remove(0)
        };
        assert_eq!(
            (one("nail").item.as_str(), one("nail").qty),
            ("TEST NAIL 100%", 5.0)
        );
        assert_eq!(
            (one("DR-").item.as_str(), one("DR-").lines),
            (c.name.as_str(), 2)
        );
        assert_eq!(
            page(&db, PaperKind::Purchase, "", 1, 1).unwrap().items[0].inv_ref,
            "X-77"
        );

        assert_eq!(last_ref(&db, PaperKind::Purchase).unwrap(), "X-77");
        assert_eq!(last_ref(&db, PaperKind::Sale).unwrap(), "");
        assert_eq!(balance(&db, PaperKind::Purchase, cash.id).unwrap(), 0);
        assert_eq!(
            balance(&db, PaperKind::Purchase, cash.id - 1).unwrap(),
            500_500
        );
        assert!(
            page(&db, PaperKind::Sale, "nail", 0, 50)
                .unwrap()
                .items
                .is_empty()
        );
    }
}
