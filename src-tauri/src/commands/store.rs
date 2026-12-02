//! Store settings commands.

use crate::db::{Db, settings};
use crate::domain::store::StoreSettings;
use crate::error::AppResult;
use tauri::State;

#[tauri::command]
pub async fn store_get(db: State<'_, Db>) -> AppResult<StoreSettings> {
    settings::get(&db)
}

#[tauri::command]
pub async fn store_set(db: State<'_, Db>, settings: StoreSettings) -> AppResult<StoreSettings> {
    settings::set(&db, &settings)
}
