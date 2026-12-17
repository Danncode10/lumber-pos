//! Staff who may use the program (Setup → Employee, their Username Entry) and the activity log (8.1).

use super::{Db, now_ms};
use crate::domain::activity::Said;
use crate::domain::users::{Level, UserInput, validate};
use crate::error::{AppError, AppResult};
use argon2::Argon2;
use argon2::password_hash::{PasswordHash, PasswordHasher, PasswordVerifier, SaltString};
use rusqlite::{Connection, OptionalExtension, params};
use serde::Serialize;

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct User {
    pub id: i64,
    pub username: String,
    pub staff_name: String,
    pub level: Level,
}

const WRONG: &str = "Wrong Username or Password.";

/// Argon2 with its recommended settings; tests use the smallest ones (debug builds hash slowly).
fn hasher() -> Argon2<'static> {
    #[cfg(test)]
    {
        let params = argon2::Params::new(8, 1, 1, None).unwrap_or_default();
        Argon2::new(argon2::Algorithm::Argon2id, argon2::Version::V0x13, params)
    }
    #[cfg(not(test))]
    Argon2::default()
}

fn hash(password: &str) -> AppResult<String> {
    let salt = SaltString::generate(&mut rand_core::OsRng);
    hasher()
        .hash_password(password.as_bytes(), &salt)
        .map(|h| h.to_string())
        .map_err(|_| AppError::invalid("The password couldn't be saved. Try again."))
}

fn matches(stored: &str, password: &str) -> bool {
    PasswordHash::new(stored)
        .map(|h| hasher().verify_password(password.as_bytes(), &h).is_ok())
        .unwrap_or(false)
}

fn row(r: &rusqlite::Row<'_>) -> rusqlite::Result<(User, String)> {
    let level: String = r.get(3)?;
    Ok((
        User {
            id: r.get(0)?,
            username: r.get(1)?,
            staff_name: r.get(2)?,
            level: Level::parse(&level).unwrap_or(Level::Cashier),
        },
        r.get(4)?,
    ))
}

const COLS: &str = "id, username, staff_name, level, pass_hash";

/// No staff yet: the first start asks for the administrator.
pub fn needs_setup(db: &Db) -> AppResult<bool> {
    Ok(db.conn().query_row(
        "SELECT NOT EXISTS(SELECT 1 FROM users WHERE active = 1)",
        [],
        |r| r.get(0),
    )?)
}

/// Staff who may log on, by Username.
pub fn list(db: &Db) -> AppResult<Vec<User>> {
    let conn = db.conn();
    let mut stmt = conn.prepare(&format!(
        "SELECT {COLS} FROM users WHERE active = 1 ORDER BY username COLLATE NOCASE"
    ))?;
    let rows = stmt.query_map([], |r| row(r).map(|(u, _)| u))?;
    Ok(rows.collect::<Result<_, _>>()?)
}

fn active_admins(conn: &Connection) -> AppResult<i64> {
    Ok(conn.query_row(
        "SELECT COUNT(*) FROM users WHERE active = 1 AND level = 'admin'",
        [],
        |r| r.get(0),
    )?)
}

fn get(conn: &Connection, id: i64) -> AppResult<User> {
    conn.query_row(
        &format!("SELECT {COLS} FROM users WHERE id = ?1 AND active = 1"),
        [id],
        |r| row(r).map(|(u, _)| u),
    )
    .optional()?
    .ok_or_else(|| AppError::not_found("That staff was removed. Pick another."))
}

/// First start: the administrator. Refused once anyone can log on.
pub fn setup_admin(db: &Db, input: &UserInput) -> AppResult<User> {
    if !needs_setup(db)? {
        return Err(AppError::invalid(
            "The administrator is already set up: log on.",
        ));
    }
    let admin = UserInput {
        level: Level::Admin,
        ..input.clone()
    };
    let user = create(db, &admin)?;
    record(
        &db.conn(),
        Some(&user),
        "Administrator set up",
        &user.username,
    )?;
    Ok(user)
}

