//! Sale math: line totals, discount, VAT split, payment and change. Pure functions only;
//! the database layer feeds in prices from the products table (never from the screen).

use super::money::{Cents, MAX_CENTS, line_total, vat_breakdown};
use crate::error::{AppError, AppResult};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum DiscountKind {
    #[default]
    None,
    /// `value` is a whole percent, 1-100.
    Percent,
    /// `value` is in centavos.
    Amount,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Discount {
    pub kind: DiscountKind,
    pub value: i64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Serialize)]
pub enum PaymentMethod {
    Cash,
    GCash,
    Maya,
    Card,
    BankTransfer,
}

impl PaymentMethod {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Cash => "Cash",
            Self::GCash => "GCash",
            Self::Maya => "Maya",
            Self::Card => "Card",
            Self::BankTransfer => "BankTransfer",
        }
    }
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PaymentInput {
    pub method: PaymentMethod,
    /// Cash handed over. Ignored for non-cash payments (they are always exact).
    #[serde(default)]
    pub tendered_cents: Cents,
    /// GCash/Maya/card/bank reference number.
    #[serde(default)]
    pub reference: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Totals {
    pub subtotal_cents: Cents,
    pub discount_cents: Cents,
    pub total_cents: Cents,
    pub vatable_cents: Cents,
    pub vat_cents: Cents,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Settlement {
    pub tendered_cents: Cents,
    pub change_cents: Cents,
    pub reference: String,
}

/// Totals for priced lines `(unit price, qty)` after the discount.
pub fn totals(lines: &[(Cents, f64)], discount: Discount) -> AppResult<Totals> {
    let subtotal: Cents = lines.iter().map(|&(p, q)| line_total(p, q)).sum();
    if subtotal > MAX_CENTS {
        return Err(AppError::invalid(
            "This sale is too large. Split it into smaller sales.",
        ));
    }
    let discount_cents = match discount.kind {
        DiscountKind::None => 0,
        DiscountKind::Percent => {
            if !(1..=100).contains(&discount.value) {
                return Err(AppError::invalid("Discount percent must be 1 to 100."));
            }
            (subtotal * discount.value + 50) / 100
        }
        DiscountKind::Amount => {
            if discount.value < 0 || discount.value > subtotal {
                return Err(AppError::invalid(
                    "Discount can't be more than the subtotal.",
                ));
            }
            discount.value
        }
    };
    let total = subtotal - discount_cents;
    let (vatable_cents, vat_cents) = vat_breakdown(total);
    Ok(Totals {
        subtotal_cents: subtotal,
        discount_cents,
        total_cents: total,
        vatable_cents,
        vat_cents,
    })
}

/// Check the payment against the total and work out the change.
pub fn settle(total: Cents, payment: &PaymentInput) -> AppResult<Settlement> {
    let reference: String = payment.reference.trim().chars().take(60).collect();
    match payment.method {
        PaymentMethod::Cash => {
            if payment.tendered_cents < total {
                return Err(AppError::invalid("Cash received is less than the total."));
            }
            if payment.tendered_cents > MAX_CENTS {
                return Err(AppError::invalid("Check the cash received amount."));
            }
            Ok(Settlement {
                tendered_cents: payment.tendered_cents,
                change_cents: payment.tendered_cents - total,
                reference,
            })
        }
        PaymentMethod::GCash | PaymentMethod::Maya | PaymentMethod::BankTransfer
            if reference.is_empty() =>
        {
            Err(AppError::invalid(
                "Enter the reference number of the payment.",
            ))
        }
        _ => Ok(Settlement {
            tendered_cents: total,
            change_cents: 0,
            reference,
        }),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const NONE: Discount = Discount {
        kind: DiscountKind::None,
        value: 0,
    };

    #[test]
    fn totals_with_vat() {
        // 2 sacks cement ₱265 + 2.5 kg nails ₱85/kg
        let t = totals(&[(26_500, 2.0), (8_500, 2.5)], NONE).unwrap();
        assert_eq!(t.subtotal_cents, 74_250);
        assert_eq!(t.total_cents, 74_250);
        assert_eq!(t.vatable_cents + t.vat_cents, t.total_cents);
        assert_eq!(t.vat_cents, 7_955);
    }

    #[test]
    fn percent_and_amount_discounts() {
        let pct = totals(
            &[(10_000, 1.0)],
            Discount {
                kind: DiscountKind::Percent,
                value: 5,
            },
        )
        .unwrap();
        assert_eq!((pct.discount_cents, pct.total_cents), (500, 9_500));
        let amt = totals(
            &[(10_000, 1.0)],
            Discount {
                kind: DiscountKind::Amount,
                value: 2_000,
            },
        )
        .unwrap();
        assert_eq!(amt.total_cents, 8_000);
    }

    #[test]
    fn rejects_bad_discounts() {
        assert!(
            totals(
                &[(10_000, 1.0)],
                Discount {
                    kind: DiscountKind::Percent,
                    value: 101
                }
            )
            .is_err()
        );
        assert!(
            totals(
                &[(10_000, 1.0)],
                Discount {
                    kind: DiscountKind::Amount,
                    value: 10_001
                }
            )
            .is_err()
        );
        assert!(
            totals(
                &[(10_000, 1.0)],
                Discount {
                    kind: DiscountKind::Amount,
                    value: -1
                }
            )
            .is_err()
        );
    }

    #[test]
    fn cash_gives_change() {
        let p = PaymentInput {
            method: PaymentMethod::Cash,
            tendered_cents: 100_000,
            reference: String::new(),
        };
        assert_eq!(settle(74_250, &p).unwrap().change_cents, 25_750);
    }

    #[test]
    fn not_enough_cash_is_rejected() {
        let p = PaymentInput {
            method: PaymentMethod::Cash,
            tendered_cents: 50_000,
            reference: String::new(),
        };
        assert!(settle(74_250, &p).is_err());
    }

    #[test]
    fn e_wallets_need_a_reference_and_are_exact() {
        let mut p = PaymentInput {
            method: PaymentMethod::GCash,
            tendered_cents: 0,
            reference: "  ".into(),
        };
        assert!(settle(74_250, &p).is_err());
        p.reference = "1234 567 890".into();
        let s = settle(74_250, &p).unwrap();
        assert_eq!((s.tendered_cents, s.change_cents), (74_250, 0));
    }
}
