//! Catalog helpers: generated item codes and category names.
//!
//! A generated item code is a short prefix from the category plus the next free number:
//! "Lumber" → `LUM-0001`, "Plywood & Boards" → `PB-0001`, no category → `ITM-0001`.

use crate::error::{AppError, AppResult};

/// Categories a new store starts with. The owner can add more.
pub const DEFAULT_CATEGORIES: &[&str] = &[
    "Lumber",
    "Plywood & Boards",
    "Cement & Aggregates",
    "Steel & Rebar",
    "Nails & Fasteners",
    "Plumbing",
    "Electrical",
    "Paint",
    "Roofing",
    "Tools",
    "Others",
];

pub const MAX_CATEGORY_LEN: usize = 40;

/// Trim, squeeze spaces, and check the length of a category name.
pub fn clean_category(raw: &str) -> AppResult<String> {
    let name = raw.split_whitespace().collect::<Vec<_>>().join(" ");
    if name.is_empty() {
        return Err(AppError::invalid("Category is required."));
    }
    if name.chars().count() > MAX_CATEGORY_LEN {
        return Err(AppError::invalid(format!(
            "Category must be at most {MAX_CATEGORY_LEN} characters."
        )));
    }
    Ok(name)
}

/// The board-foot price is offered for this category only (`ProductForm`).
const LUMBER: &str = "Lumber";

/// Lumber can't be deleted or get another name (`new` = None: delete); its capitals may change.
pub fn check_category_change(old: &str, new: Option<&str>) -> AppResult<()> {
    if old.eq_ignore_ascii_case(LUMBER) && !new.is_some_and(|n| n.eq_ignore_ascii_case(LUMBER)) {
        return Err(AppError::invalid(
            "Lumber can't be renamed or deleted: the price by board foot needs it.",
        ));
    }
    Ok(())
}

/// Item code prefix for a category: one word → its first 3 letters, several words → their
/// initials (up to 3, skipping "and"). Only A–Z and 0–9, so the code always passes validation.
pub fn sku_prefix(category: &str) -> String {
    let words: Vec<String> = category
        .split(|c: char| !c.is_ascii_alphanumeric())
        .filter(|w| !w.is_empty() && !w.eq_ignore_ascii_case("and"))
        .map(str::to_ascii_uppercase)
        .collect();
    let prefix: String = match words.as_slice() {
        [] => String::new(),
        [one] => one.chars().take(3).collect(),
        many => many
            .iter()
            .filter_map(|w| w.chars().next())
            .take(3)
            .collect(),
    };
    if prefix.is_empty() {
        "ITM".to_string()
    } else {
        prefix
    }
}

/// The next free code `PREFIX-0001`, after the highest number already used with this prefix.
/// Codes that don't look like `PREFIX-<digits>` are ignored.
pub fn next_sku<'a>(prefix: &str, existing: impl IntoIterator<Item = &'a str>) -> String {
    let lead = format!("{prefix}-");
    let highest = existing
        .into_iter()
        .filter_map(|code| {
            let (head, rest) = code.split_at_checked(lead.len())?;
            if !head.eq_ignore_ascii_case(&lead)
                || rest.is_empty()
                || !rest.bytes().all(|b| b.is_ascii_digit())
            {
                return None;
            }
            rest.parse::<u64>().ok()
        })
        .max()
        .unwrap_or(0);
    format!("{lead}{:04}", highest.saturating_add(1))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn prefix_from_one_word_or_initials() {
        assert_eq!(sku_prefix("Lumber"), "LUM");
        assert_eq!(sku_prefix("Plywood & Boards"), "PB");
        assert_eq!(sku_prefix("Nails and Fasteners"), "NF");
        assert_eq!(sku_prefix("Paint"), "PAI");
        assert_eq!(sku_prefix("Hardware Tools Paint Misc"), "HTP");
        assert_eq!(sku_prefix("PVC"), "PVC");
    }

    #[test]
    fn prefix_falls_back_when_nothing_usable() {
        assert_eq!(sku_prefix(""), "ITM");
        assert_eq!(sku_prefix("  & "), "ITM");
        assert_eq!(sku_prefix("ÑÑ"), "ITM"); // only A–Z/0–9 go in a code
        assert_eq!(sku_prefix("Ñaño"), "AO");
    }

    #[test]
    fn next_number_after_the_highest() {
        assert_eq!(next_sku("LUM", []), "LUM-0001");
        assert_eq!(
            next_sku("LUM", ["LUM-0001", "lum-0007", "LUM-0003"]),
            "LUM-0008"
        );
        assert_eq!(next_sku("LUM", ["LUM-9999"]), "LUM-10000");
    }

    #[test]
    fn ignores_codes_that_do_not_match() {
        let codes = ["LUM-2X4", "LUMBER-0009", "PB-0005", "LUM-", "LU"];
        assert_eq!(next_sku("LUM", codes), "LUM-0001");
    }

    #[test]
    fn huge_numbers_do_not_overflow() {
        // Too big to be a real count: ignored. (Saving still refuses a duplicate code.)
        assert_eq!(next_sku("X", ["X-99999999999999999999999"]), "X-0001");
    }

    #[test]
    fn category_names_are_cleaned() {
        assert_eq!(
            clean_category("  Paint   & Coatings ").unwrap(),
            "Paint & Coatings"
        );
        assert!(clean_category("   ").is_err());
        assert!(clean_category(&"x".repeat(41)).is_err());
        assert_eq!(
            clean_category("Ñ".repeat(40).as_str())
                .unwrap()
                .chars()
                .count(),
            40
        );
    }
}
