//! Price history (`price_changes`) and the "same item?" hint. Rules: `domain::prices`.

use super::{Db, now_ms};
use crate::domain::money::Cents;
use crate::domain::prices::{Change, PriceField, Prices, looks_same, value_at};
use crate::error::{AppError, AppResult};
use rusqlite::{Connection, params};
use serde::Serialize;

/// Most sales lines shown under the history (newest kept).
pub const MAX_SOLD_ROWS: i64 = 500;
/// Most look-alike items named in the hint.
const MAX_SIMILAR: usize = 5;

/// Write price changes in the caller's transaction.
pub(crate) fn record(
    conn: &Connection,
    product_id: i64,
    changes: &[Change],
    note: &str,
) -> AppResult<()> {
    let mut stmt = conn.prepare_cached(
        "INSERT INTO price_changes (product_id, field, old_cents, new_cents, changed_at, note)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
    )?;
    let now = now_ms();
    for c in changes {
        stmt.execute(params![product_id, c.field.key(), c.old, c.new, now, note])?;
    }
    Ok(())
}

/// Change one price of an item now (Customer Sales Entry's price list, after the encoder confirmed),
/// with its Price history row. Retail (Cash) Price above 0; Unit Price (cost) and Credit 0 or more.
pub fn set_one(
    db: &Db,
    product_id: i64,
    field: PriceField,
    cents: Cents,
    note: &str,
) -> AppResult<()> {
    let column = match field {
        PriceField::Cash => "price_cents",
        PriceField::Cost => "cost_cents",
        PriceField::Credit => "credit_cents",
        PriceField::PriceA => "price_a_cents",
        PriceField::PriceB => {
            return Err(AppError::invalid("That price is changed in Product Entry."));
        }
    };
    if !(0..=crate::domain::money::MAX_CENTS).contains(&cents)
        || (field == PriceField::Cash && cents == 0)
    {
        return Err(AppError::invalid("Type a price above 0."));
    }
    let mut conn = db.conn();
    let tx = conn.transaction()?;
    let p = super::products::get_with(&tx, product_id)?;
    let old = super::products::prices_of(&p).get(field);
    if old != cents {
        let extra = if field == PriceField::Cash {
            ", price_has_vat = 1"
        } else {
            ""
        };
        tx.execute(
            &format!("UPDATE products SET {column} = ?1, updated_at = ?2{extra} WHERE id = ?3"),
            params![cents, now_ms(), product_id],
        )?;
        record(
            &tx,
            product_id,
            &[Change {
                field,
                old: Some(old),
                new: cents,
            }],
            note,
        )?;
    }
    tx.commit()?;
    Ok(())
}

/// One change of a price: when, from, to.
type Step = (i64, Option<Cents>, Cents);

/// An item's prices at `at_ms` (see `domain::prices::value_at`); `current` is what it has now.
pub(crate) fn prices_at(
    conn: &Connection,
    product_id: i64,
    at_ms: i64,
    current: Prices,
) -> AppResult<Prices> {
    let mut stmt = conn.prepare_cached(
        "SELECT field, changed_at, old_cents, new_cents FROM price_changes
         WHERE product_id = ?1 ORDER BY changed_at, id",
    )?;
    let rows = stmt.query_map([product_id], |r| {
        Ok((
            r.get::<_, String>(0)?,
            r.get::<_, i64>(1)?,
            r.get::<_, Option<Cents>>(2)?,
            r.get::<_, Cents>(3)?,
        ))
    })?;
    let mut by_field: Vec<(PriceField, Vec<Step>)> = PriceField::ALL
        .into_iter()
        .map(|f| (f, Vec::new()))
        .collect();
    for row in rows {
        let (field, at, old, new) = row?;
        if let Some(slot) =
            PriceField::from_key(&field).and_then(|f| by_field.iter_mut().find(|(g, _)| *g == f))
        {
            slot.1.push((at, old, new));
        }
    }
    let at = |f: PriceField| {
        by_field
            .iter()
            .find(|(g, _)| *g == f)
            .map_or(current.get(f), |(_, ch)| {
                value_at(ch, at_ms, current.get(f))
            })
    };
    Ok(Prices {
        cash: at(PriceField::Cash),
        cost: at(PriceField::Cost),
        credit: at(PriceField::Credit),
        price_a: at(PriceField::PriceA),
        price_b: at(PriceField::PriceB),
    })
}

/// The prices of a shown item on a day (Customer Sales Entry with an earlier Date).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DatedPrices {
    pub product_id: i64,
    pub cash_cents: Cents,
    pub cost_cents: Cents,
    pub credit_cents: Cents,
    pub price_a_cents: Cents,
    pub price_b_cents: Cents,
}

/// Most items priced in one call (the billing grid shows 200).
const MAX_DATED: usize = 500;

