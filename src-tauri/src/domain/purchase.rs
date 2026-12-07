//! Transaction → Purchase Entry (the old Product Delivery Entry, `dlvntry`): the rules for a supplier's
//! delivery. Each line is Qty × Price (the Cost Price), with the Selling Price (Retail Price) and Freight
//! per unit; TOTAL DUE is what the supplier is owed, TOTAL FR the freight (kept apart, like theirs).

use super::invoice::InvType;
use super::money::{Cents, MAX_CENTS, line_total};
use super::products::MAX_QTY;
use crate::error::{AppError, AppResult};
use serde::Deserialize;

pub const DAY_MS: i64 = 86_400_000;
/// Longest TERMS accepted.
pub const MAX_TERMS_DAYS: i64 = 365;
/// Most lines on one delivery.
pub const MAX_LINES: usize = 300;
const EARLIEST_MS: i64 = 946_684_800_000;
const FUTURE_SLACK_MS: i64 = 60 * 60 * 1000;

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PurchaseLineInput {
    pub product_id: i64,
    pub qty: f64,
    /// Price in the Qty box: the Cost Price paid per unit.
    pub cost_cents: Cents,
    /// Selling Price: the item's Retail Price from now on.
    pub retail_cents: Cents,
    /// Freight per unit (0 = none).
    #[serde(default)]
    pub freight_cents: Cents,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PurchaseInput {
    pub lines: Vec<PurchaseLineInput>,
    /// INV REF NO: the supplier's invoice / delivery receipt number.
    pub inv_ref: String,
    pub inv_type: InvType,
    #[serde(default)]
    pub po_number: String,
    /// TERMS in days (CHARGE); the Due date is the Date plus these days.
    #[serde(default)]
    pub terms_days: i64,
    pub supplier: String,
    /// Date of the delivery; `None` = now.
    #[serde(default)]
    pub purchased_at: Option<i64>,
    #[serde(default)]
    pub encoded_by: String,
}

/// The delivery's details, checked.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CleanPurchase {
    pub inv_ref: String,
    pub inv_type: InvType,
    pub po_number: String,
    pub terms_days: i64,
    pub supplier: String,
    pub purchased_at: i64,
    pub due_at: i64,
    pub encoded_by: String,
}

fn tidy(raw: &str, max: usize, what: &str) -> AppResult<String> {
    let text = raw.split_whitespace().collect::<Vec<_>>().join(" ");
    if text.chars().count() > max {
        return Err(AppError::invalid(format!(
            "{what} must be at most {max} characters."
        )));
    }
    Ok(text)
}

/// Check the boxes like the old SAVE ("Empty Field Blank"), plus the date and terms.
pub fn clean(input: &PurchaseInput, now_ms: i64) -> AppResult<CleanPurchase> {
    if input.lines.is_empty() {
        return Err(AppError::invalid(
            "Add an item first: click it in the list and Accept its Qty.",
        ));
    }
    if input.lines.len() > MAX_LINES {
        return Err(AppError::invalid(format!(
            "A delivery can have at most {MAX_LINES} lines."
        )));
    }
    let inv_ref = tidy(&input.inv_ref, 20, "INV REF NO")?;
    if inv_ref.is_empty() {
        return Err(AppError::invalid(
            "Type the INV REF NO (the supplier's invoice or delivery receipt number).",
        ));
    }
    let supplier = tidy(&input.supplier, 120, "SUPPLIER")?;
    if supplier.is_empty() {
        return Err(AppError::invalid("Choose the SUPPLIER."));
    }
    let terms_days = match input.inv_type {
        InvType::Cash => 0,
        InvType::Charge if (1..=MAX_TERMS_DAYS).contains(&input.terms_days) => input.terms_days,
        InvType::Charge => {
            return Err(AppError::invalid(format!(
                "Type the TERMS of this CHARGE delivery: 1 to {MAX_TERMS_DAYS} Day(s)."
            )));
        }
    };
    let purchased_at = input.purchased_at.unwrap_or(now_ms);
    if purchased_at < EARLIEST_MS || purchased_at > now_ms + FUTURE_SLACK_MS {
        return Err(AppError::invalid(
            "The delivery date can't be in the future.",
        ));
    }
    Ok(CleanPurchase {
        inv_ref,
        inv_type: input.inv_type,
        po_number: tidy(&input.po_number, 30, "P. O. Number")?,
        terms_days,
        supplier,
        purchased_at,
        due_at: purchased_at + terms_days * DAY_MS,
        encoded_by: tidy(&input.encoded_by, 40, "Encode by")?,
    })
}

