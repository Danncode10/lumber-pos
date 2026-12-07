//! Opening balances (the old Utility → Post Customer / Supplier Balance, tables `bcbal` / `bsbal`):
//! one per customer or supplier, what was owed on a date. The AR Ledger starts from it. Posting
//! again replaces it, as in the old program.

use super::{Db, now_ms};
use crate::domain::money::Cents;
pub use crate::domain::parties::Party;
use crate::error::{AppError, AppResult};
use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OpeningBalance {
    pub party: Party,
    pub party_id: i64,
    /// The Date on the old screen (start of the ledger), ms.
    pub as_of_ms: i64,
    /// Owed on that date; below zero = paid ahead.
    pub amount_cents: Cents,
}

/// Biggest balance accepted (₱10 billion), so sums never overflow.
const MAX_BALANCE: Cents = 1_000_000_000_000;

/// Most lines one Post Beg. Balance takes.
pub const MAX_ENTRIES: usize = 2_000;
const MAX_PAGE: i64 = 200;

/// Post (or replace) the opening balance of one customer or supplier.
pub fn post(db: &Db, b: &OpeningBalance) -> AppResult<()> {
    post_with(&db.conn(), b)
}

fn post_with(conn: &Connection, b: &OpeningBalance) -> AppResult<()> {
    if b.amount_cents.abs() > MAX_BALANCE {
        return Err(AppError::invalid("That balance is too big."));
    }
    let known: Option<i64> = conn
        .query_row(
            &format!("SELECT id FROM {} WHERE id = ?1", b.party.table()),
            [b.party_id],
            |r| r.get(0),
        )
        .optional()?;
    if known.is_none() {
        return Err(AppError::not_found(format!(
            "That {} is not in the list.",
            b.party.as_str()
        )));
    }
    conn.execute(
        "INSERT INTO opening_balances (party, party_id, as_of, amount_cents, posted_at)
         VALUES (?1, ?2, ?3, ?4, ?5)
         ON CONFLICT (party, party_id) DO UPDATE
           SET as_of = excluded.as_of, amount_cents = excluded.amount_cents, posted_at = excluded.posted_at",
        params![b.party.as_str(), b.party_id, b.as_of_ms, b.amount_cents, now_ms()],
    )?;
    Ok(())
}

/// One line of the Post Customer / Supplier Beginning Balance grid: Customer | Code | Cust. Balance.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BalanceRow {
    pub id: i64,
    pub code: String,
    pub name: String,
    /// The beginning balance posted (0 when none).
    pub opening_cents: Cents,
    /// Its Date; `None` = never posted.
    pub as_of_ms: Option<i64>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BalancePage {
    pub items: Vec<BalanceRow>,
    pub total: i64,
}

/// The customers (or suppliers) with their beginning balance, by name, a page at a time; `query` finds by name or code.
pub fn page(db: &Db, party: Party, query: &str, offset: i64, limit: i64) -> AppResult<BalancePage> {
    let conn = db.conn();
    let q = query.split_whitespace().collect::<Vec<_>>().join(" ");
    let pattern = format!(
        "%{}%",
        q.replace('\\', "\\\\")
            .replace('%', "\\%")
            .replace('_', "\\_")
    );
    let table = party.table();
    let filter = "p.active = 1 AND (p.name LIKE ?1 ESCAPE '\\' OR p.code LIKE ?1 ESCAPE '\\')";
    let total: i64 = conn.query_row(
        &format!("SELECT COUNT(*) FROM {table} p WHERE {filter}"),
        [&pattern],
        |r| r.get(0),
    )?;
    let items = conn
        .prepare(&format!(
            "SELECT p.id, p.code, p.name, COALESCE(o.amount_cents, 0), o.as_of
               FROM {table} p LEFT JOIN opening_balances o ON o.party = ?2 AND o.party_id = p.id
              WHERE {filter}
              ORDER BY p.name COLLATE NOCASE, p.id LIMIT ?3 OFFSET ?4"
        ))?
        .query_map(
            params![
                pattern,
                party.as_str(),
                limit.clamp(1, MAX_PAGE),
                offset.max(0)
            ],
            |r| {
                Ok(BalanceRow {
                    id: r.get(0)?,
                    code: r.get(1)?,
                    name: r.get(2)?,
                    opening_cents: r.get(3)?,
                    as_of_ms: r.get(4)?,
                })
            },
        )?
        .collect::<Result<_, _>>()?;
    Ok(BalancePage { items, total })
}

/// One line to post: whose, and their balance on the Date.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BalanceEntry {
    pub party_id: i64,
    pub amount_cents: Cents,
}

