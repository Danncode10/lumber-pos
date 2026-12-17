//! Store settings commands.

use super::auth::{Session, note};
use crate::db::{Db, settings};
use crate::domain::activity::Look;
use crate::domain::store::StoreSettings;
use crate::error::AppResult;
use tauri::State;

#[tauri::command]
pub async fn store_get(db: State<'_, Db>) -> AppResult<StoreSettings> {
    settings::get(&db)
}

/// The Store details boxes, for the activity log's old → new.
fn boxes(s: &StoreSettings) -> Look {
    Look {
        title: "Store details".into(),
        fields: [
            ("Store name", &s.store_name),
            ("Address", &s.address),
            ("TIN", &s.tin),
            ("Phone", &s.phone),
            ("Footer", &s.receipt_footer),
            ("Developer's email", &s.developer_email),
        ]
        .map(|(l, v)| (l.to_string(), v.clone()))
        .to_vec(),
        lines: Vec::new(),
    }
}

#[tauri::command]
pub async fn store_set(
    db: State<'_, Db>,
    session: State<'_, Session>,
    settings: StoreSettings,
) -> AppResult<StoreSettings> {
    let before = settings::get(&db).map(|s| boxes(&s)).ok();
    let out = settings::set(&db, &settings);
    note(&db, &session, &out, "Store details changed", |s| {
        before
            .as_ref()
            .and_then(|b| b.changed(&boxes(s)))
            .unwrap_or_else(|| "saved, nothing different".to_string().into())
    });
    out
}
