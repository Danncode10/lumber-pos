//! Store settings, kept as one JSON value in the key/value `settings` table.

use super::Db;
use crate::domain::store::{StoreSettings, validate};
use crate::error::AppResult;
use rusqlite::OptionalExtension;

const KEY: &str = "store";

pub fn get(db: &Db) -> AppResult<StoreSettings> {
    let raw: Option<String> = db
        .conn()
        .query_row("SELECT value FROM settings WHERE key = ?1", [KEY], |r| {
            r.get(0)
        })
        .optional()?;
    // A value an older/newer version wrote that doesn't parse falls back to defaults.
    Ok(raw
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default())
}

pub fn set(db: &Db, settings: &StoreSettings) -> AppResult<StoreSettings> {
    let clean = validate(settings)?;
    let json = serde_json::to_string(&clean)
        .map_err(|e| crate::error::AppError::invalid(e.to_string()))?;
    db.conn().execute(
        "INSERT INTO settings (key, value) VALUES (?1, ?2) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        [KEY, json.as_str()],
    )?;
    Ok(clean)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn defaults_then_saved_values() {
        let db = Db::in_memory().unwrap();
        assert_eq!(get(&db).unwrap(), StoreSettings::default());
        let mine = StoreSettings {
            store_name: "JM Lumber".into(),
            tin: "123-456-789-000".into(),
            ..StoreSettings::default()
        };
        set(&db, &mine).unwrap();
        assert_eq!(get(&db).unwrap(), mine);
    }
}
