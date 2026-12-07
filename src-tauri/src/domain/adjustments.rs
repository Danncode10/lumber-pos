//! Transaction → Payment Adjustment ▸ Customer / Supplier (the old `adjpyc1/2`, `adjpys1/2`): an amount added to
//! what a customer / supplier owes (Adjustment +, their "Interest Amount") or taken off (Adjustment -, "Adjust
//! Payment less Amount"), with its own Inv No. and Description. Pure rules.

use super::money::{Cents, MAX_CENTS};
use super::parties::Party;
use crate::error::{AppError, AppResult};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum AdjKind {
    /// Adjustment +: owed more.
    Plus,
    /// Adjustment - (Less): owed less.
    Minus,
}

impl AdjKind {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Plus => "plus",
            Self::Minus => "minus",
        }
    }

    pub fn parse(s: &str) -> Self {
        if s == "minus" {
            Self::Minus
        } else {
            Self::Plus
        }
    }

    /// What it does to the balance: +amount or -amount.
    pub fn signed(self, amount: Cents) -> Cents {
        match self {
            Self::Plus => amount,
            Self::Minus => -amount,
        }
    }
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AdjustmentInput {
    pub party: Party,
    pub party_id: i64,
    pub kind: AdjKind,
    /// Date; `None` = now.
    #[serde(default)]
    pub at: Option<i64>,
    /// Inv No.
    pub ref_no: String,
    #[serde(default)]
    pub description: String,
    pub amount_cents: Cents,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CleanAdjustment {
    pub at: i64,
    pub ref_no: String,
    pub description: String,
}

const EARLIEST_MS: i64 = 946_684_800_000;
const SLACK_MS: i64 = 60 * 60 * 1000;

fn tidy(raw: &str) -> String {
    raw.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// Check the boxes like their Save ("Please Check your Entry"), each with its own message.
pub fn clean(input: &AdjustmentInput, now_ms: i64) -> AppResult<CleanAdjustment> {
    let ref_no = tidy(&input.ref_no);
    if ref_no.is_empty() {
        return Err(AppError::invalid("Type the Inv No."));
    }
    if ref_no.chars().count() > 20 {
        return Err(AppError::invalid("Inv No. must be at most 20 characters."));
    }
    let description = tidy(&input.description);
    if description.chars().count() > 120 {
        return Err(AppError::invalid(
            "Description must be at most 120 characters.",
        ));
    }
    if !(1..=MAX_CENTS).contains(&input.amount_cents) {
        return Err(AppError::invalid("Type the Amount."));
    }
    let at = input.at.unwrap_or(now_ms);
    if at < EARLIEST_MS || at > now_ms + SLACK_MS {
        return Err(AppError::invalid("The Date can't be in the future."));
    }
    Ok(CleanAdjustment {
        at,
        ref_no,
        description,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    const NOW: i64 = 1_790_000_000_000;

    fn input() -> AdjustmentInput {
        AdjustmentInput {
            party: Party::Customer,
            party_id: 1,
            kind: AdjKind::Plus,
            at: None,
            ref_no: "  INT  001 ".into(),
            description: "Interest  Nov".into(),
            amount_cents: 15_000,
        }
    }

    #[test]
    fn clean_tidies_and_dates_now() {
        let c = clean(&input(), NOW).unwrap();
        assert_eq!(
            (c.at, c.ref_no.as_str(), c.description.as_str()),
            (NOW, "INT 001", "Interest Nov")
        );
    }

    #[test]
    fn clean_refuses_blank_ref_no_amount_or_future_date() {
        let msg = |i: AdjustmentInput| clean(&i, NOW).unwrap_err().user_message();
        assert_eq!(
            msg(AdjustmentInput {
                ref_no: " ".into(),
                ..input()
            }),
            "Type the Inv No."
        );
        assert_eq!(
            msg(AdjustmentInput {
                amount_cents: 0,
                ..input()
            }),
            "Type the Amount."
        );
        assert_eq!(
            msg(AdjustmentInput {
                at: Some(NOW + 2 * SLACK_MS),
                ..input()
            }),
            "The Date can't be in the future."
        );
        assert!(
            msg(AdjustmentInput {
                ref_no: "x".repeat(21),
                ..input()
            })
            .contains("at most 20")
        );
    }

    #[test]
    fn plus_adds_and_minus_takes_off() {
        assert_eq!(AdjKind::Plus.signed(500), 500);
        assert_eq!(AdjKind::Minus.signed(500), -500);
        assert_eq!(AdjKind::parse("minus"), AdjKind::Minus);
    }
}
