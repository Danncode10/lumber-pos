//! Setup → Customer / Supplier (the old Customer's Entry and Supplier's Entry): the list, Add New,
//! Update and Delete. Delete hides (old sales and purchases still point at them), and adding a hidden
//! name again brings it back.

use super::{Db, now_ms};
use crate::domain::money::Cents;
use crate::domain::parties::{Party, PartyInput, clean};
use crate::error::{AppError, AppResult};
use rusqlite::{Connection, OptionalExtension, params};
use serde::Serialize;

/// One row of the grid (Customer / Supplier, Code, Address, Contact no, Credit Limit).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PartyRow {
    pub id: i64,
    /// Code (theirs: Cust. no; a new one gets the next number when none is typed).
    pub code: String,
    pub name: String,
    pub address: String,
    pub contact: String,
    pub credit_limit_cents: Cents,
    /// What they owe (customers) or are owed (suppliers) now: Customer's Entry's Avail. Balance.
    pub balance_cents: Cents,
    /// Post-dated checks not yet due (PDC).
    pub pdc_cents: Cents,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PartyPage {
    pub items: Vec<PartyRow>,
    pub total: i64,
}

const MAX_PAGE: i64 = 200;

fn credit_col(party: Party) -> &'static str {
    match party {
        Party::Customer => "credit_limit_cents",
        Party::Supplier => "0",
    }
}

fn row_of(r: &rusqlite::Row<'_>) -> rusqlite::Result<PartyRow> {
    Ok(PartyRow {
        id: r.get(0)?,
        code: r.get(1)?,
        name: r.get(2)?,
        address: r.get(3)?,
        contact: r.get(4)?,
        credit_limit_cents: r.get(5)?,
        balance_cents: 0,
        pdc_cents: 0,
    })
}

/// The next Code: one more than the biggest numeric one (their codes are numbers). Very long ones don't count.
pub(crate) fn next_code(conn: &Connection, party: Party) -> AppResult<String> {
    let max: i64 = conn.query_row(
        &format!(
            "SELECT COALESCE(MAX(CAST(code AS INTEGER)), 0) FROM {} WHERE code <> '' AND code NOT GLOB '*[^0-9]*' AND LENGTH(code) <= 12",
            party.table()
        ),
        [],
        |r| r.get(0),
    )?;
    Ok((max + 1).to_string())
}

/// The next Code, for the Code box (nothing is saved or kept aside).
pub fn free_code(db: &Db, party: Party) -> AppResult<String> {
    next_code(&db.conn(), party)
}

/// Active customers or suppliers A–Z, whose Company or Cust. no contains `query`, one page at a time.
pub fn list(db: &Db, party: Party, query: &str, offset: i64, limit: i64) -> AppResult<PartyPage> {
    let conn = db.conn();
    let q = query.split_whitespace().collect::<Vec<_>>().join(" ");
    let pattern = format!(
        "%{}%",
        q.replace('\\', "\\\\")
            .replace('%', "\\%")
            .replace('_', "\\_")
    );
    let table = party.table();
    let filter = "active = 1 AND (name LIKE ?1 ESCAPE '\\' OR code LIKE ?1 ESCAPE '\\')";
    let total: i64 = conn.query_row(
        &format!("SELECT COUNT(*) FROM {table} WHERE {filter}"),
        [&pattern],
        |r| r.get(0),
    )?;
    let mut stmt = conn.prepare(&format!(
        "SELECT id, code, name, address, contact, {} FROM {table} WHERE {filter}
          ORDER BY name COLLATE NOCASE, id LIMIT ?2 OFFSET ?3",
        credit_col(party)
    ))?;
    let mut items: Vec<PartyRow> = stmt
        .query_map(
            params![pattern, limit.clamp(1, MAX_PAGE), offset.max(0)],
            row_of,
        )?
        .collect::<Result<_, _>>()?;
    let now = super::now_ms();
    for row in &mut items {
        let o = super::payments::owed_with(&conn, party, row.id, now)?;
        row.balance_cents = o.balance_cents;
        row.pdc_cents = o.pdc_cents;
    }
    Ok(PartyPage { items, total })
}

fn get(conn: &Connection, party: Party, id: i64) -> AppResult<PartyRow> {
    conn.query_row(
        &format!(
            "SELECT id, code, name, address, contact, {} FROM {} WHERE id = ?1",
            credit_col(party),
            party.table()
        ),
        [id],
        row_of,
    )
    .optional()?
    .ok_or_else(|| {
        AppError::not_found(format!("That {} is no longer in the list.", party.as_str()))
    })
}

