//! The small Setup lists (`domain::setup_lists`): list, Save / Update, Delete (hides; adding the same
//! name again brings it back).

use super::{Db, now_ms};
use crate::domain::setup_lists::{ListKind, clean};
use crate::error::{AppError, AppResult};
use rusqlite::{OptionalExtension, params};
use serde::Serialize;

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ListRow {
    pub id: i64,
    pub name: String,
    /// Banks: Starting Bank Account No. / Starting Check Account No.; blank otherwise.
    pub number: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ListPage {
    pub items: Vec<ListRow>,
    pub total: i64,
}

const MAX_PAGE: i64 = 200;

/// Active entries A–Z whose name contains `query`, one page at a time.
pub fn list(db: &Db, kind: ListKind, query: &str, offset: i64, limit: i64) -> AppResult<ListPage> {
    let conn = db.conn();
    let q = query.split_whitespace().collect::<Vec<_>>().join(" ");
    let pattern = format!(
        "%{}%",
        q.replace('\\', "\\\\")
            .replace('%', "\\%")
            .replace('_', "\\_")
    );
    let filter = "list = ?1 AND active = 1 AND name LIKE ?2 ESCAPE '\\'";
    let total: i64 = conn.query_row(
        &format!("SELECT COUNT(*) FROM setup_lists WHERE {filter}"),
        params![kind.as_str(), pattern],
        |r| r.get(0),
    )?;
    let mut stmt = conn.prepare(&format!(
        "SELECT id, name, number FROM setup_lists WHERE {filter}
          ORDER BY name COLLATE NOCASE, id LIMIT ?3 OFFSET ?4"
    ))?;
    let items = stmt
        .query_map(
            params![
                kind.as_str(),
                pattern,
                limit.clamp(1, MAX_PAGE),
                offset.max(0)
            ],
            |r| {
                Ok(ListRow {
                    id: r.get(0)?,
                    name: r.get(1)?,
                    number: r.get(2)?,
                })
            },
        )?
        .collect::<Result<_, _>>()?;
    Ok(ListPage { items, total })
}

/// Save a new entry (`id` None) or Update one.
pub fn save(
    db: &Db,
    kind: ListKind,
    id: Option<i64>,
    name: &str,
    number: &str,
) -> AppResult<ListRow> {
    let (name, number) = clean(kind, name, number)?;
    let mut conn = db.conn();
    let tx = conn.transaction()?;
    let same: Option<(i64, bool)> = tx
        .query_row(
            "SELECT id, active FROM setup_lists WHERE list = ?1 AND name = ?2 COLLATE NOCASE",
            params![kind.as_str(), name],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()?;
    let taken = || {
        AppError::invalid(format!(
            "{} {name} is already in the list.",
            kind.name_label()
        ))
    };
    let id = match (id, same) {
        (Some(id), Some((other, _))) if other != id => return Err(taken()),
        (None, Some((_, true))) => return Err(taken()),
        (None, Some((hidden, false))) => hidden,
        (Some(id), _) => id,
        (None, None) => {
            tx.execute(
                "INSERT INTO setup_lists (list, name, number, created_at) VALUES (?1, ?2, ?3, ?4)",
                params![kind.as_str(), name, number, now_ms()],
            )?;
            tx.last_insert_rowid()
        }
    };
    let changed = tx.execute(
        "UPDATE setup_lists SET name = ?3, number = ?4, active = 1 WHERE id = ?1 AND list = ?2",
        params![id, kind.as_str(), name, number],
    )?;
    if changed == 0 {
        return Err(AppError::not_found("That entry is no longer in the list."));
    }
    tx.commit()?;
    Ok(ListRow { id, name, number })
}

/// Delete / Remove: hidden from the list (old records that name it keep it).
pub fn hide(db: &Db, kind: ListKind, id: i64) -> AppResult<()> {
    let changed = db.conn().execute(
        "UPDATE setup_lists SET active = 0 WHERE id = ?1 AND list = ?2 AND active = 1",
        params![id, kind.as_str()],
    )?;
    if changed == 0 {
        return Err(AppError::not_found("That entry is no longer in the list."));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn save_update_and_lists_kept_apart() {
        let db = Db::in_memory().unwrap();
        let bdo = save(&db, ListKind::BankSupplier, None, "Test Bank", "0001").unwrap();
        save(&db, ListKind::BankCustomer, None, "Test Bank", "9").unwrap();
        save(&db, ListKind::Expense, None, "Electric Bill", "").unwrap();
        assert_eq!(
            list(&db, ListKind::BankSupplier, "", 0, 50).unwrap().items,
            vec![bdo.clone()]
        );
        let err = save(&db, ListKind::BankSupplier, None, "test  bank", "")
            .unwrap_err()
            .user_message();
        assert_eq!(err, "Bank Name test bank is already in the list.");
        let upd = save(
            &db,
            ListKind::BankSupplier,
            Some(bdo.id),
            "Test Bank Two",
            "0002",
        )
        .unwrap();
        assert_eq!((upd.id, upd.number.as_str()), (bdo.id, "0002"));
        // An id from another list is not this list's entry.
        let exp = list(&db, ListKind::Expense, "", 0, 50).unwrap().items[0].id;
        assert!(save(&db, ListKind::BankSupplier, Some(exp), "X", "").is_err());
    }

    #[test]
    fn remove_hides_and_saving_the_name_again_brings_it_back() {
        let db = Db::in_memory().unwrap();
        let a = save(&db, ListKind::Expense, None, "BIR", "").unwrap();
        save(&db, ListKind::Expense, None, "Cable", "").unwrap();
        hide(&db, ListKind::Expense, a.id).unwrap();
        assert_eq!(list(&db, ListKind::Expense, "", 0, 50).unwrap().total, 1);
        assert!(hide(&db, ListKind::Expense, a.id).is_err());
        assert_eq!(
            save(&db, ListKind::Expense, None, "bir", "").unwrap().id,
            a.id
        );
        assert_eq!(
            list(&db, ListKind::Expense, "ca", 0, 50).unwrap().items[0].name,
            "Cable"
        );
    }

    #[test]
    fn stante_locations_already_on_products_start_the_list() {
        let db = Db::in_memory().unwrap();
        db.conn()
            .execute_batch(
                "DELETE FROM setup_lists;
                 INSERT INTO products (sku, name, category, unit, price_cents, created_at, updated_at, location)
                   VALUES ('A', 'A', 'Tools', 'pc', 1, 0, 0, ' FRONT003 '), ('B', 'B', 'Tools', 'pc', 1, 0, 0, 'front003'),
                          ('C', 'C', 'Tools', 'pc', 1, 0, 0, '');",
            )
            .unwrap();
        // The v20 seed, run again on this data.
        db.conn()
            .execute(
                "INSERT OR IGNORE INTO setup_lists (list, name, created_at)
                   SELECT DISTINCT 'location', trim(location), 0 FROM products WHERE trim(location) <> ''",
                [],
            )
            .unwrap();
        assert_eq!(list(&db, ListKind::Location, "", 0, 50).unwrap().total, 1);
    }
}