/// Post Beg. Balance: every line in one go (all or nothing), each dated `as_of_ms`. Returns how many were posted.
pub fn post_many(
    db: &Db,
    party: Party,
    as_of_ms: i64,
    entries: &[BalanceEntry],
) -> AppResult<usize> {
    if entries.is_empty() {
        return Err(AppError::invalid("Nothing to post: add a balance first."));
    }
    if entries.len() > MAX_ENTRIES {
        return Err(AppError::invalid(format!(
            "At most {MAX_ENTRIES} balances at a time. Post these in parts."
        )));
    }
    let mut conn = db.conn();
    let tx = conn.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
    for e in entries {
        post_with(
            &tx,
            &OpeningBalance {
                party,
                party_id: e.party_id,
                as_of_ms,
                amount_cents: e.amount_cents,
            },
        )?;
    }
    tx.commit()?;
    Ok(entries.len())
}

/// The opening balance of one customer or supplier, if one was posted.
pub fn get(db: &Db, party: Party, party_id: i64) -> AppResult<Option<OpeningBalance>> {
    Ok(db
        .conn()
        .query_row(
            "SELECT as_of, amount_cents FROM opening_balances WHERE party = ?1 AND party_id = ?2",
            params![party.as_str(), party_id],
            |r| {
                Ok(OpeningBalance {
                    party,
                    party_id,
                    as_of_ms: r.get(0)?,
                    amount_cents: r.get(1)?,
                })
            },
        )
        .optional()?)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn customer(db: &Db) -> i64 {
        let conn = db.conn();
        conn.execute(
            "INSERT INTO customers (name, address, created_at) VALUES ('Sample Builders', '', 0)",
            [],
        )
        .unwrap();
        conn.last_insert_rowid()
    }

    #[test]
    fn posting_again_replaces_the_balance_like_the_old_program() {
        let db = Db::in_memory().unwrap();
        let id = customer(&db);
        let first = OpeningBalance {
            party: Party::Customer,
            party_id: id,
            as_of_ms: 1_000,
            amount_cents: 150_000,
        };
        post(&db, &first).unwrap();
        assert_eq!(get(&db, Party::Customer, id).unwrap(), Some(first.clone()));
        let again = OpeningBalance {
            as_of_ms: 2_000,
            amount_cents: -5_000,
            ..first
        };
        post(&db, &again).unwrap();
        assert_eq!(get(&db, Party::Customer, id).unwrap(), Some(again));
        // A supplier with the same id is someone else.
        assert_eq!(get(&db, Party::Supplier, id).unwrap(), None);
    }

    #[test]
    fn refused_for_someone_not_in_the_list_or_a_huge_amount() {
        let db = Db::in_memory().unwrap();
        let b = OpeningBalance {
            party: Party::Supplier,
            party_id: 99,
            as_of_ms: 0,
            amount_cents: 0,
        };
        let err = post(&db, &b).unwrap_err().user_message();
        assert!(err.contains("supplier is not in the list"), "{err}");
        let id = customer(&db);
        let huge = OpeningBalance {
            party: Party::Customer,
            party_id: id,
            amount_cents: MAX_BALANCE + 1,
            ..b
        };
        assert!(post(&db, &huge).is_err());
    }

    #[test]
    fn post_beg_balance_posts_every_line_or_none() {
        let db = Db::in_memory().unwrap();
        let id = customer(&db);
        let p = page(&db, Party::Customer, "sample", 0, 50).unwrap();
        assert_eq!(
            (p.total, p.items[0].opening_cents, p.items[0].as_of_ms),
            (1, 0, None)
        );
        let good = BalanceEntry {
            party_id: id,
            amount_cents: 125_000,
        };
        assert_eq!(
            post_many(&db, Party::Customer, 5_000, std::slice::from_ref(&good)).unwrap(),
            1
        );
        let p = page(&db, Party::Customer, "", 0, 50).unwrap();
        assert_eq!(
            (p.items[0].opening_cents, p.items[0].as_of_ms),
            (125_000, Some(5_000))
        );
        let bad = BalanceEntry {
            party_id: 999,
            amount_cents: 1,
        };
        let again = BalanceEntry {
            party_id: id,
            amount_cents: 1,
        };
        assert!(post_many(&db, Party::Customer, 6_000, &[again, bad]).is_err());
        assert_eq!(
            get(&db, Party::Customer, id).unwrap().unwrap().amount_cents,
            125_000,
            "nothing posted when one line is wrong"
        );
        assert!(post_many(&db, Party::Customer, 0, &[]).is_err());
        assert!(
            page(&db, Party::Supplier, "", 0, 50)
                .unwrap()
                .items
                .is_empty()
        );
    }
}
