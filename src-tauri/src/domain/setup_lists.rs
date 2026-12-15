//! The small Setup lists (the old Bank Name Entry, Customer Bank Name Entry, Setup Location's Stante
//! Location and Expense Header): a name, and for banks the starting account / check number. Pure rules.

use super::products::clean_location;
use crate::error::{AppError, AppResult};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ListKind {
    /// Setup → Bank Name - Supplier (their `bank`): the store's banks, for cheques it writes.
    BankSupplier,
    /// Setup → Bank Name - Customer (their `bank1`): customers' banks, for cheques it receives.
    BankCustomer,
    /// Setup → Setup Location: Stante Location (their `prodloc`).
    Location,
    /// Setup → Expense Description (their Expense Header, `dxpns`).
    Expense,
}

impl ListKind {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::BankSupplier => "bank_supplier",
            Self::BankCustomer => "bank_customer",
            Self::Location => "location",
            Self::Expense => "expense",
        }
    }

    /// The name box's label, in the old screen's words.
    pub fn name_label(self) -> &'static str {
        match self {
            Self::BankSupplier | Self::BankCustomer => "Bank Name",
            Self::Location => "Stante Location",
            Self::Expense => "Description",
        }
    }

    pub fn has_number(self) -> bool {
        matches!(self, Self::BankSupplier | Self::BankCustomer)
    }
}

pub const MAX_NAME: usize = 60;
pub const MAX_NUMBER: usize = 30;

/// Check and tidy one entry: the name is required (spaces squeezed); the number only for banks.
pub fn clean(kind: ListKind, name: &str, number: &str) -> AppResult<(String, String)> {
    let name = name.split_whitespace().collect::<Vec<_>>().join(" ");
    let label = kind.name_label();
    if name.is_empty() {
        return Err(AppError::invalid(format!("Type the {label}.")));
    }
    if kind == ListKind::Location {
        // Spelled as on the items (FRONT003), so both always match.
        return Ok((clean_location(&name)?, String::new()));
    }
    if name.chars().count() > MAX_NAME {
        return Err(AppError::invalid(format!(
            "{label} must be at most {MAX_NAME} characters."
        )));
    }
    if !kind.has_number() {
        return Ok((name, String::new()));
    }
    let number = number.trim().to_string();
    if number.chars().count() > MAX_NUMBER
        || !number
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == ' ')
    {
        return Err(AppError::invalid(format!(
            "The starting number may have only digits, letters and dashes (at most {MAX_NUMBER})."
        )));
    }
    Ok((name, number))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_name_is_required_in_the_screens_words_and_tidied() {
        assert_eq!(
            clean(ListKind::Expense, "  BDO   LOAN ", "123").unwrap(),
            ("BDO LOAN".to_string(), String::new())
        );
        assert_eq!(
            clean(ListKind::Location, " ", "")
                .unwrap_err()
                .user_message(),
            "Type the Stante Location."
        );
        assert_eq!(
            clean(ListKind::BankSupplier, "", "")
                .unwrap_err()
                .user_message(),
            "Type the Bank Name."
        );
        assert!(clean(ListKind::Expense, &"x".repeat(MAX_NAME + 1), "").is_err());
        assert_eq!(
            clean(ListKind::Location, " front  003 ", "").unwrap().0,
            "FRONT 003"
        );
    }

    #[test]
    fn banks_keep_a_starting_number() {
        assert_eq!(
            clean(ListKind::BankCustomer, "Test Bank", " 0001234 ").unwrap(),
            ("Test Bank".to_string(), "0001234".to_string())
        );
        assert!(clean(ListKind::BankSupplier, "Test Bank", "12;34").is_err());
    }
}
