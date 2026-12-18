//! Log on (8.1): the Log on window, the first administrator and Setup → Employee (their Username Entry).
//! Thin wrappers over `db::users`; the logged-on staff lives in [`Session`] until Log off or the program closes.

use crate::db::Db;
use crate::db::activity::{Thing, look, newest_customer};
use crate::db::users::{self, User};
use crate::domain::activity::{Look, Said};
use crate::domain::parties::Party;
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
    let out = AppResult::Ok(());
    if session.user().is_some() {
        note(&db, &session, &out, "Log off", |()| String::new());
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
    let said = look(&db, Thing::Staff(user.id)).added();
    users::record_said(&db.conn(), Some(&by), "Staff added", &said)?;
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
    let before = look(&db, Thing::Staff(id));
    let user = users::update(&db, id, &input)?;
    note_staff_changes(
        &db,
        &by,
        &before,
        &look(&db, Thing::Staff(id)),
        !input.password.is_empty(),
    );
    if user.id == by.id {
        session.set(Some(user.clone()));
    }
    Ok(user)
}

/// A staff's change in the activity log: the new password and the new Level each get their own line, so they are easy
/// to find. The password itself is never written.
fn note_staff_changes(db: &Db, by: &User, before: &Look, after: &Look, new_password: bool) {
    let done = AppResult::Ok(());
    let (old, new) = (before.field("Level"), after.field("Level"));
    if old != new {
        note_by(db, Some(by), &done, "Level changed", |()| {
            let text = format!("{} · {old} → {new}", after.title);
            before.changed(after).unwrap_or_default().saying(text)
        });
    }
    if new_password {
        note_by(db, Some(by), &done, "Password changed", |()| {
            after.title.clone()
        });
    }
    let mut same_level = after.clone();
    same_level.fields.retain(|(l, _)| l != "Level");
    if let Some(said) = before.changed(&same_level) {
        note_by(db, Some(by), &done, "Staff changed", |()| said);
    }
}

/// Username Entry → Remove.
#[tauri::command]
pub async fn users_remove(
    db: State<'_, Db>,
    session: State<'_, Session>,
    id: i64,
) -> AppResult<()> {
    let by = session.require()?;
    let said = look(&db, Thing::Staff(id)).gone();
    users::remove(&db, id, &by)?;
    users::record_said(&db.conn(), Some(&by), "Staff removed", &said)?;
    Ok(())
}

/// Activity log (8.1): one line for the logged-on staff when `out` succeeded. It never fails the command (the work
/// is already saved); a failure to write it only goes to the log file.
pub fn note<T, S: Into<Said>>(
    db: &Db,
    session: &Session,
    out: &AppResult<T>,
    action: &str,
    detail: impl FnOnce(&T) -> S,
) {
    note_by(db, session.user().as_ref(), out, action, detail);
}

/// [`note`] for something changed: only what is different from `before`, old → new. Saved with nothing different
/// writes nothing.
pub fn note_change<T>(
    db: &Db,
    session: &Session,
    out: &AppResult<T>,
    action: &str,
    before: &Look,
    thing: Thing,
) {
    if out.is_ok()
        && let Some(said) = before.changed(&look(db, thing))
    {
        note(db, session, out, action, |_| said);
    }
}

/// [`note_change`] for a known staff (a tablet's, 8.2).
pub fn note_change_by<T>(
    db: &Db,
    who: Option<&User>,
    out: &AppResult<T>,
    action: &str,
    before: &Look,
    thing: Thing,
) {
    if out.is_ok()
        && let Some(said) = before.changed(&look(db, thing))
    {
        note_by(db, who, out, action, |_| said);
    }
}

/// [`note`] for a known staff (a tablet's, 8.2).
pub fn note_by<T, S: Into<Said>>(
    db: &Db,
    who: Option<&User>,
    out: &AppResult<T>,
    action: &str,
    detail: impl FnOnce(&T) -> S,
) {
    let Ok(value) = out else { return };
    // Before taking the database: the text may read it too, and one lock can't be taken twice.
    let said: Said = detail(value).into();
    if let Err(e) = users::record_said(&db.conn(), who, action, &said) {
        log::warn!("activity not recorded: {e}");
    }
}

