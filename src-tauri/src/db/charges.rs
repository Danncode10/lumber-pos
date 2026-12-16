//! Utang (Charge): every CHARGE invoice of every customer in one list, who still owes and what is late, so a payment
//! can be marked on the invoice itself. Home shows the ones to collect now.

use super::Db;
use crate::domain::money::Cents;
use crate::error::AppResult;
use rusqlite::params;
use serde::{Deserialize, Serialize};

const DAY_MS: i64 = 86_400_000;
/// To collect now: due within a week, or late by a year at most (older ones stay in the list, under Late).
const SOON_DAYS: i64 = 7;
const RECENT_DAYS: i64 = 365;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ChargeFilter {
    Unpaid,
    /// Unpaid, and its due date is before today.
    Late,
    Paid,
    /// Home: unpaid, due in the next 7 days or late by at most a year, the longest due first.
    Collect,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Charge {
    pub id: i64,
    pub inv_ref: String,
    /// None: an old invoice whose customer isn't in the list.
    pub customer_id: Option<i64>,
    pub customer: String,
    pub at: i64,
    pub due_at: i64,
    pub total_cents: Cents,
    /// Payments and returns.
    pub paid_cents: Cents,
    pub balance_cents: Cents,
    /// The last payment's date.
    pub paid_at: Option<i64>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ChargePage {
    pub items: Vec<Charge>,
    pub total: i64,
    /// What is still owed on all of them, not only this page.
    pub balance_cents: Cents,
}

/// One page, newest first. `today_ms` is the start of today on the store's clock. The terms' days are the number they
/// start with ("30_DAYS" → 30, DATED_CHK → 0), as in `payments::terms_days`.
pub fn page(
    db: &Db,
    filter: ChargeFilter,
    query: &str,
    today_ms: i64,
    offset: i64,
    limit: i64,
) -> AppResult<ChargePage> {
    let typed = query.split_whitespace().collect::<Vec<_>>().join(" ");
    let like = format!(
        "%{}%",
        typed
            .replace('\\', "\\\\")
            .replace('%', "\\%")
            .replace('_', "\\_")
    );
    let (which, order) = match filter {
        ChargeFilter::Unpaid => ("paid < total_cents", "at DESC, id DESC"),
        ChargeFilter::Late => ("paid < total_cents AND due_at < ?2", "at DESC, id DESC"),
        ChargeFilter::Paid => ("paid >= total_cents", "at DESC, id DESC"),
        ChargeFilter::Collect => (
            "paid < total_cents AND due_at >= ?3 AND due_at < ?4",
            "due_at, id",
        ),
    };
    let from = format!(
        "FROM (SELECT s.id, s.inv_ref, s.customer_id, s.customer, s.created_at AS at,
                      s.created_at + CAST(s.terms AS INTEGER) * {DAY_MS} AS due_at, s.total_cents,
                      COALESCE((SELECT SUM(amount_cents) FROM payment_lines WHERE sale_id = s.id), 0)
                        + COALESCE((SELECT SUM(total_cents) FROM sales_returns WHERE sale_id = s.id), 0) AS paid
                 FROM sales s
                WHERE s.inv_type = 'CHARGE'
                  AND (s.inv_ref LIKE ?1 ESCAPE '\\' OR s.customer LIKE ?1 ESCAPE '\\'))
         WHERE {which} AND ?2 + ?3 + ?4 IS NOT NULL"
    );
    let since = today_ms - RECENT_DAYS * DAY_MS;
    let until = today_ms + (SOON_DAYS + 1) * DAY_MS;
    let conn = db.conn();
    let (total, balance_cents) = conn.query_row(
        &format!("SELECT COUNT(*), COALESCE(SUM(MAX(total_cents - paid, 0)), 0) {from}"),
        params![like, today_ms, since, until],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )?;
    let items = conn
        .prepare(&format!(
            "SELECT id, inv_ref, customer_id, customer, at, due_at, total_cents, paid,
                    (SELECT MAX(p.paid_at) FROM payment_lines l JOIN payments p ON p.id = l.payment_id
                      WHERE l.sale_id = x.id)
               FROM (SELECT * {from} ORDER BY {order} LIMIT ?5 OFFSET ?6) x ORDER BY {order}"
        ))?
        .query_map(
            params![
                like,
                today_ms,
                since,
                until,
                limit.clamp(1, 200),
                offset.max(0)
            ],
            |r| {
                let total: Cents = r.get(6)?;
                let paid: Cents = r.get(7)?;
                Ok(Charge {
                    id: r.get(0)?,
                    inv_ref: r.get(1)?,
                    customer_id: r.get(2)?,
                    customer: r.get(3)?,
                    at: r.get(4)?,
                    due_at: r.get(5)?,
                    total_cents: total,
                    paid_cents: paid,
                    balance_cents: (total - paid).max(0),
                    paid_at: r.get(8)?,
                })
            },
        )?
        .collect::<rusqlite::Result<_>>()?;
    Ok(ChargePage {
        items,
        total,
        balance_cents,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::now_ms;
    use crate::db::payments::{
        save,
        tests::{charge, pay, store},
    };
    use crate::domain::parties::Party;

    fn refs(db: &Db, filter: ChargeFilter, query: &str, today: i64) -> Vec<String> {
        page(db, filter, query, today, 0, 50)
            .unwrap()
            .items
            .into_iter()
            .map(|c| c.inv_ref)
            .collect()
    }

    #[test]
    fn a_charge_moves_from_not_paid_to_late_to_paid() {
        let db = store();
        let (a, cid) = charge(&db, "T0001", 2.0); // 530, due in 30 days
        charge(&db, "T0002", 4.0); // 1,060
        let now = now_ms();
        let open = page(&db, ChargeFilter::Unpaid, "", now, 0, 50).unwrap();
        assert_eq!((open.total, open.balance_cents), (2, 159_000));
        assert_eq!(open.items[0].due_at - open.items[0].at, 30 * DAY_MS);
        assert!(refs(&db, ChargeFilter::Late, "", now).is_empty());
        assert!(refs(&db, ChargeFilter::Collect, "", now).is_empty());
        // In 25 days it is due within the week; in 40 days it is late; in two years only Late still lists it.
        let later = now + 25 * DAY_MS;
        assert_eq!(
            refs(&db, ChargeFilter::Collect, "", later),
            ["T0001", "T0002"]
        );
        assert!(refs(&db, ChargeFilter::Late, "", later).is_empty());
        let late = now + 40 * DAY_MS;
        assert_eq!(refs(&db, ChargeFilter::Late, "", late), ["T0002", "T0001"]);
        assert_eq!(refs(&db, ChargeFilter::Collect, "", late).len(), 2);
        assert!(refs(&db, ChargeFilter::Collect, "", now + 800 * DAY_MS).is_empty());

        // Part paid: still listed with what is left. Then all of it, without an OR Number.
        save(&db, &pay(Party::Customer, cid, 20_000, vec![a], "")).unwrap();
        let open = page(&db, ChargeFilter::Unpaid, "t0001", now, 0, 50).unwrap();
        assert_eq!(open.items[0].balance_cents, 33_000);
        save(&db, &pay(Party::Customer, cid, 33_000, vec![a], "")).unwrap();
        assert_eq!(refs(&db, ChargeFilter::Unpaid, "", now), ["T0002"]);
        assert_eq!(refs(&db, ChargeFilter::Paid, "sample", now), ["T0001"]);
        assert!(refs(&db, ChargeFilter::Unpaid, "nobody", now).is_empty());
    }
}