/// The prices of these items at `at_ms`; unknown ids are skipped.
pub fn dated(db: &Db, product_ids: &[i64], at_ms: i64) -> AppResult<Vec<DatedPrices>> {
    if product_ids.len() > MAX_DATED {
        return Err(AppError::invalid("Too many items at once."));
    }
    let conn = db.conn();
    let mut out = Vec::with_capacity(product_ids.len());
    for &id in product_ids {
        let Ok(p) = super::products::get_with(&conn, id) else {
            continue;
        };
        let now = Prices {
            cash: p.price_cents,
            cost: p.cost_cents,
            credit: p.levels.credit_cents,
            price_a: p.levels.price_a_cents,
            price_b: p.levels.price_b_cents,
        };
        let then = prices_at(&conn, id, at_ms, now)?;
        out.push(DatedPrices {
            product_id: id,
            cash_cents: then.cash,
            cost_cents: then.cost,
            credit_cents: then.credit,
            price_a_cents: then.price_a,
            price_b_cents: then.price_b,
        });
    }
    Ok(out)
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PriceChange {
    pub at_ms: i64,
    pub field: PriceField,
    /// `None`: the item's first price.
    pub old_cents: Option<Cents>,
    pub new_cents: Cents,
    pub changed_by: String,
    pub note: String,
}

/// A sale line of the item: the price it was really sold at.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SoldAt {
    pub at_ms: i64,
    pub inv_no: String,
    pub customer: String,
    pub qty: f64,
    pub price_cents: Cents,
    pub cost_cents: Cents,
    pub level: String,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PriceHistory {
    /// Oldest first.
    pub changes: Vec<PriceChange>,
    /// Oldest first, at most `MAX_SOLD_ROWS` (the newest).
    pub sold: Vec<SoldAt>,
    pub sold_total: i64,
}

pub fn history(db: &Db, product_id: i64) -> AppResult<PriceHistory> {
    let conn = db.conn();
    let exists: i64 = conn.query_row(
        "SELECT COUNT(*) FROM products WHERE id = ?1",
        [product_id],
        |r| r.get(0),
    )?;
    if exists == 0 {
        return Err(AppError::not_found("That item no longer exists."));
    }
    let mut stmt = conn.prepare(
        "SELECT changed_at, field, old_cents, new_cents, changed_by, note FROM price_changes
          WHERE product_id = ?1 ORDER BY changed_at, id",
    )?;
    let changes = stmt
        .query_map([product_id], |r| {
            let key: String = r.get(1)?;
            Ok((r.get(0)?, key, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?))
        })?
        .filter_map(|row| match row {
            Ok((at_ms, key, old_cents, new_cents, changed_by, note)) => PriceField::from_key(&key)
                .map(|field| {
                    Ok(PriceChange {
                        at_ms,
                        field,
                        old_cents,
                        new_cents,
                        changed_by,
                        note,
                    })
                }),
            Err(e) => Some(Err(e)),
        })
        .collect::<Result<Vec<_>, _>>()?;
    let sold_total: i64 = conn.query_row(
        "SELECT COUNT(*) FROM sale_items WHERE product_id = ?1",
        [product_id],
        |r| r.get(0),
    )?;
    let mut stmt = conn.prepare(
        "SELECT s.created_at, CASE WHEN s.inv_ref <> '' THEN s.inv_ref ELSE s.receipt_no END, s.customer,
                i.qty, i.price_cents, i.cost_cents, i.price_level
           FROM sale_items i JOIN sales s ON s.id = i.sale_id
          WHERE i.product_id = ?1 ORDER BY s.created_at DESC, i.id DESC LIMIT ?2",
    )?;
    let mut sold = stmt
        .query_map(params![product_id, MAX_SOLD_ROWS], |r| {
            Ok(SoldAt {
                at_ms: r.get(0)?,
                inv_no: r.get(1)?,
                customer: r.get(2)?,
                qty: r.get(3)?,
                price_cents: r.get(4)?,
                cost_cents: r.get(5)?,
                level: r.get(6)?,
            })
        })?
        .collect::<Result<Vec<_>, _>>()?;
    sold.reverse();
    Ok(PriceHistory {
        changes,
        sold,
        sold_total,
    })
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SimilarItem {
    pub id: i64,
    pub sku: String,
    pub name: String,
    pub price_cents: Cents,
}

/// Items (shown ones) whose description looks like `name`, except `except_id` (the item being edited).
pub fn similar(db: &Db, name: &str, except_id: Option<i64>) -> AppResult<Vec<SimilarItem>> {
    let name = name.trim();
    if name.chars().count() < 3 {
        return Ok(Vec::new());
    }
    let conn = db.conn();
    let mut stmt = conn.prepare(
        "SELECT id, sku, name, price_cents FROM products WHERE active = 1 AND id IS NOT ?1",
    )?;
    let rows = stmt.query_map([except_id], |r| {
        Ok(SimilarItem {
            id: r.get(0)?,
            sku: r.get(1)?,
            name: r.get(2)?,
            price_cents: r.get(3)?,
        })
    })?;
    let mut out = Vec::new();
    for row in rows {
        let item = row?;
        if looks_same(name, &item.name) {
            out.push(item);
            if out.len() == MAX_SIMILAR {
                break;
            }
        }
    }
    Ok(out)
}

#[cfg(test)]
mod tests {

    #[test]
    fn one_price_is_changed_with_its_history_and_wrong_prices_are_refused() {
        let db = Db::in_memory().unwrap();
        let p = crate::db::products::save(&db, &crate::db::products::tests::cement()).unwrap();
        set_one(
            &db,
            p.id,
            PriceField::Cash,
            27_000,
            "Customer Sales Entry (price list)",
        )
        .unwrap();
        set_one(
            &db,
            p.id,
            PriceField::Cost,
            25_000,
            "Customer Sales Entry (price list)",
        )
        .unwrap();
        set_one(&db, p.id, PriceField::Credit, 0, "x").unwrap(); // unchanged: no row
        let now = crate::db::products::get(&db, p.id).unwrap();
        assert_eq!((now.price_cents, now.cost_cents), (27_000, 25_000));
        let h = history(&db, p.id).unwrap();
        let last = h.changes.last().unwrap();
        assert_eq!(
            (last.field, last.old_cents, last.new_cents),
            (PriceField::Cost, Some(24_000), 25_000)
        );
        assert_eq!(last.note, "Customer Sales Entry (price list)");
        assert!(set_one(&db, p.id, PriceField::Cash, 0, "x").is_err());
        assert!(set_one(&db, p.id, PriceField::Cost, -1, "x").is_err());
        assert!(set_one(&db, p.id, PriceField::PriceB, 100, "x").is_err());
        set_one(&db, p.id, PriceField::PriceA, 100, "x").unwrap();
    }

    use super::*;
    use crate::db::products::{self, tests::cement};
    use crate::db::sales::{CartLine, CheckoutInput, checkout};
    use crate::domain::sale::{Discount, PaymentInput, PaymentMethod};

    fn sell(db: &Db, product_id: i64) {
        checkout(
            db,
            &CheckoutInput {
                discount_below_cost_ok: false,
                lines: vec![CartLine {
                    adjust: Default::default(),
                    level: Default::default(),
                    product_id,
                    qty: 1.0,
                }],
                discount: Discount::default(),
                payment: PaymentInput {
                    method: PaymentMethod::Cash,
                    tendered_cents: 1_000_000,
                    reference: String::new(),
                },
                customer: String::new(),
                with_vat: true,
                invoice: None,
                supervisor: None,
            },
        )
        .unwrap();
    }

    #[test]
    fn every_price_change_is_kept_and_old_sales_keep_their_price() {
        let db = Db::in_memory().unwrap();
        let p = products::save(&db, &cement()).unwrap();
        let first = p.price_cents;
        sell(&db, p.id);
        let mut edit = cement();
        edit.id = Some(p.id);
        edit.price_cents = first + 1_000;
        products::save(&db, &edit).unwrap();
        sell(&db, p.id);
        edit.price_cents = first + 2_500;
        edit.cost_cents += 500;
        products::save(&db, &edit).unwrap();

        let h = history(&db, p.id).unwrap();
        let cash: Vec<(Option<Cents>, Cents)> = h
            .changes
            .iter()
            .filter(|c| c.field == PriceField::Cash)
            .map(|c| (c.old_cents, c.new_cents))
            .collect();
        assert_eq!(
            cash,
            vec![
                (None, first),
                (Some(first), first + 1_000),
                (Some(first + 1_000), first + 2_500)
            ]
        );
        assert_eq!(
            h.changes
                .iter()
                .filter(|c| c.field == PriceField::Cost)
                .count(),
            2
        );
        // Each sale keeps the price it was sold at.
        let sold: Vec<Cents> = h.sold.iter().map(|s| s.price_cents).collect();
        assert_eq!(sold, vec![first, first + 1_000]);
        assert_eq!(h.sold_total, 2);
    }

    #[test]
    fn saving_without_a_price_change_adds_nothing() {
        let db = Db::in_memory().unwrap();
        let p = products::save(&db, &cement()).unwrap();
        let before = history(&db, p.id).unwrap().changes.len();
        let mut edit = cement();
        edit.id = Some(p.id);
        edit.name = "PORTLAND CEMENT 40KG".into();
        products::save(&db, &edit).unwrap();
        assert_eq!(history(&db, p.id).unwrap().changes.len(), before);
        assert!(history(&db, 999).is_err());
    }

    #[test]
    fn look_alike_descriptions_are_found() {
        let db = Db::in_memory().unwrap();
        let p = products::save(&db, &cement()).unwrap();
        let hits = similar(&db, &format!("{}.", p.name.to_lowercase()), None).unwrap();
        assert_eq!(hits.iter().map(|h| h.id).collect::<Vec<_>>(), vec![p.id]);
        assert!(
            similar(&db, &p.name, Some(p.id)).unwrap().is_empty(),
            "not itself when editing"
        );
        assert!(similar(&db, "ab", None).unwrap().is_empty());
    }
}
