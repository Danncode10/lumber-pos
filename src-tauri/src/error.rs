//! One error type for the whole backend.
//!
//! Commands return `AppResult<T>`. The UI receives `{ kind, message }`:
//! `message` is safe to show to a user, the technical detail goes to the log
//! file so a client can send it when they report a problem.

use serde::ser::SerializeStruct;
use serde::{Serialize, Serializer};

pub type AppResult<T> = Result<T, AppError>;

#[derive(Debug, thiserror::Error)]
pub enum AppError {
    /// Bad input from the user. The message is shown as-is.
    #[error("{0}")]
    Invalid(String),

    /// Something the user asked for doesn't exist (any more).
    #[error("{0}")]
    NotFound(String),

    /// Nobody is logged on (8.1): the screen shows the Log on window.
    #[error("log on first")]
    LoggedOff,

    /// The logged-on staff's level may not do this (8.1). The message names the level needed.
    #[error("{0}")]
    Denied(String),

    #[error("database error: {0}")]
    Db(#[from] rusqlite::Error),

    #[error("file error: {0}")]
    Io(#[from] std::io::Error),

    #[error("app error: {0}")]
    Tauri(#[from] tauri::Error),
}

impl AppError {
    pub fn invalid(msg: impl Into<String>) -> Self {
        Self::Invalid(msg.into())
    }

    pub fn not_found(msg: impl Into<String>) -> Self {
        Self::NotFound(msg.into())
    }

    /// Stable identifier the frontend can switch on.
    pub fn kind(&self) -> &'static str {
        match self {
            Self::Invalid(_) => "invalid",
            Self::NotFound(_) => "not_found",
            Self::LoggedOff => "logged_off",
            Self::Denied(_) => "denied",
            Self::Db(_) => "db",
            Self::Io(_) => "io",
            Self::Tauri(_) => "internal",
        }
    }

    /// Text for the user. Internal errors never leak paths, SQL or stack details.
    pub fn user_message(&self) -> String {
        match self {
            Self::Invalid(m) | Self::NotFound(m) | Self::Denied(m) => m.clone(),
            Self::LoggedOff => "Log on first.".into(),
            Self::Db(_) | Self::Io(_) => {
                "Your data couldn't be saved or read. Try again; if it keeps happening, \
                 send the log file from Settings → About."
                    .into()
            }
            Self::Tauri(_) => "Something went wrong inside the app. Please restart it.".into(),
        }
    }
}

impl Serialize for AppError {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        // Every error that reaches the UI is logged once, with full detail.
        match self {
            Self::Invalid(_) | Self::NotFound(_) | Self::LoggedOff | Self::Denied(_) => {
                log::info!("{self}")
            }
            _ => log::error!("{self}"),
        }
        let mut s = serializer.serialize_struct("AppError", 2)?;
        s.serialize_field("kind", self.kind())?;
        s.serialize_field("message", &self.user_message())?;
        s.end()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn invalid_errors_show_their_message() {
        let json = serde_json::to_value(AppError::invalid("Title is required")).unwrap();
        assert_eq!(json["kind"], "invalid");
        assert_eq!(json["message"], "Title is required");
    }

    #[test]
    fn internal_errors_hide_details() {
        let err = AppError::from(rusqlite::Error::InvalidQuery);
        let json = serde_json::to_value(&err).unwrap();
        assert_eq!(json["kind"], "db");
        let msg = json["message"].as_str().unwrap();
        assert!(
            !msg.to_lowercase().contains("query"),
            "leaked detail: {msg}"
        );
    }
}
