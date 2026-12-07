//! Utility → Update Pricelist (their Setup Price List, `splist4`): new prices for the items picked, posted at once.
//! Each changed price is written to the item and to its Price history (`price_changes`, 1.2) in one transaction, so
//! old sales keep their old prices. Prices are typed VAT-included, like Customer Sales Entry's price list.

use super::{Db, now_ms};
use super::{prices::record, products};
use crate::domain::money::{Cents, MAX_CENTS};
use crate::domain::prices::{Prices, changes};
use crate::error::{AppError, AppResult};
use rusqlite::params;
use serde::Deserialize;

/// Most items one Post takes.
pub const MAX_ENTRIES: usize = 2_000;

/// One item's new prices (their columns: Base Price, Retail Price, 30 Days, 60 Days, W S Price).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PriceEntry {
    pub product_id: i64,
    /// Base Price: what the store pays (Unit Price).
    pub cost_cents: Cents,
    /// Retail Price (Cash Price).
    pub cash_cents: Cents,
    /// 30 Days (Credit).
    pub credit_cents: Cents,
    /// 60 Days (Price A).
    pub price_a_cents: Cents,
    /// W S Price (Whole Sale, Price B).
    pub price_b_cents: Cents,
}

/// POST: every item's new prices in one transaction (all or none). Returns how many items changed.
pub fn post(db: &Db, date_label: &str, entries: &[PriceEntry]) -> AppResult<usize> {
    if entries.is_empty() {
        return Err(AppError::invalid(
            "Nothing to post: add an item with its prices first.",
        ));
    }
    if entries.len() > MAX_ENTRIES {
        return Err(AppError::invalid(format!(
            "At most {MAX_ENTRIES} items at a time. Post these in parts."
        )));
    }
    let note = format!(
        "Update Pricelist {}",
        date_label.trim().chars().take(20).collect::<String>()
    );
    let mut conn = db.conn();
    let tx = conn.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
    let mut changed = 0;
    for e in entries {
        let p = products::get_with(&tx, e.product_id)?;
        let bad = |what: &str| AppError::invalid(format!("{}: {what}", p.name));
        if e.cash_cents <= 0 {
            return Err(bad("type a Retail Price above 0."));
        }
        let all = [
            e.cost_cents,
            e.cash_cents,
            e.credit_cents,
            e.price_a_cents,
            e.price_b_cents,
        ];
        if all.iter().any(|c| !(0..=MAX_CENTS).contains(c)) {
            return Err(bad("a price is below 0 or too big."));
        }
        let new = Prices {
            cash: e.cash_cents,
            cost: e.cost_cents,
            credit: e.credit_cents,
            price_a: e.price_a_cents,
            price_b: e.price_b_cents,
        };
        let diff = changes(&products::prices_of(&p), &new);
        if diff.is_empty() {
            continue;
        }
        tx.execute(
            "UPDATE products SET price_cents = ?1, cost_cents = ?2, credit_cents = ?3, price_a_cents = ?4,
                    price_b_cents = ?5, price_has_vat = 1, updated_at = ?6 WHERE id = ?7",
            params![
                new.cash,
                new.cost,
                new.credit,
                new.price_a,
                new.price_b,
                now_ms(),
                p.id
            ],
        )?;
        record(&tx, p.id, &diff, &note)?;
        changed += 1;
    }
    tx.commit()?;
    Ok(changed)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::products::tests::cement;

    fn entry(id: i64) -> PriceEntry {
        PriceEntry {
            product_id: id,
            cost_cents: 24_000,
            cash_cents: 28_000,
            credit_cents: 29_000,
            price_a_cents: 30_000,
            price_b_cents: 27_000,
        }
    }

    #[test]
    fn posting_changes_the_prices_and_their_history() {
        let db = Db::in_memory().unwrap();
        let p = products::save(&db, &cement()).unwrap(); // cash 265, cost 240
        assert_eq!(post(&db, "12/08/2026", &[entry(p.id)]).unwrap(), 1);
        let now = products::get(&db, p.id).unwrap();
        assert_eq!(
            (
                now.price_cents,
                now.levels.credit_cents,
                now.levels.price_a_cents,
                now.levels.price_b_cents
            ),
            (28_000, 29_000, 30_000, 27_000)
        );
        let rows: Vec<(String, Option<i64>, i64, String)> = db
            .conn()
            .prepare(
                "SELECT field, old_cents, new_cents, note FROM price_changes
                  WHERE product_id = ?1 AND note LIKE 'Update Pricelist%' ORDER BY field",
            )
            .unwrap()
            .query_map([p.id], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)))
            .unwrap()
            .collect::<Result<_, _>>()
            .unwrap();
        assert_eq!(rows.len(), 4, "cost stayed 240.00, the other four changed");
        assert!(rows.iter().any(|r| r.1 == Some(26_500) && r.2 == 28_000));
        assert_eq!(rows[0].3, "Update Pricelist 12/08/2026");
        assert_eq!(
            post(&db, "12/08/2026", &[entry(p.id)]).unwrap(),
            0,
            "same prices: nothing changes"
        );
    }

    #[test]
    fn one_wrong_price_posts_none() {
        let db = Db::in_memory().unwrap();
        let p = products::save(&db, &cement()).unwrap();
        let mut bad = entry(p.id);
        bad.cash_cents = 0;
        let err = post(&db, "x", &[entry(p.id), bad])
            .unwrap_err()
            .user_message();
        assert!(err.contains("Retail Price above 0"), "{err}");
        assert_eq!(
            products::get(&db, p.id).unwrap().price_cents,
            26_500,
            "nothing posted"
        );
        let mut minus = entry(p.id);
        minus.price_b_cents = -1;
        assert!(post(&db, "x", &[minus]).is_err());
        assert!(post(&db, "x", &[]).is_err());
    }
}
