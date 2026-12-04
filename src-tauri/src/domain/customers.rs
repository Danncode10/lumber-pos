//! Customer name rules: trimming, squeezing spaces, length check, and recognizing walk-in.
//! Pure functions; no database or UI.

use crate::error::{AppError, AppResult};

pub const WALK_IN: &str = "Cash / Walk-in";
pub const MAX_NAME_LEN: usize = 80;

/// Trim and squeeze spaces in a customer name, checking the length.
/// An empty string is allowed (counter sales and walk-in).
pub fn clean_name(raw: &str) -> AppResult<String> {
    let name = raw.split_whitespace().collect::<Vec<_>>().join(" ");
    if name.chars().count() > MAX_NAME_LEN {
        return Err(AppError::invalid(format!(
            "Customer name must be at most {MAX_NAME_LEN} characters."
        )));
    }
    Ok(name)
}

/// True when the name is blank or "Cash / Walk-in" (any case, spaces squeezed).
/// Walk-in sales are never added to the customers list.
pub fn is_walk_in(raw: &str) -> bool {
    let squeezed = raw.split_whitespace().collect::<Vec<_>>().join(" ");
    squeezed.is_empty() || squeezed.eq_ignore_ascii_case(WALK_IN)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn clean_name_trims_and_squeezes_spaces() {
        assert_eq!(
            clean_name("  Juan   Dela   Cruz ").unwrap(),
            "Juan Dela Cruz"
        );
        assert_eq!(clean_name("   ").unwrap(), "");
    }

    #[test]
    fn clean_name_checks_length_by_characters() {
        assert_eq!(
            clean_name(&"Ñ".repeat(MAX_NAME_LEN))
                .unwrap()
                .chars()
                .count(),
            MAX_NAME_LEN
        );
        assert!(clean_name(&"x".repeat(MAX_NAME_LEN + 1)).is_err());
    }

    #[test]
    fn walk_in_matches_blank_and_case_variants() {
        assert!(is_walk_in(""));
        assert!(is_walk_in("   "));
        assert!(is_walk_in("Cash / Walk-in"));
        assert!(is_walk_in("  cash  /  walk-in "));
        assert!(is_walk_in("CASH / WALK-IN"));
        assert!(!is_walk_in("Juan Dela Cruz"));
        assert!(!is_walk_in("Cashier Sample"));
    }
}
