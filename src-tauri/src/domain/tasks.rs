//! SAMPLE feature: a task list. It shows the full pattern (domain → db → command → UI).
//! Delete it once the app has its own first feature (see docs/RULES.md "Removing the sample").

use crate::error::{AppError, AppResult};
use serde::Serialize;

pub const MAX_TITLE_CHARS: usize = 200;

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Task {
    pub id: i64,
    pub title: String,
    pub done: bool,
    pub created_at: i64,
}

/// Validate and normalise a task title typed by the user.
pub fn clean_title(raw: &str) -> AppResult<String> {
    let title = raw.split_whitespace().collect::<Vec<_>>().join(" ");
    if title.is_empty() {
        return Err(AppError::invalid("Type a task first."));
    }
    if title.chars().count() > MAX_TITLE_CHARS {
        return Err(AppError::invalid(format!(
            "Keep tasks under {MAX_TITLE_CHARS} characters."
        )));
    }
    Ok(title)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn trims_and_collapses_spaces() {
        assert_eq!(clean_title("  buy   filament \n").unwrap(), "buy filament");
    }

    #[test]
    fn rejects_empty() {
        assert!(matches!(clean_title("   "), Err(AppError::Invalid(_))));
    }

    #[test]
    fn counts_characters_not_bytes() {
        let ok = "é".repeat(MAX_TITLE_CHARS);
        assert!(clean_title(&ok).is_ok());
        assert!(clean_title(&format!("{ok}é")).is_err());
    }
}
