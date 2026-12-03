//! Development-build helpers. In a release build these commands only return an error,
//! and the sample-data code is not even compiled in.

use crate::db::Db;
use crate::error::AppResult;
use tauri::State;

/// Fill an empty store with sample products and ~13 months of sales: (products, sales) added.
#[tauri::command]
pub async fn dev_load_sample_data(db: State<'_, Db>, tz_offset_min: i32) -> AppResult<(i64, i64)> {
    #[cfg(debug_assertions)]
    {
        let s = crate::db::sample::load(&db, tz_offset_min)?;
        Ok((s.products, s.sales))
    }
    #[cfg(not(debug_assertions))]
    {
        let _ = (db, tz_offset_min);
        Err(crate::error::AppError::invalid(
            "Sample data is only available in the development build.",
        ))
    }
}

/// Back to an empty store (keeps store details). Development build only.
#[tauri::command]
pub async fn dev_clear_data(db: State<'_, Db>) -> AppResult<()> {
    #[cfg(debug_assertions)]
    {
        crate::db::sample::clear(&db)
    }
    #[cfg(not(debug_assertions))]
    {
        let _ = db;
        Err(crate::error::AppError::invalid(
            "Clearing data is only available in the development build.",
        ))
    }
}
