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

/// Tablets on the shop Wi-Fi (8.2): whether the store PC lets them connect, and on which port.
#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LanSettings {
    pub enabled: bool,
    pub port: u16,
}

/// The port tablets use unless the admin picks another.
pub const LAN_PORT: u16 = 8787;

/// On by default (owner, 2026-12-18): tablets on the shop Wi-Fi can connect from the first start; the admin turns
/// it off on Home or in Utility → Connected Devices.
impl Default for LanSettings {
    fn default() -> Self {
        Self {
            enabled: true,
            port: LAN_PORT,
        }
    }
}

const LAN_KEY: &str = "lan";

pub fn lan(db: &Db) -> AppResult<LanSettings> {
    let raw: Option<String> = db
        .conn()
        .query_row(
            "SELECT value FROM settings WHERE key = ?1",
            [LAN_KEY],
            |r| r.get(0),
        )
        .optional()?;
    Ok(raw
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default())
}

/// Every start turns tablets on, on the port the admin picked (owner, 2026-12-18): turning them off lasts until the
/// app is closed.
pub fn lan_on_at_start(db: &Db) -> AppResult<LanSettings> {
    let saved = lan(db)?;
    set_lan(
        db,
        LanSettings {
            enabled: true,
            ..saved
        },
    )
}

pub fn set_lan(db: &Db, lan: LanSettings) -> AppResult<LanSettings> {
    if lan.port < 1024 {
        return Err(crate::error::AppError::invalid(
            "Pick a port from 1024 to 65535.",
        ));
    }
    let json =
        serde_json::to_string(&lan).map_err(|e| crate::error::AppError::invalid(e.to_string()))?;
    db.conn().execute(
        "INSERT INTO settings (key, value) VALUES (?1, ?2) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        [LAN_KEY, json.as_str()],
    )?;
    Ok(lan)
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

    #[test]
    fn tablets_start_on_and_every_start_turns_them_back_on() {
        let db = Db::in_memory().unwrap();
        assert_eq!(lan(&db).unwrap(), LanSettings::default());
        assert!(lan(&db).unwrap().enabled);
        set_lan(
            &db,
            LanSettings {
                enabled: false,
                port: 8801,
            },
        )
        .unwrap();
        assert!(
            !lan(&db).unwrap().enabled,
            "the admin's Off holds while the app runs"
        );
        assert_eq!(
            lan_on_at_start(&db).unwrap(),
            LanSettings {
                enabled: true,
                port: 8801
            },
            "the next start turns them on again, same port"
        );
        set_lan(
            &db,
            LanSettings {
                enabled: true,
                port: 8800,
            },
        )
        .unwrap();
        assert_eq!(
            lan(&db).unwrap(),
            LanSettings {
                enabled: true,
                port: 8800
            }
        );
        assert!(
            set_lan(
                &db,
                LanSettings {
                    enabled: true,
                    port: 80
                }
            )
            .is_err()
        );
    }
}