/// Refuses a Code another one has, hidden ones too (old slips and lists may still show it).
fn check_code_free(conn: &Connection, party: Party, code: &str, id: i64) -> AppResult<()> {
    let taken: Option<(String, bool)> = conn
        .query_row(
            &format!(
                "SELECT name, active FROM {} WHERE code = ?1 COLLATE NOCASE AND id <> ?2 ORDER BY active DESC LIMIT 1",
                party.table()
            ),
            params![code, id],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()?;
    match taken {
        None => Ok(()),
        Some((name, active)) => Err(AppError::invalid(format!(
            "Code {code} is already used by {}{}. Type another one.",
            name.trim_end_matches('.'),
            if active { "" } else { " (deleted)" }
        ))),
    }
}

/// Save (Add New) a new one, or Update one; returns the saved row.
pub fn save(db: &Db, party: Party, raw: &PartyInput) -> AppResult<PartyRow> {
    let input = clean(party, raw)?;
    let table = party.table();
    let mut conn = db.conn();
    let tx = conn.transaction()?;
    let same_name: Option<(i64, bool)> = tx
        .query_row(
            &format!("SELECT id, active FROM {table} WHERE name = ?1 COLLATE NOCASE"),
            [&input.name],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()?;
    let (id, created) = match (input.id, same_name) {
        // Another one already has this name.
        (Some(id), Some((other, _))) if other != id => {
            return Err(AppError::invalid(format!(
                "There is already a {} named {}.",
                party.as_str(),
                input.name
            )));
        }
        (None, Some((_, true))) => {
            return Err(AppError::invalid(format!(
                "There is already a {} named {}.",
                party.as_str(),
                input.name
            )));
        }
        // Adding a deleted (hidden) name again brings it back with the new details.
        (None, Some((hidden, false))) => (hidden, false),
        (Some(id), _) => (id, false),
        (None, None) => {
            let code = if input.code.is_empty() {
                next_code(&tx, party)?
            } else {
                check_code_free(&tx, party, &input.code, 0)?;
                input.code.clone()
            };
            tx.execute(
                &format!("INSERT INTO {table} (code, name, address, contact, created_at) VALUES (?1, ?2, ?3, ?4, ?5)"),
                params![code, input.name, input.address, input.contact, now_ms()],
            )?;
            (tx.last_insert_rowid(), true)
        }
    };
    // A typed Code replaces the one it has. Unchanged ones aren't checked: the old data may hold doubles.
    if !created && !input.code.is_empty() && get(&tx, party, id)?.code != input.code {
        check_code_free(&tx, party, &input.code, id)?;
        tx.execute(
            &format!("UPDATE {table} SET code = ?2 WHERE id = ?1"),
            params![id, input.code],
        )?;
    }
    let changed = tx.execute(
        &format!(
            "UPDATE {table} SET name = ?2, address = ?3, contact = ?4, active = 1 WHERE id = ?1"
        ),
        params![id, input.name, input.address, input.contact],
    )?;
    if changed == 0 {
        return Err(AppError::not_found(format!(
            "That {} is no longer in the list.",
            party.as_str()
        )));
    }
    if party == Party::Customer {
        tx.execute(
            "UPDATE customers SET credit_limit_cents = ?2 WHERE id = ?1",
            params![id, input.credit_limit_cents],
        )?;
    }
    // Like the old Save: a new one starts its ledger today with a balance of 0 (same transaction).
    if created {
        tx.execute(
            "INSERT INTO opening_balances (party, party_id, as_of, amount_cents, posted_at)
             VALUES (?1, ?2, ?3, 0, ?3)",
            params![party.as_str(), id, now_ms()],
        )?;
    }
    let row = get(&tx, party, id)?;
    tx.commit()?;
    Ok(row)
}

/// Delete: hidden from the lists, kept for the sales and purchases that name them.
pub fn hide(db: &Db, party: Party, id: i64) -> AppResult<()> {
    let changed = db.conn().execute(
        &format!(
            "UPDATE {} SET active = 0 WHERE id = ?1 AND active = 1",
            party.table()
        ),
        [id],
    )?;
    if changed == 0 {
        return Err(AppError::not_found(format!(
            "That {} is no longer in the list.",
            party.as_str()
        )));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::balances;

    fn input(name: &str) -> PartyInput {
        PartyInput {
            id: None,
            code: String::new(),
            name: name.into(),
            address: "Test St.".into(),
            contact: "0917".into(),
            credit_limit_cents: 300_000,
        }
    }

    #[test]
    fn add_new_gets_the_next_code_and_starts_its_ledger_today() {
        let db = Db::in_memory().unwrap();
        db.conn()
            .execute(
                "INSERT INTO suppliers (code, name, created_at) VALUES ('359', 'OLD SUPPLY', 0), ('S-X', 'ODD CODE', 0)",
                [],
            )
            .unwrap();
        let s = save(&db, Party::Supplier, &input("Test Steel")).unwrap();
        assert_eq!((s.code.as_str(), s.credit_limit_cents), ("360", 0));
        let ob = balances::get(&db, Party::Supplier, s.id).unwrap().unwrap();
        assert_eq!(ob.amount_cents, 0);
        let c = save(&db, Party::Customer, &input("Sample Builders")).unwrap();
        assert_eq!((c.code.as_str(), c.credit_limit_cents), ("1", 300_000));
    }

    #[test]
    fn a_typed_code_is_kept_changed_and_never_used_twice() {
        let db = Db::in_memory().unwrap();
        let with = |name: &str, code: &str, id: Option<i64>| PartyInput {
            id,
            code: code.into(),
            ..input(name)
        };
        let save = |i: &PartyInput| super::save(&db, Party::Supplier, i);
        let a = save(&with("Test Steel", " 700 ", None)).unwrap();
        assert_eq!(a.code, "700");
        assert_eq!(free_code(&db, Party::Supplier).unwrap(), "701");
        assert_eq!(save(&with("Next Supply", "", None)).unwrap().code, "701");
        let msg = |e: AppError| e.user_message();
        assert_eq!(
            msg(save(&with("Other", "700", None)).unwrap_err()),
            "Code 700 is already used by Test Steel. Type another one."
        );
        // A name that ends with a period doesn't show two.
        save(&with("Sample Con.", "50", None)).unwrap();
        assert_eq!(
            msg(save(&with("Other", "50", None)).unwrap_err()),
            "Code 50 is already used by Sample Con. Type another one."
        );
        // Update: a new Code, the same one, or empty (keeps it).
        let changed = save(&with("Test Steel", "A-5", Some(a.id))).unwrap();
        assert_eq!((changed.id, changed.code.as_str()), (a.id, "A-5"));
        assert_eq!(
            save(&with("Test Steel", "A-5", Some(a.id))).unwrap().code,
            "A-5"
        );
        assert_eq!(
            save(&with("Test Steel", "", Some(a.id))).unwrap().code,
            "A-5"
        );
        assert!(save(&with("Test Steel", "701", Some(a.id))).is_err());
        // A deleted one keeps its Code.
        hide(&db, Party::Supplier, a.id).unwrap();
        assert_eq!(
            msg(save(&with("Other", "a-5", None)).unwrap_err()),
            "Code a-5 is already used by Test Steel (deleted). Type another one."
        );
        // A very long number doesn't break the next one.
        save(&with("Long", "99999999999999999999", None)).unwrap();
        assert_eq!(save(&with("After", "", None)).unwrap().code, "702");
    }

    #[test]
    fn doubles_from_the_old_data_can_still_be_updated() {
        let db = Db::in_memory().unwrap();
        db.conn()
            .execute(
                "INSERT INTO suppliers (id, code, name, created_at) VALUES (1, '5', 'ONE', 0), (2, '5', 'TWO', 0)",
                [],
            )
            .unwrap();
        let mut i = input("TWO");
        i.id = Some(2);
        i.code = "5".into();
        assert_eq!(save(&db, Party::Supplier, &i).unwrap().address, "Test St.");
    }

    #[test]
    fn names_are_unique_and_update_changes_the_boxes() {
        let db = Db::in_memory().unwrap();
        let a = save(&db, Party::Customer, &input("Sample Builders")).unwrap();
        let err = save(&db, Party::Customer, &input("SAMPLE  builders"))
            .unwrap_err()
            .user_message();
        assert_eq!(err, "There is already a customer named SAMPLE builders.");
        let b = save(&db, Party::Customer, &input("Other Shop")).unwrap();
        let mut rename = input("Sample Builders");
        rename.id = Some(b.id);
        assert!(save(&db, Party::Customer, &rename).is_err());
        let mut upd = input("Sample Builders Inc.");
        upd.id = Some(a.id);
        upd.credit_limit_cents = 0;
        let a2 = save(&db, Party::Customer, &upd).unwrap();
        assert_eq!(
            (a2.code, a2.name.as_str(), a2.credit_limit_cents),
            (a.code, "Sample Builders Inc.", 0)
        );
    }

    #[test]
    fn delete_hides_and_adding_the_name_again_brings_it_back() {
        let db = Db::in_memory().unwrap();
        let a = save(&db, Party::Supplier, &input("Test Steel")).unwrap();
        save(&db, Party::Supplier, &input("Another Supply")).unwrap();
        hide(&db, Party::Supplier, a.id).unwrap();
        let page = list(&db, Party::Supplier, "", 0, 50).unwrap();
        assert_eq!(page.total, 1);
        assert!(hide(&db, Party::Supplier, a.id).is_err());
        let back = save(&db, Party::Supplier, &input("test steel")).unwrap();
        assert_eq!((back.id, back.code), (a.id, a.code));
        assert_eq!(list(&db, Party::Supplier, "", 0, 50).unwrap().total, 2);
    }

    #[test]
    fn list_searches_company_and_code_a_to_z_one_page_at_a_time() {
        let db = Db::in_memory().unwrap();
        for n in ["Zeta Hardware", "alpha builders", "Beta Supply"] {
            save(&db, Party::Customer, &input(n)).unwrap();
        }
        let all = list(&db, Party::Customer, "", 0, 2).unwrap();
        assert_eq!(all.total, 3);
        let names: Vec<&str> = all.items.iter().map(|r| r.name.as_str()).collect();
        assert_eq!(names, vec!["alpha builders", "Beta Supply"]);
        assert_eq!(list(&db, Party::Customer, "beta", 0, 50).unwrap().total, 1);
        assert_eq!(
            list(&db, Party::Customer, "3", 0, 50).unwrap().items[0].name,
            "Beta Supply"
        );
        assert_eq!(list(&db, Party::Customer, "50%", 0, 50).unwrap().total, 0);
    }
}
