//! Customers and suppliers as Setup → Customer / Supplier keep them (the old Customer's Entry and
//! Supplier's Entry): Company, Address, Contact no and, for customers, a Credit Limit. Pure rules.

use super::customers::{clean_name, is_walk_in};
use super::money::Cents;
use crate::error::{AppError, AppResult};
use serde::{Deserialize, Serialize};

/// Whose record: a customer (owes the store) or a supplier (the store owes them).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Party {
    Customer,
    Supplier,
}

impl Party {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Customer => "customer",
            Self::Supplier => "supplier",
        }
    }

    /// The table that holds them.
    pub fn table(self) -> &'static str {
        match self {
            Self::Customer => "customers",
            Self::Supplier => "suppliers",
        }
    }
}

pub const MAX_CODE: usize = 20;
pub const MAX_ADDRESS: usize = 120;
pub const MAX_CONTACT: usize = 60;
/// Biggest Credit Limit (₱1 billion).
pub const MAX_CREDIT_LIMIT: Cents = 100_000_000_000;

/// What the boxes of the entry screen hold. `id` None = Add New.
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PartyInput {
    pub id: Option<i64>,
    /// Their number in the list. Empty = the next number (a new one), or the one it has (Update).
    #[serde(default)]
    pub code: String,
    pub name: String,
    pub address: String,
    pub contact: String,
    #[serde(default)]
    pub credit_limit_cents: Cents,
}

fn squeeze(s: &str) -> String {
    s.split_whitespace().collect::<Vec<_>>().join(" ")
}

fn at_most(text: String, max: usize, what: &str) -> AppResult<String> {
    if text.chars().count() > max {
        return Err(AppError::invalid(format!(
            "{what} must be at most {max} characters."
        )));
    }
    Ok(text)
}

/// Check and tidy the boxes: Company required, spaces squeezed, lengths, the Credit Limit (customers only).
pub fn clean(party: Party, input: &PartyInput) -> AppResult<PartyInput> {
    let name = clean_name(&input.name)?;
    if name.is_empty() {
        return Err(AppError::invalid("Type the Company name."));
    }
    if party == Party::Customer && is_walk_in(&name) {
        return Err(AppError::invalid(
            "\"Cash / Walk-in\" is for sales without a customer; type the customer's name.",
        ));
    }
    let credit_limit_cents = match party {
        Party::Supplier => 0,
        Party::Customer if input.credit_limit_cents < 0 => {
            return Err(AppError::invalid("Credit Limit can't be below zero."));
        }
        Party::Customer if input.credit_limit_cents > MAX_CREDIT_LIMIT => {
            return Err(AppError::invalid("That Credit Limit is too big."));
        }
        Party::Customer => input.credit_limit_cents,
    };
    Ok(PartyInput {
        id: input.id,
        code: at_most(squeeze(&input.code), MAX_CODE, "Code")?,
        name,
        address: at_most(squeeze(&input.address), MAX_ADDRESS, "Address")?,
        contact: at_most(squeeze(&input.contact), MAX_CONTACT, "Contact no.")?,
        credit_limit_cents,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn input(name: &str) -> PartyInput {
        PartyInput {
            id: None,
            code: "  12 ".into(),
            name: name.into(),
            address: "  12   Test St. ".into(),
            contact: " 0917 ".into(),
            credit_limit_cents: 500_000,
        }
    }

    #[test]
    fn company_is_required_and_the_boxes_are_tidied() {
        let c = clean(Party::Customer, &input("  Sample   Builders ")).unwrap();
        assert_eq!(c.code, "12");
        assert_eq!(
            (
                c.name.as_str(),
                c.address.as_str(),
                c.contact.as_str(),
                c.credit_limit_cents
            ),
            ("Sample Builders", "12 Test St.", "0917", 500_000)
        );
        let err = clean(Party::Supplier, &input("  "))
            .unwrap_err()
            .user_message();
        assert_eq!(err, "Type the Company name.");
    }

    #[test]
    fn suppliers_have_no_credit_limit_and_walk_in_is_not_a_customer() {
        assert_eq!(
            clean(Party::Supplier, &input("Test Steel"))
                .unwrap()
                .credit_limit_cents,
            0
        );
        assert!(clean(Party::Customer, &input("cash / walk-in")).is_err());
        assert!(clean(Party::Supplier, &input("Cash / Walk-in")).is_ok());
    }

    #[test]
    fn credit_limit_and_lengths_are_checked() {
        let mut i = input("X");
        i.credit_limit_cents = -1;
        assert!(clean(Party::Customer, &i).is_err());
        i.credit_limit_cents = MAX_CREDIT_LIMIT + 1;
        assert!(clean(Party::Customer, &i).is_err());
        let mut long_code = input("X");
        long_code.code = "9".repeat(MAX_CODE + 1);
        assert!(clean(Party::Supplier, &long_code).is_err());
        let mut long = input("X");
        long.address = "a".repeat(MAX_ADDRESS + 1);
        assert!(clean(Party::Customer, &long).is_err());
    }
}
