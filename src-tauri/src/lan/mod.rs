//! Tablets on the shop Wi-Fi (8.2). The store PC keeps the one database; when the admin turns this on, it serves
//! the tablet page and a small API on the shop network. A tablet logs on with a staff's Username and Password and
//! sells through the same checkout as the PC (stock goes down at once). Utility → Connected Devices lists them.
//!
//! Safety: on at every start (owner, 2026-12-18), the admin can turn it off on Home or in Connected Devices; only local-network addresses; every call checked against the staff's
//! level (`domain::access`), like the PC; a random token per device in an HttpOnly, SameSite=Strict cookie, kept in
//! memory only (a restart logs every tablet off); wrong passwords from one address are slowed down.

mod http;
pub mod net;

use crate::db::users::User;
use crate::db::{Db, now_ms, settings};
use crate::error::{AppError, AppResult};
use serde::Serialize;
use std::collections::HashMap;
use std::net::IpAddr;
use std::sync::Mutex;
use tauri::{AppHandle, Manager, Runtime};

/// A device not seen for this long counts as gone (the page asks every 15 seconds).
const ONLINE_MS: i64 = 45_000;
/// A device idle for this long must log on again.
const IDLE_MS: i64 = 12 * 60 * 60 * 1000;
/// At most this many devices at once.
const MAX_DEVICES: usize = 20;
/// Wrong passwords from one address before it has to wait.
const MAX_FAILS: u32 = 5;
const WAIT_MS: i64 = 60_000;

#[derive(Debug, Clone)]
struct Device {
    id: u64,
    name: String,
    address: IpAddr,
    user: User,
    since_ms: i64,
    last_seen_ms: i64,
}

#[derive(Debug)]
struct Running {
    port: u16,
    stop: tokio::sync::oneshot::Sender<()>,
}

#[derive(Debug, Default)]
struct State {
    running: Option<Running>,
    /// Token → device.
    devices: HashMap<String, Device>,
    next_id: u64,
    /// Address → (wrong passwords, when the last was).
    fails: HashMap<IpAddr, (u32, i64)>,
    /// Why the server isn't running although it is on (port taken, …).
    problem: Option<String>,
}

/// The tablet server and its devices. Managed by Tauri.
#[derive(Debug, Default)]
pub struct Lan(Mutex<State>);

/// One connected device, for Utility → Connected Devices.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DeviceView {
    pub id: u64,
    pub name: String,
    pub address: String,
    pub username: String,
    pub staff_name: String,
    pub since_ms: i64,
    pub last_seen_ms: i64,
    pub online: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LanStatus {
    pub enabled: bool,
    pub running: bool,
    pub port: u16,
    /// What to type on a tablet, e.g. "http://192.168.1.20:8787" (None when the PC has no network).
    pub address: Option<String>,
    pub problem: Option<String>,
    pub devices: Vec<DeviceView>,
}

impl Lan {
    fn state(&self) -> std::sync::MutexGuard<'_, State> {
        self.0
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner)
    }

    pub fn status(&self, db: &Db) -> AppResult<LanStatus> {
        let saved = settings::lan(db)?;
        let now = now_ms();
        let mut st = self.state();
        st.devices.retain(|_, d| now - d.last_seen_ms < IDLE_MS);
        let mut devices: Vec<DeviceView> = st
            .devices
            .values()
            .map(|d| DeviceView {
                id: d.id,
                name: d.name.clone(),
                address: d.address.to_string(),
                username: d.user.username.clone(),
                staff_name: d.user.staff_name.clone(),
                since_ms: d.since_ms,
                last_seen_ms: d.last_seen_ms,
                online: now - d.last_seen_ms < ONLINE_MS,
            })
            .collect();
        devices.sort_by(|a, b| {
            b.online
                .cmp(&a.online)
                .then(b.last_seen_ms.cmp(&a.last_seen_ms))
        });
        let port = st.running.as_ref().map_or(saved.port, |r| r.port);
        Ok(LanStatus {
            enabled: saved.enabled,
            running: st.running.is_some(),
            port,
            address: net::pc_address().map(|ip| format!("http://{ip}:{port}")),
            problem: st.problem.clone(),
            devices,
        })
    }

    /// A new device logged on: its token.
    fn connect(&self, name: String, address: IpAddr, user: User) -> AppResult<String> {
        let mut st = self.state();
        let now = now_ms();
        st.devices.retain(|_, d| now - d.last_seen_ms < IDLE_MS);
        if st.devices.len() >= MAX_DEVICES {
            return Err(AppError::invalid(format!(
                "{MAX_DEVICES} devices are connected already: disconnect one on the store PC first."
            )));
        }
        st.next_id += 1;
        let id = st.next_id;
        let token = new_token()?;
        st.devices.insert(
            token.clone(),
            Device {
                id,
                name,
                address,
                user,
                since_ms: now,
                last_seen_ms: now,
            },
        );
        st.fails.remove(&address);
        Ok(token)
    }

    /// The staff of a token, marking the device as seen. The staff's details come fresh from the database, so a
    /// removed staff or a changed level counts at once.
    fn who(&self, db: &Db, token: &str) -> AppResult<User> {
        let user = {
            let mut st = self.state();
            let d = st.devices.get_mut(token).ok_or(AppError::LoggedOff)?;
            if now_ms() - d.last_seen_ms >= IDLE_MS {
                st.devices.remove(token);
                return Err(AppError::LoggedOff);
            }
            d.last_seen_ms = now_ms();
            d.user.clone()
        };
        match crate::db::users::list(db)?
            .into_iter()
            .find(|u| u.id == user.id)
        {
            Some(fresh) => {
                if let Some(d) = self.state().devices.get_mut(token) {
                    d.user = fresh.clone();
                }
                Ok(fresh)
            }
            None => {
                self.state().devices.remove(token);
                Err(AppError::LoggedOff)
            }
        }
    }

    /// Who was logged on there and the device, for the activity log.
    fn log_off(&self, token: &str) -> Option<(User, String)> {
        let d = self.state().devices.remove(token)?;
        Some((d.user, d.name))
    }

    /// Utility → Connected Devices → Disconnect: the device goes back to its Log on page.
    pub fn disconnect(&self, id: u64) -> bool {
        let mut st = self.state();
        let before = st.devices.len();
        st.devices.retain(|_, d| d.id != id);
        st.devices.len() < before
    }

    /// Refuse an address that typed too many wrong passwords lately.
    fn check_fails(&self, address: IpAddr) -> AppResult<()> {
        let st = self.state();
        if let Some(&(n, at)) = st.fails.get(&address)
            && n >= MAX_FAILS
            && now_ms() - at < WAIT_MS
        {
            return Err(AppError::invalid(
                "Too many wrong passwords: wait a minute, then try again.",
            ));
        }
        Ok(())
    }

    fn failed(&self, address: IpAddr) {
        let now = now_ms();
        let mut st = self.state();
        let e = st.fails.entry(address).or_insert((0, now));
        if now - e.1 >= WAIT_MS {
            *e = (0, now);
        }
        e.0 += 1;
        e.1 = now;
    }
}

