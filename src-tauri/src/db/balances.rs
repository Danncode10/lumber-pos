//! Opening balances (the old Utility → Post Customer / Supplier Balance, tables `bcbal` / `bsbal`):
//! one per customer or supplier, what was owed on a date. The AR Ledger starts from it. Posting
//! again replaces it, as in the old program.

use super::{Db, now_ms};
use crate::domain::money::Cents;
use crate::error::{AppError, AppResult};
use rusqlite::{OptionalExtension, params};
use serde::{Deserialize, Serialize};

/// Whose balance: a customer (money owed to the store) or a supplier (money the store owes).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Party {
    Customer,
    Supplier,
}

impl Party {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Customer => "customer",
            Self::Supplier => "supplier",
        }
    }

    fn table(self) -> &'static str {
        match self {
            Self::Customer => "customers",
            Self::Supplier => "suppliers",
        }
    }
}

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

/// Post (or replace) the opening balance of one customer or supplier.
pub fn post(db: &Db, b: &OpeningBalance) -> AppResult<()> {
    if b.amount_cents.abs() > MAX_BALANCE {
        return Err(AppError::invalid("That balance is too big."));
    }
    let conn = db.conn();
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
}
