//! Invoice Control: saved booklets, and which booklet an INV REF NO belongs to.

use super::{Db, now_ms};
use crate::domain::invoice_control::{Booklet, ref_number};
use crate::error::{AppError, AppResult};
use rusqlite::{OptionalExtension, params};
use serde::Serialize;

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BookletPage {
    pub items: Vec<Booklet>,
    pub total: i64,
}

/// What Customer Sales Entry shows beside INV REF NO.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BookletOf {
    /// The Control No. of the booklet holding this number.
    pub control_no: Option<i64>,
    /// True when booklets are kept and this is an invoice number in none of them (a warning).
    pub outside: bool,
}

const MAX_PAGE: i64 = 200;

/// Saved booklets, newest Control No. first.
pub fn list(db: &Db, offset: i64, limit: i64) -> AppResult<BookletPage> {
    let conn = db.conn();
    let total: i64 = conn.query_row("SELECT COUNT(*) FROM invoice_booklets", [], |r| r.get(0))?;
    let mut stmt = conn.prepare(
        "SELECT control_no, start_no, end_no FROM invoice_booklets
          ORDER BY control_no DESC LIMIT ?1 OFFSET ?2",
    )?;
    let items = stmt
        .query_map(params![limit.clamp(1, MAX_PAGE), offset.max(0)], |r| {
            Ok(Booklet {
                control_no: r.get(0)?,
                start_no: r.get(1)?,
                end_no: r.get(2)?,
            })
        })?
        .collect::<Result<_, _>>()?;
    Ok(BookletPage { items, total })
}

/// Save: keep every booklet listed by Go, all or nothing. A Control No. or a number already in a saved
/// booklet is refused.
pub fn save(db: &Db, booklets: &[Booklet]) -> AppResult<usize> {
    if booklets.is_empty() {
        return Err(AppError::invalid("Press Go first to list the booklets."));
    }
    let mut conn = db.conn();
    let tx = conn.transaction()?;
    let now = now_ms();
    for b in booklets {
        if b.end_no < b.start_no || b.control_no < 1 {
            return Err(AppError::invalid("Press Go again: a booklet is not right."));
        }
        let clash: Option<(i64, i64, i64)> = tx
            .query_row(
                "SELECT control_no, start_no, end_no FROM invoice_booklets
                  WHERE control_no = ?1 OR (start_no <= ?3 AND end_no >= ?2) LIMIT 1",
                params![b.control_no, b.start_no, b.end_no],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
            )
            .optional()?;
        if let Some((c, s, e)) = clash {
            return Err(AppError::invalid(format!(
                "Control No. {} ({} to {}) clashes with saved Control No. {c} ({s} to {e}).",
                b.control_no, b.start_no, b.end_no
            )));
        }
        tx.execute(
            "INSERT INTO invoice_booklets (control_no, start_no, end_no, created_at) VALUES (?1, ?2, ?3, ?4)",
            params![b.control_no, b.start_no, b.end_no, now],
        )?;
    }
    tx.commit()?;
    Ok(booklets.len())
}

/// Which booklet an INV REF NO is in.
pub fn booklet_of(db: &Db, inv_ref: &str) -> AppResult<BookletOf> {
    let Some(n) = ref_number(inv_ref) else {
        return Ok(BookletOf {
            control_no: None,
            outside: false,
        });
    };
    let conn = db.conn();
    let control_no: Option<i64> = conn
        .query_row(
            "SELECT control_no FROM invoice_booklets WHERE start_no <= ?1 AND end_no >= ?1
              ORDER BY start_no DESC LIMIT 1",
            [n],
            |r| r.get(0),
        )
        .optional()?;
    let any: bool = conn.query_row("SELECT EXISTS (SELECT 1 FROM invoice_booklets)", [], |r| {
        r.get(0)
    })?;
    Ok(BookletOf {
        control_no,
        outside: any && control_no.is_none(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::domain::invoice_control::plan;

    #[test]
    fn save_lists_newest_first_and_refuses_clashes() {
        let db = Db::in_memory().unwrap();
        assert_eq!(save(&db, &plan(13, 20601, 20700).unwrap()).unwrap(), 2);
        let page = list(&db, 0, 50).unwrap();
        assert_eq!(page.total, 2);
        assert_eq!(page.items[0].control_no, 14);
        let err = save(&db, &plan(20, 20651, 20750).unwrap())
            .unwrap_err()
            .user_message();
        assert!(err.contains("clashes with saved Control No. 14"), "{err}");
        assert!(save(&db, &plan(13, 30001, 30050).unwrap()).is_err());
        // Nothing of a refused Save is kept.
        assert_eq!(list(&db, 0, 50).unwrap().total, 2);
        assert!(save(&db, &[]).is_err());
    }

    #[test]
    fn an_inv_ref_no_finds_its_booklet_or_is_outside_them() {
        let db = Db::in_memory().unwrap();
        let none = booklet_of(&db, "20605").unwrap();
        assert_eq!(
            (none.control_no, none.outside),
            (None, false),
            "no booklets kept: no warning"
        );
        save(&db, &plan(13, 20601, 20650).unwrap()).unwrap();
        assert_eq!(booklet_of(&db, "20605").unwrap().control_no, Some(13));
        assert!(booklet_of(&db, "99999").unwrap().outside);
        assert!(
            !booklet_of(&db, "T0001dr").unwrap().outside,
            "letters: not a booklet number"
        );
    }
}