/// A customer typed on a sale and added with it (`before` = [`newest_customer`] before the sale).
pub fn note_new_customer<T>(db: &Db, who: Option<&User>, out: &AppResult<T>, before: i64) {
    let now = newest_customer(db);
    if now > before {
        note_by(db, who, out, "Customer added", |_| {
            let added = look(db, Thing::Party(Party::Customer, now));
            let text = format!("{} · with a sale", added.text());
            added.added().saying(text)
        });
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn count(db: &Db, action: &str) -> i64 {
        db.conn()
            .query_row(
                "SELECT COUNT(*) FROM activity WHERE action = ?1",
                [action],
                |r| r.get(0),
            )
            .unwrap()
    }

    #[test]
    fn a_staffs_new_level_and_password_have_their_own_lines_without_the_password() {
        let db = Db::in_memory().unwrap();
        let boss = users::tests::admin(&db);
        let ana = users::create(&db, &users::tests::input("ana", Level::Cashier)).unwrap();
        let before = look(&db, Thing::Staff(ana.id));
        let mut input = users::tests::input("ana", Level::Encoder);
        input.password = "secret99".into();
        input.confirm = "secret99".into();
        users::update(&db, ana.id, &input).unwrap();
        note_staff_changes(&db, &boss, &before, &look(&db, Thing::Staff(ana.id)), true);
        assert_eq!(count(&db, "Password changed"), 1);
        assert_eq!(count(&db, "Staff changed"), 0);
        let all: String = db
            .conn()
            .query_row(
                "SELECT group_concat(action || detail) FROM activity",
                [],
                |r| r.get(0),
            )
            .unwrap();
        assert!(all.contains("ana · cashier → encoder"), "{all}");
        assert!(!all.contains("secret99"));
    }

    #[test]
    fn a_text_that_reads_the_database_doesnt_freeze_the_program() {
        let db = Db::in_memory().unwrap();
        let boss = users::tests::admin(&db);
        let thing = Thing::Staff(boss.id);
        note_by(&db, Some(&boss), &AppResult::Ok(()), "Staff added", |()| {
            look(&db, thing).text()
        });
        assert_eq!(count(&db, "Staff added"), 1);
    }

    #[test]
    fn a_customer_added_by_a_sale_is_recorded_once() {
        let db = Db::in_memory().unwrap();
        let boss = users::tests::admin(&db);
        let before = newest_customer(&db);
        db.conn()
            .execute(
                "INSERT INTO customers (name, created_at) VALUES ('SAMPLE BUILDERS', 0)",
                [],
            )
            .unwrap();
        let out = AppResult::Ok(());
        note_new_customer(&db, Some(&boss), &out, before);
        note_new_customer(&db, Some(&boss), &out, newest_customer(&db));
        assert_eq!(count(&db, "Customer added"), 1);
    }

    #[test]
    fn note_records_only_what_succeeded_with_who_did_it() {
        let db = Db::in_memory().unwrap();
        let session = Session::default();
        session.set(Some(users::tests::admin(&db)));
        note(
            &db,
            &session,
            &Ok::<_, AppError>("T0001"),
            "Invoice deleted",
            |r| format!("INV REF NO {r}"),
        );
        note(
            &db,
            &session,
            &Err::<&str, _>(AppError::invalid("no")),
            "Invoice deleted",
            |r| r.to_string(),
        );
        assert_eq!(count(&db, "Invoice deleted"), 1);
        let (who, detail): (String, String) = db
            .conn()
            .query_row(
                "SELECT username, detail FROM activity WHERE action = 'Invoice deleted'",
                [],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .unwrap();
        assert_eq!(
            (who.as_str(), detail.as_str()),
            ("boss", "INV REF NO T0001")
        );
    }
}
