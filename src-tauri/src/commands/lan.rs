//! Utility → Connected Devices (8.2): the tablet switch and the devices on the shop Wi-Fi.

use super::auth::{Session, note};
use crate::db::{Db, settings, users};
use crate::error::AppResult;
use crate::lan::{self, Lan, LanStatus};
use tauri::{AppHandle, State};

/// Whether tablets may connect, what to type on them, and who is connected (the top bar shows the count).
#[tauri::command]
pub async fn lan_status(db: State<'_, Db>, lan: State<'_, Lan>) -> AppResult<LanStatus> {
    lan.status(&db)
}

/// The admin turns tablets on or off (and may change the port); the server follows at once.
#[tauri::command]
pub async fn lan_set(
    app: AppHandle,
    db: State<'_, Db>,
    session: State<'_, Session>,
    enabled: bool,
    port: u16,
) -> AppResult<LanStatus> {
    let out = settings::set_lan(&db, settings::LanSettings { enabled, port });
    note(
        &db,
        &session,
        &out,
        if enabled {
            "Tablets turned on"
        } else {
            "Tablets turned off"
        },
        |s| format!("port {}", s.port),
    );
    out?;
    lan::apply(&app)
}

/// The devices that have logged on, now or before, and who used them (admin).
#[tauri::command]
pub async fn lan_history(db: State<'_, Db>) -> AppResult<Vec<users::DeviceUse>> {
    users::device_history(&db)
}

/// Disconnect: the device goes back to its Log on page.
#[tauri::command]
pub async fn lan_disconnect(
    db: State<'_, Db>,
    lan: State<'_, Lan>,
    session: State<'_, Session>,
    id: u64,
) -> AppResult<LanStatus> {
    let device = lan
        .status(&db)?
        .devices
        .into_iter()
        .find(|d| d.id == id)
        .map_or_else(String::new, |d| format!("{} · {}", d.name, d.username));
    let out: AppResult<bool> = Ok(lan.disconnect(id));
    note(&db, &session, &out, "Device disconnected", |_| {
        device.clone()
    });
    lan.status(&db)
}
