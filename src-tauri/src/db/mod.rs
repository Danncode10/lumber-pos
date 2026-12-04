//! Local SQLite storage. The file lives in the app data dir and never leaves the machine.
//!
//! Schema changes are numbered migrations in `migrations.rs`, tracked with SQLite's
//! `user_version`. An auto-update can ship a new migration, so before migrating an
//! existing database we copy it next to itself (`app.db.bak-v<old>`). If a migration
//! fails, the user's data is still in that backup.

pub mod categories;
pub mod customers;
pub mod expenses;
pub mod export;
pub mod legacy;
mod migrations;
pub mod prices;
pub mod products;
pub mod reports;
pub mod sales;
/// Development only: sample store data (not in release builds).
#[cfg(debug_assertions)]
pub mod sample;
pub mod settings;
pub mod stock;

use crate::error::AppResult;
use rusqlite::Connection;
use std::path::Path;
use std::sync::{Mutex, MutexGuard};
use std::time::{SystemTime, UNIX_EPOCH};

pub use migrations::LATEST_VERSION;

/// Milliseconds since 1970 (UTC). Stored in every row; the screen shows local time.
pub fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |d| i64::try_from(d.as_millis()).unwrap_or(i64::MAX))
}

#[derive(Debug)]
pub struct Db(Mutex<Connection>);

impl Db {
    /// Open (or create) the database file and bring its schema up to date.
    pub fn open(path: &Path) -> AppResult<Self> {
        let existed = path.exists();
        let conn = Connection::open(path)?;
        conn.pragma_update(None, "journal_mode", "WAL")?;
        conn.pragma_update(None, "foreign_keys", "ON")?;

        let current = migrations::current_version(&conn)?;
        let backup = path.with_extension(format!("db.bak-v{current}"));
        // An existing backup of this version is the original copy (e.g. a failed
        // migration being retried): keep it, never overwrite it.
        if existed && current < LATEST_VERSION && !backup.exists() {
            conn.execute("VACUUM INTO ?1", [backup.to_string_lossy()])?;
            log::info!("backed up database before migrating v{current} → v{LATEST_VERSION}");
        }
        migrations::migrate(&conn)?;
        Ok(Self(Mutex::new(conn)))
    }

    /// Fresh in-memory database with the full schema. For tests.
    pub fn in_memory() -> AppResult<Self> {
        let conn = Connection::open_in_memory()?;
        conn.pragma_update(None, "foreign_keys", "ON")?;
        migrations::migrate(&conn)?;
        Ok(Self(Mutex::new(conn)))
    }

    /// Lock the connection. A panic in another thread "poisons" a Mutex; we recover
    /// the connection instead of crashing (release builds abort on panic).
    pub fn conn(&self) -> MutexGuard<'_, Connection> {
        self.0
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn opening_twice_keeps_data_and_version() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("app.db");
        {
            let db = Db::open(&path).unwrap();
            products::save(&db, &products::tests::cement()).unwrap();
        }
        let db = Db::open(&path).unwrap();
        assert_eq!(products::count(&db).unwrap(), 1);
        assert_eq!(
            migrations::current_version(&db.conn()).unwrap(),
            LATEST_VERSION
        );
    }

    #[test]
    fn old_database_is_backed_up_before_migrating() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("app.db");
        // Simulate a database made by an older app version.
        Connection::open(&path)
            .unwrap()
            .pragma_update(None, "user_version", 0)
            .unwrap();

        Db::open(&path).unwrap();
        assert!(dir.path().join("app.db.bak-v0").exists());
    }
}
