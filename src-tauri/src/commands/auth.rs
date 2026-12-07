//! Log on (8.1): the Log on window, the first administrator and Setup → Employee (their Username Entry).
//! Thin wrappers over `db::users`; the logged-on staff lives in [`Session`] until Log off or the program closes.

use crate::db::Db;
use crate::db::users::{self, User};
use crate::domain::users::{Level, UserInput};
use crate::error::{AppError, AppResult};
use serde::Serialize;
use std::sync::Mutex;
use tauri::State;

/// Who is logged on in this window. Nobody at start.
#[derive(Debug, Default)]
pub struct Session(Mutex<Option<User>>);

impl Session {
    pub fn user(&self) -> Option<User> {
        self.0
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner)
            .clone()
    }

    pub fn level(&self) -> Option<Level> {
        self.user().map(|u| u.level)
    }

    fn set(&self, user: Option<User>) {
        *self
            .0
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner) = user;
    }

    /// The logged-on staff, refused when nobody is.
    pub fn require(&self) -> AppResult<User> {
        self.user().ok_or(AppError::LoggedOff)
    }
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AuthStatus {
    /// Nobody can log on yet: the first start asks for the administrator.
    pub needs_setup: bool,
    pub user: Option<User>,
}

#[tauri::command]
pub async fn auth_status(db: State<'_, Db>, session: State<'_, Session>) -> AppResult<AuthStatus> {
    Ok(AuthStatus {
        needs_setup: users::needs_setup(&db)?,
        user: session.user(),
    })
}

/// First start: make the administrator and log on as them.
#[tauri::command]
pub async fn auth_setup(
    db: State<'_, Db>,
    session: State<'_, Session>,
    input: UserInput,
) -> AppResult<User> {
    let user = users::setup_admin(&db, &input)?;
    session.set(Some(user.clone()));
    log::info!("administrator set up");
    Ok(user)
}

/// Log on window → OK.
#[tauri::command]
pub async fn auth_log_on(
    db: State<'_, Db>,
    session: State<'_, Session>,
    username: String,
    password: String,
) -> AppResult<User> {
    match users::log_on(&db, &username, &password) {
        Ok(user) => {
            users::record(&db.conn(), Some(&user), "Log on", "")?;
            session.set(Some(user.clone()));
            Ok(user)
        }
        Err(e) => {
            let typed: String = username.trim().chars().take(40).collect();
            users::record(&db.conn(), None, "Log on refused", &typed)?;
            // Slows down guessing at the window; a real staff barely notices.
            tauri::async_runtime::spawn_blocking(|| {
                std::thread::sleep(std::time::Duration::from_millis(600))
            })
            .await
            .ok();
            Err(e)
        }
    }
}

/// Log off: back to the Log on window.
#[tauri::command]
pub async fn auth_log_off(db: State<'_, Db>, session: State<'_, Session>) -> AppResult<()> {
    if let Some(user) = session.user() {
        users::record(&db.conn(), Some(&user), "Log off", "")?;
    }
    session.set(None);
    Ok(())
}

/// Username Entry's list.
#[tauri::command]
pub async fn users_list(db: State<'_, Db>) -> AppResult<Vec<User>> {
    users::list(&db)
}

/// Username Entry → New → Save.
#[tauri::command]
pub async fn users_create(
    db: State<'_, Db>,
    session: State<'_, Session>,
    input: UserInput,
) -> AppResult<User> {
    let by = session.require()?;
    let user = users::create(&db, &input)?;
    let detail = format!("{} ({})", user.username, user.level.as_str());
    users::record(&db.conn(), Some(&by), "Staff added", &detail)?;
    Ok(user)
}

/// Username Entry → Edit → Update. Changing your own level logs you on again with it.
#[tauri::command]
pub async fn users_update(
    db: State<'_, Db>,
    session: State<'_, Session>,
    id: i64,
    input: UserInput,
) -> AppResult<User> {
    let by = session.require()?;
    let user = users::update(&db, id, &input)?;
    let detail = format!(
        "{} ({}){}",
        user.username,
        user.level.as_str(),
        if input.password.is_empty() {
            ""
        } else {
            ", new password"
        }
    );
    users::record(&db.conn(), Some(&by), "Staff changed", &detail)?;
    if user.id == by.id {
        session.set(Some(user.clone()));
    }
    Ok(user)
}

/// Username Entry → Remove.
#[tauri::command]
pub async fn users_remove(
    db: State<'_, Db>,
    session: State<'_, Session>,
    id: i64,
) -> AppResult<()> {
    let by = session.require()?;
    let name = users::list(&db)?
        .into_iter()
        .find(|u| u.id == id)
        .map(|u| u.username)
        .unwrap_or_default();
    users::remove(&db, id, &by)?;
    users::record(&db.conn(), Some(&by), "Staff removed", &name)?;
    Ok(())
}
