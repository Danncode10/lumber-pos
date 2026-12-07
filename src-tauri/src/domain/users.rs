//! Log on (8.1): who may use the program and what each level may do.
//!
//! Levels follow their three menus: **admin** has everything (their full menu, Employee, the activity log,
//! Maintenance); **encoder** (tagalista) enters and edits the store's papers (their second menu); **cashier** rings
//! up sales and looks things up (their shortest menu: no edits, deletes, returns, banks or expense lists).

use crate::error::{AppError, AppResult};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Level {
    Cashier,
    Encoder,
    Admin,
}

impl Level {
    pub fn as_str(self) -> &'static str {
        match self {
            Level::Cashier => "cashier",
            Level::Encoder => "encoder",
            Level::Admin => "admin",
        }
    }

    pub fn parse(s: &str) -> AppResult<Self> {
        match s {
            "cashier" => Ok(Level::Cashier),
            "encoder" => Ok(Level::Encoder),
            "admin" => Ok(Level::Admin),
            _ => Err(AppError::invalid(
                "Pick the level: Admin, Encoder or Cashier.",
            )),
        }
    }
}

/// The shortest password allowed. Their old passwords were short; four keeps them usable.
pub const MIN_PASSWORD: usize = 4;
const MAX_TEXT: usize = 40;

/// Username Entry's boxes. `password` empty on Update = keep the old one.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UserInput {
    pub username: String,
    pub staff_name: String,
    pub level: Level,
    #[serde(default)]
    pub password: String,
    #[serde(default)]
    pub confirm: String,
}

/// Checked and tidied input: names trimmed, the password checked against Confirm Password.
#[derive(Debug, Clone, PartialEq)]
pub struct CleanUser {
    pub username: String,
    pub staff_name: String,
    pub level: Level,
    /// `None` = keep the old password (Update with the boxes left empty).
    pub password: Option<String>,
}

/// Their Username Entry's rules: Username and Staff Name required, Password typed twice the same.
pub fn validate(input: &UserInput, new: bool) -> AppResult<CleanUser> {
    let username = input.username.trim();
    let staff_name = input
        .staff_name
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ");
    if username.is_empty() {
        return Err(AppError::invalid("Type the Username."));
    }
    if username.chars().any(char::is_whitespace) {
        return Err(AppError::invalid("A Username has no spaces."));
    }
    if username.chars().count() > MAX_TEXT || staff_name.chars().count() > MAX_TEXT {
        return Err(AppError::invalid(format!(
            "Username and Staff Name are at most {MAX_TEXT} letters."
        )));
    }
    if staff_name.is_empty() {
        return Err(AppError::invalid("Type the Staff Name."));
    }
    let password = if input.password.is_empty() && input.confirm.is_empty() && !new {
        None
    } else {
        if input.password.chars().count() < MIN_PASSWORD {
            return Err(AppError::invalid(format!(
                "The Password needs at least {MIN_PASSWORD} letters or numbers."
            )));
        }
        if input.password.chars().count() > 128 {
            return Err(AppError::invalid("That Password is too long."));
        }
        if input.password != input.confirm {
            return Err(AppError::invalid(
                "Password and Confirm Password are not the same.",
            ));
        }
        Some(input.password.clone())
    };
    Ok(CleanUser {
        username: username.to_string(),
        staff_name,
        level: input.level,
        password,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn input(password: &str, confirm: &str) -> UserInput {
        UserInput {
            username: " ana ".into(),
            staff_name: "  Ana   Cruz ".into(),
            level: Level::Cashier,
            password: password.into(),
            confirm: confirm.into(),
        }
    }

    #[test]
    fn tidies_names_and_checks_the_password_twice() {
        let u = validate(&input("1234", "1234"), true).unwrap();
        assert_eq!(
            (u.username.as_str(), u.staff_name.as_str()),
            ("ana", "Ana Cruz")
        );
        assert_eq!(u.password.as_deref(), Some("1234"));
        assert!(validate(&input("1234", "1235"), true).is_err());
        assert!(validate(&input("123", "123"), true).is_err());
        assert!(
            validate(&input("", ""), true).is_err(),
            "a new user needs a password"
        );
        assert_eq!(
            validate(&input("", ""), false).unwrap().password,
            None,
            "Update keeps the old one"
        );
    }

    #[test]
    fn refuses_blank_or_spaced_usernames() {
        let mut i = input("1234", "1234");
        i.username = "ana cruz".into();
        assert!(validate(&i, true).is_err());
        i.username = "  ".into();
        assert!(validate(&i, true).is_err());
    }

    #[test]
    fn levels_order_and_round_trip() {
        assert!(Level::Admin > Level::Encoder && Level::Encoder > Level::Cashier);
        for l in [Level::Admin, Level::Encoder, Level::Cashier] {
            assert_eq!(Level::parse(l.as_str()).unwrap(), l);
        }
    }
}
