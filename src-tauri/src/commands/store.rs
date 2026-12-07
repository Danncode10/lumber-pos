//! Store settings commands.

use super::auth::{Session, note};
use crate::db::{Db, settings};
use crate::domain::store::StoreSettings;
use crate::error::AppResult;
use tauri::State;

#[tauri::command]
pub async fn store_get(db: State<'_, Db>) -> AppResult<StoreSettings> {
    settings::get(&db)
}

#[tauri::command]
pub async fn store_set(
    db: State<'_, Db>,
    session: State<'_, Session>,
    settings: StoreSettings,
) -> AppResult<StoreSettings> {
    let out = settings::set(&db, &settings);
    note(&db, &session, &out, "Store details changed", |_| {
        String::new()
    });
    out
}
