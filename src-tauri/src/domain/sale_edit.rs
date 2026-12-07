//! Transaction → Edit/Delete Cust. Sales Entry (the old `edcntry1`): the rules for changing a saved
//! invoice. Unlike the old screen, stock always follows: a smaller Qty gives the difference back, a
//! deleted line or invoice gives all of it back.

use super::money::{Cents, MAX_CENTS, line_total};
use super::products::MAX_QTY;
use super::sale::{Discount, DiscountKind, Totals, spread_discount, totals_of};
use crate::error::{AppError, AppResult};

/// The amount of an edited line: S-Price × Qty less the line's own discount.
pub fn line_amount(
    qty: f64,
    price_cents: Cents,
    discount_cents: Cents,
    name: &str,
) -> AppResult<Cents> {
    if !qty.is_finite() || qty <= 0.0 || qty > MAX_QTY {
        return Err(AppError::invalid(format!(
            "Type a Qty above 0 for {name} (to take it off, use Delete Item)."
        )));
    }
    if !(0..=MAX_CENTS).contains(&price_cents) {
        return Err(AppError::invalid(format!("Type the S-Price of {name}.")));
    }
    let amount = line_total(price_cents, qty) - discount_cents;
    if amount < 0 {
        return Err(AppError::invalid(format!(
            "The discount on {name} is more than its new amount."
        )));
    }
    Ok(amount)
}

/// The invoice's totals after an edit, and each line's share of the invoice discount. The discount
/// stays the amount it was when saved; it can't become more than what is left.
pub fn retotal(
    amounts: &[Cents],
    discount_cents: Cents,
    with_vat: bool,
) -> AppResult<(Totals, Vec<Cents>)> {
    let subtotal: Cents = amounts.iter().sum();
    if discount_cents > subtotal {
        return Err(AppError::invalid(
            "The invoice discount is more than the items left. Delete the whole invoice (Delete All) and encode it again.",
        ));
    }
    let totals = totals_of(
        amounts,
        Discount {
            kind: if discount_cents > 0 {
                DiscountKind::Amount
            } else {
                DiscountKind::None
            },
            value: discount_cents,
        },
        with_vat,
    )?;
    Ok((totals, spread_discount(amounts, discount_cents)))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn line_amount_checks_qty_price_and_discount() {
        assert_eq!(line_amount(2.5, 8_500, 0, "nails").unwrap(), 21_250);
        assert_eq!(line_amount(2.0, 26_500, 3_000, "cement").unwrap(), 50_000);
        assert!(
            line_amount(0.0, 100, 0, "x")
                .unwrap_err()
                .user_message()
                .contains("Delete Item")
        );
        assert!(line_amount(f64::NAN, 100, 0, "x").is_err());
        assert!(line_amount(1.0, -1, 0, "x").is_err());
        assert!(
            line_amount(1.0, 100, 200, "x")
                .unwrap_err()
                .user_message()
                .contains("discount")
        );
    }

    #[test]
    fn retotal_keeps_the_discount_amount_and_spreads_it() {
        let (t, shares) = retotal(&[30_000, 10_000], 4_000, true).unwrap();
        assert_eq!(
            (t.subtotal_cents, t.discount_cents, t.total_cents),
            (40_000, 4_000, 36_000)
        );
        assert_eq!(t.vatable_cents + t.vat_cents, 36_000);
        assert_eq!(shares, vec![3_000, 1_000]);
        let (t, _) = retotal(&[10_000], 0, false).unwrap();
        assert_eq!((t.total_cents, t.vat_cents), (10_000, 0));
        assert!(retotal(&[1_000], 4_000, true).is_err());
    }
}
