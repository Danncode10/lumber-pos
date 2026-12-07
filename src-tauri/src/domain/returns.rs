//! Transaction → Sales Return / Purchase Return (their `sreturn` SRTRN, `prreturn` PRTRN): items of one saved
//! invoice (or delivery) come back with a Qty and a Price; the amount comes off what is owed. Pure rules, shared by
//! both.

use super::money::{Cents, MAX_CENTS};
use crate::error::{AppError, AppResult};
use serde::Deserialize;

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReturnLine {
    /// The invoice's (or delivery's) line.
    pub item_id: i64,
    pub qty: f64,
    pub price_cents: Cents,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReturnInput {
    /// The sale (Sales Return) or purchase (Purchase Return).
    pub invoice_id: i64,
    /// Date; `None` = now.
    #[serde(default)]
    pub at: Option<i64>,
    #[serde(default)]
    pub reason: String,
    pub lines: Vec<ReturnLine>,
}

pub const MAX_LINES: usize = 300;
const MAX_QTY: f64 = 1_000_000.0;
const SLACK_MS: i64 = 60 * 60 * 1000;

/// REF. NO, given by the program: SRT12 (sales return), PRT12 (purchase return).
pub fn ref_no(prefix: &str, id: i64) -> String {
    format!("{prefix}{id}")
}

/// One line's Qty and amount (Qty × Price, to the centavo).
pub fn line(qty: f64, price_cents: Cents) -> AppResult<(f64, Cents)> {
    if !qty.is_finite() || qty <= 0.0 || qty > MAX_QTY {
        return Err(AppError::invalid("Type a Qty more than 0."));
    }
    if !(0..=MAX_CENTS).contains(&price_cents) {
        return Err(AppError::invalid("Type a Price of 0 or more."));
    }
    let qty = (qty * 1000.0).round() / 1000.0;
    #[allow(clippy::cast_precision_loss, clippy::cast_possible_truncation)]
    let amount = (qty * price_cents as f64).round() as Cents;
    Ok((qty, amount))
}

/// What can still come back of a line: sold (or delivered) less already returned.
pub fn room(sold: f64, returned: f64) -> f64 {
    ((sold - returned) * 1000.0).round() / 1000.0
}

/// Date (not before the invoice, not in the future) and Reason, checked; at least one item.
pub fn clean(input: &ReturnInput, invoice_at: i64, now_ms: i64) -> AppResult<(i64, String)> {
    if input.lines.is_empty() {
        return Err(AppError::invalid(
            "Pick the items coming back first: click one in the invoice's list.",
        ));
    }
    if input.lines.len() > MAX_LINES {
        return Err(AppError::invalid(format!(
            "One return can have at most {MAX_LINES} items."
        )));
    }
    let at = check_date(input.at.unwrap_or(now_ms), invoice_at, now_ms)?;
    let reason = input
        .reason
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ");
    if reason.chars().count() > 200 {
        return Err(AppError::invalid("Reason must be at most 200 characters."));
    }
    Ok((at, reason))
}

/// A return's Date: on or after the invoice's day, not in the future.
pub fn check_date(at: i64, invoice_at: i64, now_ms: i64) -> AppResult<i64> {
    if at > now_ms + SLACK_MS {
        return Err(AppError::invalid("The Date can't be in the future."));
    }
    if at < invoice_at - 86_400_000 {
        return Err(AppError::invalid(
            "The Date can't be before the invoice's date.",
        ));
    }
    Ok(at)
}

#[cfg(test)]
mod tests {
    use super::*;

    const NOW: i64 = 1_790_000_000_000;

    #[test]
    fn line_amount_and_room() {
        assert_eq!(line(2.0, 26_500).unwrap(), (2.0, 53_000));
        assert_eq!(line(0.3333, 10_000).unwrap(), (0.333, 3_330));
        assert!(line(0.0, 100).is_err());
        assert!(line(1.0, -1).is_err());
        assert_eq!(room(5.0, 1.5), 3.5);
        assert_eq!(ref_no("SRT", 4), "SRT4");
    }

    #[test]
    fn clean_needs_items_and_a_sane_date() {
        let input = ReturnInput {
            invoice_id: 1,
            at: None,
            reason: " wrong  size ".into(),
            lines: vec![ReturnLine {
                item_id: 1,
                qty: 1.0,
                price_cents: 100,
            }],
        };
        assert_eq!(
            clean(&input, NOW - 1000, NOW).unwrap(),
            (NOW, "wrong size".into())
        );
        let none = ReturnInput {
            lines: vec![],
            ..input.clone()
        };
        assert!(
            clean(&none, NOW, NOW)
                .unwrap_err()
                .user_message()
                .starts_with("Pick the items")
        );
        assert!(
            check_date(NOW - 3 * 86_400_000, NOW, NOW)
                .unwrap_err()
                .user_message()
                .contains("before the invoice")
        );
        assert!(
            check_date(NOW + 2 * SLACK_MS, NOW, NOW)
                .unwrap_err()
                .user_message()
                .contains("future")
        );
    }
}
