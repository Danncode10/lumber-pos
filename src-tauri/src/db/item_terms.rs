//! An item's own terms prices: "12 days · ₱95.00", typed once under Other terms in the Qty box and offered again on
//! the next sale. Terms 30 / 60 Days stay the item's Credit price and Price A.

use super::{Db, now_ms};
use crate::domain::money::{Cents, MAX_CENTS};
use crate::error::{AppError, AppResult};
use rusqlite::params;
use serde::Serialize;

const MAX_DAYS: i64 = 365;

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ItemTerms {
    pub days: i64,
    pub price_cents: Cents,
}

/// Fewest days first.
pub fn list(db: &Db, product_id: i64) -> AppResult<Vec<ItemTerms>> {
    Ok(db
        .conn()
        .prepare("SELECT days, price_cents FROM item_terms WHERE product_id = ?1 ORDER BY days")?
        .query_map([product_id], |r| {
            Ok(ItemTerms {
                days: r.get(0)?,
                price_cents: r.get(1)?,
            })
        })?
        .collect::<rusqlite::Result<_>>()?)
}

/// Save a price for these days (the same days again = the new price). `from`: the days it had before the change.
pub fn save(
    db: &Db,
    product_id: i64,
    from: Option<i64>,
    days: i64,
    cents: Cents,
) -> AppResult<Vec<ItemTerms>> {
    if !(1..=MAX_DAYS).contains(&days) {
        return Err(AppError::invalid(format!("Days to pay: 1 to {MAX_DAYS}.")));
    }
    if !(1..=MAX_CENTS).contains(&cents) {
        return Err(AppError::invalid("Type a price above 0."));
    }
    {
        let mut conn = db.conn();
        let tx = conn.transaction()?;
        super::products::get_with(&tx, product_id)?;
        if let Some(old) = from.filter(|d| *d != days) {
            tx.execute(
                "DELETE FROM item_terms WHERE product_id = ?1 AND days = ?2",
                [product_id, old],
            )?;
        }
        tx.execute(
            "INSERT INTO item_terms (product_id, days, price_cents, updated_at) VALUES (?1, ?2, ?3, ?4)
             ON CONFLICT (product_id, days) DO UPDATE SET price_cents = excluded.price_cents, updated_at = excluded.updated_at",
            params![product_id, days, cents, now_ms()],
        )?;
        tx.commit()?;
    }
    list(db, product_id)
}

pub fn remove(db: &Db, product_id: i64, days: i64) -> AppResult<Vec<ItemTerms>> {
    db.conn().execute(
        "DELETE FROM item_terms WHERE product_id = ?1 AND days = ?2",
        [product_id, days],
    )?;
    list(db, product_id)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::products::{self, tests::cement};

    #[test]
    fn a_terms_price_is_remembered_changed_and_removed() {
        let db = Db::in_memory().unwrap();
        let p = products::save(&db, &cement()).unwrap().id;
        save(&db, p, None, 45, 28_000).unwrap();
        save(&db, p, None, 12, 27_000).unwrap();
        let all = save(&db, p, None, 12, 27_500).unwrap(); // the same days: the new price
        assert_eq!(
            all.iter()
                .map(|t| (t.days, t.price_cents))
                .collect::<Vec<_>>(),
            vec![(12, 27_500), (45, 28_000)]
        );
        // 12 days becomes 15 days.
        assert_eq!(save(&db, p, Some(12), 15, 27_500).unwrap()[0].days, 15);
        assert_eq!(remove(&db, p, 15).unwrap().len(), 1);
    }

    #[test]
    fn wrong_days_prices_and_items_are_refused() {
        let db = Db::in_memory().unwrap();
        let p = products::save(&db, &cement()).unwrap().id;
        for (id, days, cents) in [(p, 0, 100), (p, 366, 100), (p, 12, 0), (999, 12, 100)] {
            assert!(save(&db, id, None, days, cents).is_err());
        }
        assert!(list(&db, p).unwrap().is_empty());
    }
}
