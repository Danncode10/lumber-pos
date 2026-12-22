//! Transaction → Stock Transfer - Delivery Item In (their "Display / Deliveries Entry - For Retail", INV TYPE
//! DELIVER) and Item Out ("Stock Transfer Qty-out", INV TYPE STK TRA): items in or out of stock with a reason, no
//! prices. REF. NO is given by the program (DLR / STK + number). Pure rules.

use crate::error::{AppError, AppResult};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Direction {
    In,
    Out,
}

impl Direction {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::In => "in",
            Self::Out => "out",
        }
    }

    pub fn parse(s: &str) -> Self {
        if s == "out" { Self::Out } else { Self::In }
    }

    /// Their INV TYPE.
    pub fn inv_type(self) -> &'static str {
        match self {
            Self::In => "DELIVER",
            Self::Out => "STK TRA",
        }
    }

    /// REF. NO, given by the program: DLR12 (in), STK12 (out).
    pub fn ref_no(self, id: i64) -> String {
        match self {
            Self::In => format!("DLR{id}"),
            Self::Out => format!("STK{id}"),
        }
    }

    /// Stock goes up (in) or down (out).
    pub fn signed(self, qty: f64) -> f64 {
        match self {
            Self::In => qty,
            Self::Out => -qty,
        }
    }

    /// The stock move reason (their STK-+ / STK--).
    pub fn reason(self) -> &'static str {
        match self {
            Self::In => "transfer_in",
            Self::Out => "transfer_out",
        }
    }
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TransferLine {
    pub product_id: i64,
    pub qty: f64,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TransferInput {
    pub direction: Direction,
    /// Date; `None` = now.
    #[serde(default)]
    pub at: Option<i64>,
    /// Inv. Ref. No. (optional, like theirs).
    #[serde(default)]
    pub inv_ref: String,
    #[serde(default)]
    pub reason: String,
    #[serde(default)]
    pub supplier: String,
    pub lines: Vec<TransferLine>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TransferHead {
    pub at: i64,
    pub inv_ref: String,
    pub reason: String,
    pub supplier: String,
}

pub const MAX_LINES: usize = 300;
pub const MAX_QTY: f64 = 1_000_000.0;
const EARLIEST_MS: i64 = 946_684_800_000;
const SLACK_MS: i64 = 60 * 60 * 1000;

fn tidy(raw: &str, max: usize, what: &str) -> AppResult<String> {
    let t = raw.split_whitespace().collect::<Vec<_>>().join(" ");
    if t.chars().count() > max {
        return Err(AppError::invalid(format!(
            "{what} must be at most {max} characters."
        )));
    }
    Ok(t)
}

/// A Qty: more than 0, at most a million, three decimals at most (kg, m).
pub fn check_qty(qty: f64) -> AppResult<f64> {
    if !qty.is_finite() || qty <= 0.0 || qty > MAX_QTY {
        return Err(AppError::invalid("Type a Qty more than 0."));
    }
    Ok((qty * 1000.0).round() / 1000.0)
}

/// Edit's Qty In and Qty Out boxes: exactly one of them has a number, and says which way the item goes.
pub fn check_in_out(qty_in: f64, qty_out: f64) -> AppResult<(Direction, f64)> {
    match (qty_in == 0.0, qty_out == 0.0) {
        (true, true) => Err(AppError::invalid("Type a Qty In or a Qty Out more than 0.")),
        (false, true) => Ok((Direction::In, check_qty(qty_in)?)),
        (true, false) => Ok((Direction::Out, check_qty(qty_out)?)),
        (false, false) => Err(AppError::invalid(
            "Type a Qty In or a Qty Out, not both: the other one stays 0.",
        )),
    }
}

/// Edit's Note on one item.
pub fn clean_note(note: &str) -> AppResult<String> {
    tidy(note, 200, "Note")
}

/// The header boxes (Date, Inv. Ref. No., Reason, Supplier), checked.
pub fn clean_head(
    at: Option<i64>,
    inv_ref: &str,
    reason: &str,
    supplier: &str,
    now_ms: i64,
) -> AppResult<TransferHead> {
    let at = at.unwrap_or(now_ms);
    if at < EARLIEST_MS || at > now_ms + SLACK_MS {
        return Err(AppError::invalid("The Date can't be in the future."));
    }
    Ok(TransferHead {
        at,
        inv_ref: tidy(inv_ref, 20, "Inv. Ref. No.")?,
        reason: tidy(reason, 200, "Reason")?,
        supplier: tidy(supplier, 120, "Supplier")?,
    })
}

/// Check SAVE ("Please Check your Entry" in theirs, a plain message per box in ours).
pub fn clean(input: &TransferInput, now_ms: i64) -> AppResult<TransferHead> {
    if input.lines.is_empty() {
        return Err(AppError::invalid(
            "Add the items first: click one in the list and type its Qty.",
        ));
    }
    if input.lines.len() > MAX_LINES {
        return Err(AppError::invalid(format!(
            "One transfer can have at most {MAX_LINES} items."
        )));
    }
    for l in &input.lines {
        check_qty(l.qty)?;
    }
    clean_head(
        input.at,
        &input.inv_ref,
        &input.reason,
        &input.supplier,
        now_ms,
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    const NOW: i64 = 1_790_000_000_000;

    fn input() -> TransferInput {
        TransferInput {
            direction: Direction::Out,
            at: None,
            inv_ref: " 17633 ".into(),
            reason: "REPACKED  to 1 kg".into(),
            supplier: String::new(),
            lines: vec![TransferLine {
                product_id: 1,
                qty: 2.0,
            }],
        }
    }

    #[test]
    fn ref_no_inv_type_and_sign_follow_the_direction() {
        assert_eq!(
            (Direction::In.ref_no(12), Direction::Out.ref_no(12)),
            ("DLR12".into(), "STK12".into())
        );
        assert_eq!(
            (Direction::In.inv_type(), Direction::Out.inv_type()),
            ("DELIVER", "STK TRA")
        );
        assert_eq!(
            (Direction::In.signed(2.0), Direction::Out.signed(2.0)),
            (2.0, -2.0)
        );
    }

    #[test]
    fn one_of_qty_in_and_qty_out_is_typed() {
        assert_eq!(check_in_out(5.0, 0.0).unwrap(), (Direction::In, 5.0));
        assert_eq!(check_in_out(0.0, 1.5).unwrap(), (Direction::Out, 1.5));
        let msg = |i, o| check_in_out(i, o).unwrap_err().user_message();
        assert_eq!(msg(0.0, 0.0), "Type a Qty In or a Qty Out more than 0.");
        assert!(msg(1.0, 1.0).contains("not both"));
        assert_eq!(msg(-1.0, 0.0), "Type a Qty more than 0.");
        assert_eq!(msg(0.0, f64::NAN), "Type a Qty more than 0.");
    }

    #[test]
    fn clean_tidies_the_boxes() {
        let h = clean(&input(), NOW).unwrap();
        assert_eq!(
            (h.at, h.inv_ref.as_str(), h.reason.as_str()),
            (NOW, "17633", "REPACKED to 1 kg")
        );
    }

    #[test]
    fn clean_refuses_no_items_bad_qty_or_future_date() {
        let msg = |i: TransferInput| clean(&i, NOW).unwrap_err().user_message();
        assert!(
            msg(TransferInput {
                lines: vec![],
                ..input()
            })
            .starts_with("Add the items first")
        );
        assert_eq!(
            msg(TransferInput {
                lines: vec![TransferLine {
                    product_id: 1,
                    qty: 0.0
                }],
                ..input()
            }),
            "Type a Qty more than 0."
        );
        assert_eq!(
            msg(TransferInput {
                at: Some(NOW + 2 * SLACK_MS),
                ..input()
            }),
            "The Date can't be in the future."
        );
        assert_eq!(check_qty(1.23456).unwrap(), 1.235);
    }
}
