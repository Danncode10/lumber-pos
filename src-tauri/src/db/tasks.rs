//! SAMPLE feature storage. Queries only; validation lives in `domain::tasks`.

use super::Db;
use crate::domain::tasks::{Task, clean_title};
use crate::error::{AppError, AppResult};
use rusqlite::{OptionalExtension, Row, params};
use std::time::{SystemTime, UNIX_EPOCH};

const COLS: &str = "id, title, done, created_at";

fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |d| i64::try_from(d.as_millis()).unwrap_or(i64::MAX))
}

fn row_to_task(row: &Row) -> rusqlite::Result<Task> {
    Ok(Task {
        id: row.get(0)?,
        title: row.get(1)?,
        done: row.get::<_, i64>(2)? != 0,
        created_at: row.get(3)?,
    })
}

pub fn list(db: &Db) -> AppResult<Vec<Task>> {
    let conn = db.conn();
    let mut stmt = conn.prepare(&format!(
        "SELECT {COLS} FROM tasks ORDER BY done ASC, created_at DESC, id DESC"
    ))?;
    let rows = stmt.query_map([], row_to_task)?;
    Ok(rows.collect::<Result<_, _>>()?)
}

pub fn get(db: &Db, id: i64) -> AppResult<Task> {
    db.conn()
        .query_row(
            &format!("SELECT {COLS} FROM tasks WHERE id = ?1"),
            [id],
            row_to_task,
        )
        .optional()?
        .ok_or_else(|| AppError::not_found("That task no longer exists."))
}

pub fn create(db: &Db, raw_title: &str) -> AppResult<Task> {
    let title = clean_title(raw_title)?;
    let id = {
        let conn = db.conn();
        conn.execute(
            "INSERT INTO tasks (title, created_at) VALUES (?1, ?2)",
            params![title, now_ms()],
        )?;
        conn.last_insert_rowid()
    };
    get(db, id)
}

pub fn set_done(db: &Db, id: i64, done: bool) -> AppResult<Task> {
    let changed = db.conn().execute(
        "UPDATE tasks SET done = ?1 WHERE id = ?2",
        params![done, id],
    )?;
    if changed == 0 {
        return Err(AppError::not_found("That task no longer exists."));
    }
    get(db, id)
}

pub fn delete(db: &Db, id: i64) -> AppResult<()> {
    db.conn().execute("DELETE FROM tasks WHERE id = ?1", [id])?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn create_list_toggle_delete() {
        let db = Db::in_memory().unwrap();
        let a = create(&db, " first ").unwrap();
        let b = create(&db, "second").unwrap();
        assert_eq!(a.title, "first");

        set_done(&db, a.id, true).unwrap();
        let ids: Vec<i64> = list(&db).unwrap().iter().map(|t| t.id).collect();
        assert_eq!(ids, vec![b.id, a.id], "open tasks come first");

        delete(&db, a.id).unwrap();
        assert!(matches!(get(&db, a.id), Err(AppError::NotFound(_))));
    }

    #[test]
    fn invalid_title_is_not_saved() {
        let db = Db::in_memory().unwrap();
        assert!(create(&db, "").is_err());
        assert!(list(&db).unwrap().is_empty());
    }

    #[test]
    fn toggling_missing_task_is_not_found() {
        let db = Db::in_memory().unwrap();
        assert!(matches!(
            set_done(&db, 42, true),
            Err(AppError::NotFound(_))
        ));
    }

    #[test]
    fn titles_are_stored_as_data_not_sql() {
        let db = Db::in_memory().unwrap();
        let t = create(&db, "x'); DROP TABLE tasks; --").unwrap();
        assert_eq!(get(&db, t.id).unwrap().title, "x'); DROP TABLE tasks; --");
    }
}