/// Username Entry → New → Save. A Username of a removed staff comes back with the new details.
pub fn create(db: &Db, input: &UserInput) -> AppResult<User> {
    let u = validate(input, true)?;
    let pass = hash(u.password.as_deref().unwrap_or_default())?;
    let conn = db.conn();
    let now = now_ms();
    let old: Option<(i64, bool)> = conn
        .query_row(
            "SELECT id, active FROM users WHERE username = ?1",
            [&u.username],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()?;
    let id = match old {
        Some((_, true)) => {
            return Err(AppError::invalid(format!(
                "Username {} is taken: pick another.",
                u.username
            )));
        }
        Some((id, false)) => {
            conn.execute(
                "UPDATE users SET username = ?1, staff_name = ?2, level = ?3, pass_hash = ?4, active = 1,
                        updated_at = ?5 WHERE id = ?6",
                params![u.username, u.staff_name, u.level.as_str(), pass, now, id],
            )?;
            id
        }
        None => {
            conn.execute(
                "INSERT INTO users (username, staff_name, level, pass_hash, created_at, updated_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?5)",
                params![u.username, u.staff_name, u.level.as_str(), pass, now],
            )?;
            conn.last_insert_rowid()
        }
    };
    get(&conn, id)
}

/// Username Entry → Edit → Update. Password boxes left empty keep the old password. The last admin stays admin.
pub fn update(db: &Db, id: i64, input: &UserInput) -> AppResult<User> {
    let u = validate(input, false)?;
    let pass = u.password.as_deref().map(hash).transpose()?;
    let mut conn = db.conn();
    let tx = conn.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
    let before = get(&tx, id)?;
    if before.level == Level::Admin && u.level != Level::Admin && active_admins(&tx)? <= 1 {
        return Err(AppError::invalid(
            "This is the only Admin: make another staff Admin first.",
        ));
    }
    let taken: bool = tx.query_row(
        "SELECT EXISTS(SELECT 1 FROM users WHERE username = ?1 AND id <> ?2)",
        params![u.username, id],
        |r| r.get(0),
    )?;
    if taken {
        return Err(AppError::invalid(format!(
            "Username {} is taken: pick another.",
            u.username
        )));
    }
    tx.execute(
        "UPDATE users SET username = ?1, staff_name = ?2, level = ?3,
                pass_hash = COALESCE(?4, pass_hash), updated_at = ?5 WHERE id = ?6",
        params![
            u.username,
            u.staff_name,
            u.level.as_str(),
            pass,
            now_ms(),
            id
        ],
    )?;
    let after = get(&tx, id)?;
    tx.commit()?;
    Ok(after)
}

/// Username Entry → Remove: the staff can't log on any more (the activity log keeps the name).
/// Nobody removes themself, and the last Admin stays.
pub fn remove(db: &Db, id: i64, by: &User) -> AppResult<()> {
    if id == by.id {
        return Err(AppError::invalid("You can't remove yourself."));
    }
    let mut conn = db.conn();
    let tx = conn.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
    let user = get(&tx, id)?;
    if user.level == Level::Admin && active_admins(&tx)? <= 1 {
        return Err(AppError::invalid("This is the only Admin: it stays."));
    }
    tx.execute(
        "UPDATE users SET active = 0, updated_at = ?1 WHERE id = ?2",
        params![now_ms(), id],
    )?;
    tx.commit()?;
    Ok(())
}

/// Log on: the user when Username and Password match (any case of the Username), else "Wrong Username or Password."
pub fn log_on(db: &Db, username: &str, password: &str) -> AppResult<User> {
    let found = db
        .conn()
        .query_row(
            &format!("SELECT {COLS} FROM users WHERE username = ?1 AND active = 1"),
            [username.trim()],
            row,
        )
        .optional()?;
    match found {
        Some((user, stored)) if matches(&stored, password) => Ok(user),
        _ => Err(AppError::invalid(WRONG)),
    }
}

/// One line in the activity log: who (the logged-on user, or nobody), what and details. Never a password.
pub fn record(conn: &Connection, who: Option<&User>, action: &str, detail: &str) -> AppResult<()> {
    record_said(conn, who, action, &Said::from(detail.to_string()))
}

/// [`record`] with what clicking the line shows.
pub fn record_said(
    conn: &Connection,
    who: Option<&User>,
    action: &str,
    said: &Said,
) -> AppResult<()> {
    let sheet = said
        .sheet
        .as_ref()
        .and_then(|s| serde_json::to_string(s).ok())
        .unwrap_or_default();
    conn.execute(
        "INSERT INTO activity (at, user_id, username, action, detail, sheet) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        params![
            now_ms(),
            who.map(|u| u.id),
            who.map_or("", |u| u.username.as_str()),
            action,
            said.text,
            sheet
        ],
    )?;
    Ok(())
}

