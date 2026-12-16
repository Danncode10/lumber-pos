//! Utility → Post Beg. Inventory (their `pdinv1`, "Post inventory by location"): the counted Stock on Hand of the
//! items picked, posted at once. Each sets the item's stock to what was counted and is logged in `stock_moves` as a
//! count (like Products → Edit → Stock on Hand), with the Date in the note: their BPROD kept the same per item.

use super::Db;
use super::products::{apply_count, get_with, last_move, sign_moves};
use crate::error::{AppError, AppResult};
use serde::Deserialize;

/// Most items one Post takes.
pub const MAX_ENTRIES: usize = 2_000;

#[derive(Debug, Clone, PartialEq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CountEntry {
    pub product_id: i64,
    /// What was counted.
    pub qty: f64,
}

/// Post: every count in one transaction (all or none). `date_label` is the Date as staff see it (e.g. 12/08/2026).
pub fn post_by(db: &Db, date_label: &str, entries: &[CountEntry], who: &str) -> AppResult<usize> {
    if entries.is_empty() {
        return Err(AppError::invalid(
            "Nothing to post: add an item with its count first.",
        ));
    }
    if entries.len() > MAX_ENTRIES {
        return Err(AppError::invalid(format!(
            "At most {MAX_ENTRIES} items at a time. Post these in parts."
        )));
    }
    let note = format!(
        "Beg. Inventory {}",
        date_label.trim().chars().take(20).collect::<String>()
    );
    let mut conn = db.conn();
    let tx = conn.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
    let since = last_move(&tx)?;
    for e in entries {
        let product = get_with(&tx, e.product_id)?;
        apply_count(&tx, &product, e.qty, &note).map_err(|err| {
            AppError::invalid(format!("{}: {}", product.name, err.user_message()))
        })?;
    }
    sign_moves(&tx, since, who)?;
    tx.commit()?;
    Ok(entries.len())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::products::{self, tests::cement};

    fn post(db: &Db, date_label: &str, entries: &[CountEntry]) -> AppResult<usize> {
        post_by(db, date_label, entries, "ana")
    }

    #[test]
    fn posting_sets_the_counted_stock_and_logs_it() {
        let db = Db::in_memory().unwrap();
        let p = products::save(&db, &cement()).unwrap(); // 50 sacks
        assert_eq!(
            post(
                &db,
                "12/08/2026",
                &[CountEntry {
                    product_id: p.id,
                    qty: 42.0
                }]
            )
            .unwrap(),
            1
        );
        assert_eq!(products::get(&db, p.id).unwrap().stock, 42.0);
        let (delta, reason, note): (f64, String, String) = db
            .conn()
            .query_row(
                "SELECT delta, reason, note FROM stock_moves WHERE product_id = ?1 ORDER BY id DESC LIMIT 1",
                [p.id],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
            )
            .unwrap();
        assert_eq!(
            (delta, reason.as_str(), note.as_str()),
            (-8.0, "count", "Beg. Inventory 12/08/2026")
        );
    }

    #[test]
    fn one_wrong_count_posts_none() {
        let db = Db::in_memory().unwrap();
        let p = products::save(&db, &cement()).unwrap();
        let err = post(
            &db,
            "12/08/2026",
            &[
                CountEntry {
                    product_id: p.id,
                    qty: 10.0,
                },
                CountEntry {
                    product_id: p.id,
                    qty: 2.5,
                }, // sacks are whole
            ],
        )
        .unwrap_err()
        .user_message();
        assert!(err.starts_with("Portland cement 40kg:"), "{err}");
        assert_eq!(
            products::get(&db, p.id).unwrap().stock,
            50.0,
            "nothing posted"
        );
        assert!(post(&db, "x", &[]).is_err());
        assert!(
            post(
                &db,
                "x",
                &[CountEntry {
                    product_id: 999,
                    qty: 1.0
                }]
            )
            .is_err()
        );
    }
}