/// (amount, freight) of one line: Qty × Price and Qty × Freight.
pub fn line(l: &PurchaseLineInput, name: &str) -> AppResult<(Cents, Cents)> {
    if !l.qty.is_finite() || l.qty <= 0.0 || l.qty > MAX_QTY {
        return Err(AppError::invalid(format!("Type a Qty above 0 for {name}.")));
    }
    for (v, what) in [
        (l.cost_cents, "Price"),
        (l.retail_cents, "Selling Price"),
        (l.freight_cents, "Freight"),
    ] {
        if !(0..=MAX_CENTS).contains(&v) {
            return Err(AppError::invalid(format!(
                "The {what} of {name} is not a valid amount."
            )));
        }
    }
    Ok((
        line_total(l.cost_cents, l.qty),
        line_total(l.freight_cents, l.qty),
    ))
}

/// TOTAL DUE and TOTAL FR of the lines' (amount, freight).
pub fn totals(lines: &[(Cents, Cents)]) -> AppResult<(Cents, Cents)> {
    let due: Cents = lines.iter().map(|l| l.0).sum();
    let fr: Cents = lines.iter().map(|l| l.1).sum();
    if due > MAX_CENTS || fr > MAX_CENTS {
        return Err(AppError::invalid(
            "This delivery is too large. Split it into two.",
        ));
    }
    Ok((due, fr))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn input() -> PurchaseInput {
        PurchaseInput {
            lines: vec![PurchaseLineInput {
                product_id: 1,
                qty: 10.0,
                cost_cents: 24_000,
                retail_cents: 26_500,
                freight_cents: 500,
            }],
            inv_ref: " DR-1001 ".into(),
            inv_type: InvType::Charge,
            po_number: String::new(),
            terms_days: 30,
            supplier: "Test Steel".into(),
            purchased_at: Some(1_765_000_000_000),
            encoded_by: String::new(),
        }
    }

    #[test]
    fn clean_sets_the_due_date_from_the_terms() {
        let c = clean(&input(), 1_766_000_000_000).unwrap();
        assert_eq!((c.inv_ref.as_str(), c.terms_days), ("DR-1001", 30));
        assert_eq!(c.due_at, 1_765_000_000_000 + 30 * DAY_MS);
        let mut cash = input();
        cash.inv_type = InvType::Cash;
        let c = clean(&cash, 1_766_000_000_000).unwrap();
        assert_eq!((c.terms_days, c.due_at), (0, c.purchased_at));
    }

    #[test]
    fn clean_refuses_blank_boxes_terms_and_future_dates() {
        let now = 1_766_000_000_000;
        let mut i = input();
        i.inv_ref = " ".into();
        assert!(
            clean(&i, now)
                .unwrap_err()
                .user_message()
                .contains("INV REF NO")
        );
        let mut i = input();
        i.supplier = String::new();
        assert_eq!(
            clean(&i, now).unwrap_err().user_message(),
            "Choose the SUPPLIER."
        );
        let mut i = input();
        i.terms_days = 0;
        assert!(clean(&i, now).unwrap_err().user_message().contains("TERMS"));
        let mut i = input();
        i.purchased_at = Some(now + 2 * DAY_MS);
        assert!(clean(&i, now).is_err());
        let mut i = input();
        i.lines.clear();
        assert!(clean(&i, now).is_err());
    }

    #[test]
    fn line_and_totals() {
        let l = &input().lines[0];
        assert_eq!(line(l, "cement").unwrap(), (240_000, 5_000));
        let mut bad = l.clone();
        bad.qty = 0.0;
        assert!(line(&bad, "cement").is_err());
        bad = l.clone();
        bad.retail_cents = -1;
        assert!(
            line(&bad, "cement")
                .unwrap_err()
                .user_message()
                .contains("Selling Price")
        );
        assert_eq!(
            totals(&[(240_000, 5_000), (10_000, 0)]).unwrap(),
            (250_000, 5_000)
        );
        assert!(totals(&[(MAX_CENTS, 0), (1, 0)]).is_err());
    }
}