/// The activity a tablet's log on writes; its detail is "<device> · <address>" (`lan::http`).
pub const TABLET_LOG_ON: &str = "Tablet log on";
/// Utility → Connected Devices shows at most this many earlier devices.
const MAX_DEVICE_USES: i64 = 100;

/// A device that has logged on, with the staff who used it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DeviceUse {
    pub name: String,
    pub address: String,
    pub username: String,
    pub staff_name: String,
    pub times: i64,
    pub first_ms: i64,
    pub last_ms: i64,
}

/// Every device that has logged on (one row per device, address and staff), the latest first, from the activity log.
pub fn device_history(db: &Db) -> AppResult<Vec<DeviceUse>> {
    let conn = db.conn();
    let mut stmt = conn.prepare(
        "SELECT a.detail, a.username, COALESCE(u.staff_name, ''), COUNT(*), MIN(a.at), MAX(a.at)
           FROM activity a LEFT JOIN users u ON u.id = a.user_id
          WHERE a.action = ?1
          GROUP BY a.detail, a.user_id
          ORDER BY MAX(a.at) DESC, MAX(a.id) DESC
          LIMIT ?2",
    )?;
    let rows = stmt.query_map(params![TABLET_LOG_ON, MAX_DEVICE_USES], |r| {
        let detail: String = r.get(0)?;
        let (name, address) = detail.rsplit_once(" · ").unwrap_or((&detail, ""));
        Ok(DeviceUse {
            name: name.to_string(),
            address: address.to_string(),
            username: r.get(1)?,
            staff_name: r.get(2)?,
            times: r.get(3)?,
            first_ms: r.get(4)?,
            last_ms: r.get(5)?,
        })
    })?;
    Ok(rows.collect::<Result<_, _>>()?)
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;

    pub(crate) fn input(username: &str, level: Level) -> UserInput {
        UserInput {
            username: username.into(),
            staff_name: format!("Sample {username}"),
            level,
            password: "1234".into(),
            confirm: "1234".into(),
        }
    }

    /// A store with its administrator, for tests.
    pub(crate) fn admin(db: &Db) -> User {
        setup_admin(db, &input("boss", Level::Admin)).unwrap()
    }

    #[test]
    fn first_start_sets_up_the_admin_once() {
        let db = Db::in_memory().unwrap();
        assert!(needs_setup(&db).unwrap());
        let a = setup_admin(&db, &input("boss", Level::Cashier)).unwrap();
        assert_eq!(a.level, Level::Admin, "the first user is always the admin");
        assert!(!needs_setup(&db).unwrap());
        assert!(setup_admin(&db, &input("other", Level::Admin)).is_err());
    }

    #[test]
    fn device_history_groups_each_device_and_staff_latest_first() {
        let db = Db::in_memory().unwrap();
        let boss = admin(&db);
        let ana = create(&db, &input("ana", Level::Cashier)).unwrap();
        assert!(device_history(&db).unwrap().is_empty());
        let tablet = "Android tablet · Chrome · 192.168.1.31";
        for (who, detail) in [
            (&ana, tablet),
            (&boss, "iPhone · Safari · 192.168.1.40"),
            (&ana, tablet),
            (&boss, tablet),
        ] {
            record(&db.conn(), Some(who), TABLET_LOG_ON, detail).unwrap();
        }
        record(&db.conn(), Some(&ana), "Log on", "").unwrap();
        let h = device_history(&db).unwrap();
        assert_eq!(h.len(), 3, "log ons on the PC aren't devices");
        assert_eq!(
            (h[0].name.as_str(), h[0].address.as_str(), h[0].times),
            ("Android tablet · Chrome", "192.168.1.31", 1)
        );
        assert_eq!(h[0].username, "boss");
        assert_eq!(
            (h[1].username.as_str(), h[1].staff_name.as_str(), h[1].times),
            ("ana", "Sample ana", 2)
        );
        assert_eq!(h[2].name, "iPhone · Safari");
    }

    #[test]
    fn log_on_checks_the_password_and_stores_only_a_hash() {
        let db = Db::in_memory().unwrap();
        admin(&db);
        let ana = create(&db, &input("ana", Level::Cashier)).unwrap();
        assert_eq!(
            log_on(&db, "ANA", "1234").unwrap(),
            ana,
            "any case of the Username"
        );
        assert_eq!(log_on(&db, "ana", "12345").unwrap_err().to_string(), WRONG);
        assert_eq!(
            log_on(&db, "nobody", "1234").unwrap_err().to_string(),
            WRONG
        );
        let stored: String = db
            .conn()
            .query_row("SELECT pass_hash FROM users WHERE id = ?1", [ana.id], |r| {
                r.get(0)
            })
            .unwrap();
        assert!(stored.starts_with("$argon2") && !stored.contains("1234"));
    }

    #[test]
    fn usernames_are_unique_and_a_removed_one_comes_back() {
        let db = Db::in_memory().unwrap();
        let boss = admin(&db);
        let ana = create(&db, &input("ana", Level::Cashier)).unwrap();
        assert!(create(&db, &input("Ana", Level::Encoder)).is_err());
        remove(&db, ana.id, &boss).unwrap();
        assert!(
            log_on(&db, "ana", "1234").is_err(),
            "removed staff can't log on"
        );
        let back = create(&db, &input("ana", Level::Encoder)).unwrap();
        assert_eq!((back.id, back.level), (ana.id, Level::Encoder));
    }

    #[test]
    fn update_keeps_the_password_when_left_empty_and_the_last_admin_stays() {
        let db = Db::in_memory().unwrap();
        let boss = admin(&db);
        let mut i = input("boss", Level::Cashier);
        assert!(
            update(&db, boss.id, &i).is_err(),
            "the only admin can't be made cashier"
        );
        assert!(
            remove(&db, boss.id, &boss).is_err(),
            "nobody removes themself"
        );
        i.level = Level::Admin;
        i.password.clear();
        i.confirm.clear();
        i.staff_name = "Sample Owner".into();
        let after = update(&db, boss.id, &i).unwrap();
        assert_eq!(after.staff_name, "Sample Owner");
        assert!(log_on(&db, "boss", "1234").is_ok(), "old password kept");
        let two = create(&db, &input("two", Level::Admin)).unwrap();
        remove(&db, boss.id, &two).unwrap();
        assert!(remove(&db, two.id, &boss).is_err(), "the last admin stays");
    }

    #[test]
    fn activity_names_who_did_it() {
        let db = Db::in_memory().unwrap();
        let boss = admin(&db);
        record(&db.conn(), Some(&boss), "Sale saved", "INV REF NO T0001").unwrap();
        let (who, what): (String, String) = db
            .conn()
            .query_row(
                "SELECT username, action FROM activity ORDER BY id DESC LIMIT 1",
                [],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .unwrap();
        assert_eq!((who.as_str(), what.as_str()), ("boss", "Sale saved"));
    }
}
