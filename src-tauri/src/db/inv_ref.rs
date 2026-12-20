//! INV REF NO help for Customer Sales Entry: the next number to type, and free marked numbers when one is taken.

use super::Db;
use crate::domain::inv_ref::{base, following, variants};
use crate::error::AppResult;
use rusqlite::{Connection, params};
use serde::Serialize;

/// Is this INV REF NO already on an invoice? (Same test as the unique index: letters in any case.)
fn taken(conn: &Connection, inv_ref: &str) -> AppResult<bool> {
    Ok(conn.query_row(
        "SELECT EXISTS(SELECT 1 FROM sales WHERE inv_ref = ?1 COLLATE NOCASE)",
        params![inv_ref],
        |r| r.get(0),
    )?)
}

/// The next INV REF NO after the one saved last on this screen (`last`): the next number with the same mark, grown
/// when that one is used (`1234567dr//` → `1234568dr//`, or `1234568dr///` if taken). Empty when nothing was saved yet
/// since the screen opened, or no free one is found.
pub fn next(db: &Db, last: &str) -> AppResult<String> {
    let conn = db.conn();
    for candidate in following(last) {
        if !taken(&conn, &candidate)? {
            return Ok(candidate);
        }
    }
    Ok(String::new())
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RefHelp {
    /// The number typed is already on an invoice.
    pub taken: bool,
    /// Same number with a mark after it, not used yet (`19103/`, `19103//`, `19103dr//` ...). The first one is what
    /// Save uses when staff keep the used number.
    pub free: Vec<String>,
}

/// Is the typed INV REF NO used, and which marked versions of it are still free?
pub fn help(db: &Db, typed: &str) -> AppResult<RefHelp> {
    let conn = db.conn();
    let typed = typed.trim();
    if typed.is_empty() || !taken(&conn, typed)? {
        return Ok(RefHelp {
            taken: false,
            free: vec![],
        });
    }
    let mut free = Vec::new();
    for v in variants(base(typed)) {
        if !taken(&conn, &v)? {
            free.push(v);
            if free.len() == 6 {
                break;
            }
        }
    }
    Ok(RefHelp { taken: true, free })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::payments::tests::charge;
    use crate::db::products::{self, tests::cement};

    fn store() -> Db {
        let db = Db::in_memory().unwrap();
        products::save(&db, &cement()).unwrap();
        db
    }

    #[test]
    fn next_follows_the_last_saved_and_its_mark() {
        let db = store();
        assert_eq!(next(&db, "").unwrap(), "");
        assert_eq!(next(&db, "1234567dr//").unwrap(), "1234568dr//");
        charge(&db, "1234568dr//", 1.0);
        assert_eq!(next(&db, "1234567dr//").unwrap(), "1234568dr///");
        charge(&db, "19104", 1.0);
        assert_eq!(next(&db, "19103").unwrap(), "19104/");
        assert_eq!(next(&db, "ALEX 01").unwrap(), "");
    }

    #[test]
    fn a_taken_number_offers_its_free_marked_versions() {
        let db = store();
        charge(&db, "19103", 1.0);
        charge(&db, "19103*", 1.0);
        charge(&db, "19103dr", 1.0);
        assert_eq!(
            help(&db, "19104").unwrap(),
            RefHelp {
                taken: false,
                free: vec![]
            }
        );
        let h = help(&db, "19103").unwrap();
        assert!(h.taken);
        assert_eq!(h.free[..3], ["19103dr/", "19103dr//", "19103dr///"]);
        assert!(!h.free.contains(&"19103dr".to_string()));
        assert!(!h.free.contains(&"19103*".to_string()));
        // Typing a marked one that is taken offers the same family.
        assert!(
            help(&db, "19103dr")
                .unwrap()
                .free
                .contains(&"19103/".to_string())
        );
    }

    #[test]
    fn letters_work_and_slashes_keep_going_when_the_first_marks_are_used() {
        let db = store();
        charge(&db, "ALEX 01", 1.0);
        let h = help(&db, "ALEX 01").unwrap();
        assert!(h.taken);
        assert_eq!(h.free[0], "ALEX 01dr");
        charge(&db, "500", 1.0);
        for m in ["dr", "dr/", "dr//", "dr///", "/", "//", "///", "*", "**"] {
            charge(&db, &format!("500{m}"), 1.0);
        }
        assert_eq!(
            help(&db, "500").unwrap().free[..2],
            ["500dr////", "500////"]
        );
    }
}