fn new_token() -> AppResult<String> {
    use rand_core::RngCore;
    let mut bytes = [0u8; 32];
    rand_core::OsRng
        .try_fill_bytes(&mut bytes)
        .map_err(|_| AppError::invalid("Couldn't make a safe key for the device. Try again."))?;
    Ok(bytes.iter().map(|b| format!("{b:02x}")).collect())
}

/// Start or stop the server to match the saved switch (at start, and when the admin flips it).
pub fn apply<R: Runtime>(app: &AppHandle<R>) -> AppResult<LanStatus> {
    let db = app.state::<Db>();
    let lan = app.state::<Lan>();
    let saved = settings::lan(&db)?;
    let running = lan.state().running.as_ref().map(|r| r.port);
    if running.is_some() && (!saved.enabled || running != Some(saved.port)) {
        if let Some(r) = lan.state().running.take() {
            let _ = r.stop.send(());
        }
        lan.state().devices.clear();
        log::info!("tablet server stopped");
    }
    if saved.enabled && lan.state().running.is_none() {
        match std::net::TcpListener::bind((std::net::Ipv4Addr::UNSPECIFIED, saved.port)) {
            Ok(listener) => {
                listener.set_nonblocking(true)?;
                let (stop, stopped) = tokio::sync::oneshot::channel();
                let mut st = lan.state();
                st.running = Some(Running {
                    port: saved.port,
                    stop,
                });
                st.problem = None;
                drop(st);
                http::serve(app.clone(), listener, stopped);
                log::info!("tablet server listening on port {}", saved.port);
            }
            Err(e) => {
                log::warn!("tablet server could not start: {e}");
                lan.state().problem = Some(format!(
                    "Port {} is in use by another program: pick another port.",
                    saved.port
                ));
            }
        }
    }
    if !saved.enabled {
        lan.state().problem = None;
    }
    lan.status(&db)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::domain::users::Level;

    fn user() -> User {
        User {
            id: 1,
            username: "ana".into(),
            staff_name: "Sample Ana".into(),
            level: Level::Cashier,
        }
    }

    #[test]
    fn a_device_connects_is_seen_and_can_be_disconnected() {
        let db = Db::in_memory().unwrap();
        let boss = crate::db::users::tests::admin(&db);
        let lan = Lan::default();
        let ip: IpAddr = "192.168.1.30".parse().unwrap();
        let token = lan
            .connect("iPad · Safari".into(), ip, boss.clone())
            .unwrap();
        assert_eq!(token.len(), 64);
        assert_eq!(lan.who(&db, &token).unwrap(), boss);
        let status = lan.status(&db).unwrap();
        assert_eq!(status.devices.len(), 1);
        assert!(
            status.devices[0].online && status.enabled,
            "tablets are on by default"
        );
        assert!(lan.disconnect(status.devices[0].id));
        assert!(matches!(lan.who(&db, &token), Err(AppError::LoggedOff)));
    }

    #[test]
    fn a_removed_staff_is_logged_off_their_tablet() {
        let db = Db::in_memory().unwrap();
        let lan = Lan::default();
        let token = lan
            .connect("x".into(), "10.0.0.2".parse().unwrap(), user())
            .unwrap();
        // No staff with id 1 in this database.
        assert!(matches!(lan.who(&db, &token), Err(AppError::LoggedOff)));
    }

    #[test]
    fn too_many_wrong_passwords_make_an_address_wait() {
        let lan = Lan::default();
        let ip: IpAddr = "192.168.1.31".parse().unwrap();
        for _ in 0..MAX_FAILS {
            assert!(lan.check_fails(ip).is_ok());
            lan.failed(ip);
        }
        assert!(lan.check_fails(ip).is_err());
        assert!(lan.check_fails("192.168.1.32".parse().unwrap()).is_ok());
    }
}
