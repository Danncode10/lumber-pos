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
    /// CHARGE invoice: nothing paid now; the customer owes the total.
    Charge,
    /// MariBank transfer (owner's Mode of Payment list, 2026-12-07).
    MariBank,
    /// A cheque; its number is the reference.
    Cheque,
}

impl PaymentMethod {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Cash => "Cash",
            Self::GCash => "GCash",
            Self::Maya => "Maya",
            Self::Card => "Card",
            Self::BankTransfer => "BankTransfer",
            Self::Charge => "Charge",
            Self::MariBank => "MariBank",
            Self::Cheque => "Cheque",
        }
    }

    /// How staff call a stored `payment_method` ("BankTransfer" → "Bank transfer"); unknown text as it is.
    pub fn label_of(stored: &str) -> &str {
        match stored {
            "BankTransfer" => "Bank transfer",
            other => other,
        }
    }

    /// Paid with a transfer or a cheque: the payment's reference (or cheque) number is required.
    pub fn needs_reference(self) -> bool {
        matches!(
            self,
            Self::GCash | Self::Maya | Self::BankTransfer | Self::MariBank | Self::Cheque
        )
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
    /// False for a sale the cashier rang up without VAT: prices had the 12% taken out,
    /// and VATable/VAT are 0 (the slip shows it as a non-VAT sale).
    pub with_vat: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Settlement {
    pub tendered_cents: Cents,
    pub change_cents: Cents,
    pub reference: String,
}

/// The unit price charged. Shelf prices include 12% VAT; a sale without VAT charges the
/// VATable part only (₱112.00 → ₱100.00), using the one VAT formula.
pub fn unit_price(shelf_price: Cents, with_vat: bool) -> Cents {
    if with_vat {
        shelf_price
    } else {
        vat_breakdown(shelf_price).0
    }
}

/// Totals for charged lines `(unit price, qty)` after the discount. With VAT the total is
/// split into VATable + VAT; without, both are 0.
pub fn totals(lines: &[(Cents, f64)], discount: Discount, with_vat: bool) -> AppResult<Totals> {
    let amounts: Vec<Cents> = lines.iter().map(|&(p, q)| line_total(p, q)).collect();
    totals_of(&amounts, discount, with_vat)
}

/// Totals for line amounts already charged (after any line discount), then the sale's discount.
pub fn totals_of(amounts: &[Cents], discount: Discount, with_vat: bool) -> AppResult<Totals> {
    let subtotal: Cents = amounts.iter().sum();
    if subtotal > MAX_CENTS {
        return Err(AppError::invalid(
            "This sale is too large. Split it into smaller sales.",
        ));
    }
    let discount_cents = discount_of(
        subtotal,
        discount,
        "Discount can't be more than the subtotal.",
    )?;
    let total = subtotal - discount_cents;
    let (vatable_cents, vat_cents) = if with_vat {
        vat_breakdown(total)
    } else {
        (0, 0)
    };
    Ok(Totals {
        subtotal_cents: subtotal,
        discount_cents,
        total_cents: total,
        vatable_cents,
        vat_cents,
        with_vat,
    })
}

/// A discount on the whole sale that brings the total below what the stock cost (`cost_cents`, the
/// lines' Unit Price × Qty) needs `below_cost_ok`, given only after the encoder confirmed it.
pub fn check_sale_discount(
    totals: &Totals,
    cost_cents: Cents,
    below_cost_ok: bool,
) -> AppResult<()> {
    if totals.discount_cents > 0 && totals.total_cents < cost_cents && !below_cost_ok {
        return Err(AppError::invalid(
            "With this discount the invoice is sold below its Unit Price (cost). Open the discount and tick the box to confirm it.",
        ));
    }
    Ok(())
}

/// Share a discount on the whole sale across its line amounts, in proportion to each line, so the
/// shares add up to the discount exactly (largest remainder; a tie goes to the earlier line).
/// No share is ever more than its line. Used for each line's Cash / Credit / profit and the reports.
pub fn spread_discount(amounts: &[Cents], discount: Cents) -> Vec<Cents> {
    let total: Cents = amounts.iter().map(|a| (*a).max(0)).sum();
    if discount <= 0 || total <= 0 {
        return vec![0; amounts.len()];
    }
    let discount = discount.min(total);
    let (total, whole) = (i128::from(total), i128::from(discount));
    let mut shares = Vec::with_capacity(amounts.len());
    let mut remainders = Vec::with_capacity(amounts.len());
    for (i, &a) in amounts.iter().enumerate() {
        let part = i128::from(a.max(0)) * whole;
        shares.push(Cents::try_from(part / total).unwrap_or(0));
        remainders.push((part % total, i));
    }
    let left = discount - shares.iter().sum::<Cents>();
    remainders.sort_by(|a, b| b.0.cmp(&a.0).then(a.1.cmp(&b.1)));
    for &(_, i) in remainders.iter().take(usize::try_from(left).unwrap_or(0)) {
        if let Some(s) = shares.get_mut(i) {
            *s += 1;
        }
    }
    shares
}

/// Centavos taken off `amount` by a discount (percent rounded to the centavo).
fn discount_of(amount: Cents, discount: Discount, too_big: &str) -> AppResult<Cents> {
    match discount.kind {
        DiscountKind::None => Ok(0),
        DiscountKind::Percent => {
            if !(1..=100).contains(&discount.value) {
                return Err(AppError::invalid("Discount percent must be 1 to 100."));
            }
            Ok((amount * discount.value + 50) / 100)
        }
        DiscountKind::Amount => {
            if discount.value < 0 || discount.value > amount {
                return Err(AppError::invalid(too_big));
            }
            Ok(discount.value)
        }
    }
}

// ── Override and line discount (Customer Query Details; owner's request) ────

/// Longest reason kept for an override.
pub const MAX_REASON_LEN: usize = 80;

/// How a line is charged when the encoder overrides its price or gives a discount.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct LinePrice {
    /// The price from the database (the chosen price level, with or without VAT).
    pub list_cents: Cents,
    /// The unit price charged: the override, else the list price.
    pub unit_cents: Cents,
    /// Centavos off the line.
    pub discount_cents: Cents,
    /// unit × qty − discount.
    pub amount_cents: Cents,
}

/// What the encoder changed on a line (Customer Query Details). Default: nothing.
#[derive(Debug, Clone, PartialEq, Eq, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LineAdjust {
    /// Unit price to charge instead of the list price.
    #[serde(default)]
    pub override_cents: Option<Cents>,
    #[serde(default)]
    pub discount: Discount,
    /// Why the price was changed (required with an override).
    #[serde(default)]
    pub reason: String,
    /// The encoder confirmed selling below the Unit Price (cost).
    #[serde(default)]
    pub below_cost_ok: bool,
    /// The override is the item's new Retail Price (owner, 2026-12-06): saved into Product Entry and
    /// the price history when the invoice is saved, instead of a price for this invoice only.
    #[serde(default)]
    pub new_retail_price: bool,
    /// With a New Retail Price, the item's new Unit Price (cost) too (owner, 2026-12-06): the line's
    /// cost and the below-cost check use it, and checkout saves it with the invoice.
    #[serde(default)]
    pub new_cost_cents: Option<Cents>,
}

/// The new Unit Price (cost) on a line, checked: only with a New Retail Price, above 0.
pub fn new_cost(adj: &LineAdjust, name: &str) -> AppResult<Option<Cents>> {
    let Some(cost) = adj.new_cost_cents else {
        return Ok(None);
    };
    if !adj.new_retail_price {
        return Err(AppError::invalid(format!(
            "A new Unit Price (cost) for {name} is set together with its New Retail Price."
        )));
    }
    if cost <= 0 || cost > MAX_CENTS {
        return Err(AppError::invalid(format!(
            "Type a Unit Price (cost) above 0 for {name}."
        )));
    }
    Ok(Some(cost))
}

/// "New Retail Price" on a line: the override becomes the item's Cash Price (Retail Price), so the
/// line is an ordinary sale at that price and needs no reason. Returns the shelf price to charge and
/// the line's adjust without the override. Lines without it come back unchanged.
/// - Only from Retail Price (the price it replaces); a price above 0.
/// - Below the Unit Price (cost) needs `below_cost_ok`.
pub fn new_retail_price(
    level: crate::domain::invoice::PriceLevel,
    shelf_cents: Cents,
    cost_cents: Cents,
    adj: &LineAdjust,
    name: &str,
) -> AppResult<(Cents, LineAdjust)> {
    if !adj.new_retail_price {
        return Ok((shelf_cents, adj.clone()));
    }
    let Some(price) = adj.override_cents else {
        return Err(AppError::invalid(format!(
            "Type the new Retail Price of {name}."
        )));
    };
    if level != crate::domain::invoice::PriceLevel::Retail {
        return Err(AppError::invalid(format!(
            "A new Retail Price for {name} is set from Retail Price, not another price choice."
        )));
    }
    if price <= 0 || price > MAX_CENTS {
        return Err(AppError::invalid(format!(
            "Type a price above 0 for {name}."
        )));
    }
    if cost_cents > 0 && price < cost_cents && !adj.below_cost_ok {
        return Err(AppError::invalid(format!(
            "The new Retail Price of {name} is below its Unit Price (cost)."
        )));
    }
    Ok((
        price,
        LineAdjust {
            override_cents: None,
            reason: String::new(),
            new_retail_price: false,
            new_cost_cents: None,
            ..adj.clone()
        },
    ))
}

/// Check an override and a line discount against the item's list price and cost.
/// - An override needs a reason; a price of 0 is refused.
/// - A price (after discount) below the Unit Price (cost) needs `below_cost_ok`, given only after the
///   encoder confirmed it.
pub fn line_price(
    list_cents: Cents,
    cost_cents: Cents,
    qty: f64,
    adj: &LineAdjust,
    name: &str,
) -> AppResult<LinePrice> {
    let (discount, reason, below_cost_ok) = (adj.discount, adj.reason.as_str(), adj.below_cost_ok);
    let unit = match adj.override_cents {
        Some(c) if c != list_cents => {
            if c <= 0 || c > MAX_CENTS {
                return Err(AppError::invalid(format!(
                    "Type a price above 0 for {name}."
                )));
            }
            if reason.trim().is_empty() {
                return Err(AppError::invalid(format!(
                    "Say why the price of {name} was changed."
                )));
            }
            if reason.chars().count() > MAX_REASON_LEN {
                return Err(AppError::invalid(
                    "The reason is too long (80 characters at most).",
                ));
            }
            c
        }
        _ => list_cents,
    };
    let gross = line_total(unit, qty);
    let discount_cents = discount_of(
        gross,
        discount,
        &format!("The discount on {name} is more than the line."),
    )?;
    let amount = gross - discount_cents;
    if cost_cents > 0
        && amount < line_total(cost_cents, qty)
        && !below_cost_ok
        && (unit != list_cents || discount_cents > 0)
    {
        return Err(AppError::invalid(format!(
            "{name} would be sold below its Unit Price (cost)."
        )));
    }
    Ok(LinePrice {
        list_cents,
        unit_cents: unit,
        discount_cents,
        amount_cents: amount,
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
        PaymentMethod::Charge => Ok(Settlement {
            tendered_cents: 0,
            change_cents: 0,
            reference,
        }),
        PaymentMethod::Cheque if reference.is_empty() => {
            Err(AppError::invalid("Type the cheque number in Ref No."))
        }
        m if m.needs_reference() && reference.is_empty() => Err(AppError::invalid(
            "Enter the reference number of the payment.",
        )),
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
        let t = totals(&[(26_500, 2.0), (8_500, 2.5)], NONE, true).unwrap();
        assert_eq!(t.subtotal_cents, 74_250);
        assert_eq!(t.total_cents, 74_250);
        assert_eq!(t.vatable_cents + t.vat_cents, t.total_cents);
        assert_eq!(t.vat_cents, 7_955);
    }

    #[test]
    fn sale_without_vat_takes_the_vat_out_of_each_price() {
        assert_eq!(unit_price(11_200, true), 11_200);
        assert_eq!(unit_price(11_200, false), 10_000);
        assert_eq!(unit_price(26_500, false), 23_661); // ₱265.00 → ₱236.61
        let t = totals(&[(unit_price(11_200, false), 3.0)], NONE, false).unwrap();
        assert_eq!(
            (t.total_cents, t.vatable_cents, t.vat_cents),
            (30_000, 0, 0)
        );
        assert!(!t.with_vat);
    }

    #[test]
    fn percent_and_amount_discounts() {
        let pct = totals(
            &[(10_000, 1.0)],
            Discount {
                kind: DiscountKind::Percent,
                value: 5,
            },
            true,
        )
        .unwrap();
        assert_eq!((pct.discount_cents, pct.total_cents), (500, 9_500));
        let amt = totals(
            &[(10_000, 1.0)],
            Discount {
                kind: DiscountKind::Amount,
                value: 2_000,
            },
            true,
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
                },
                true
            )
            .is_err()
        );
        assert!(
            totals(
                &[(10_000, 1.0)],
                Discount {
                    kind: DiscountKind::Amount,
                    value: 10_001
                },
                true
            )
            .is_err()
        );
        assert!(
            totals(
                &[(10_000, 1.0)],
                Discount {
                    kind: DiscountKind::Amount,
                    value: -1
                },
                true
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
    fn stored_payment_methods_have_staff_labels() {
        assert_eq!(PaymentMethod::label_of("BankTransfer"), "Bank transfer");
        assert_eq!(PaymentMethod::label_of("MariBank"), "MariBank");
        assert_eq!(PaymentMethod::label_of("Cheque"), "Cheque");
    }

    #[test]
    fn maribank_and_cheque_need_their_number() {
        for method in [PaymentMethod::MariBank, PaymentMethod::Cheque] {
            let mut p = PaymentInput {
                method,
                tendered_cents: 0,
                reference: "  ".into(),
            };
            assert!(settle(50_000, &p).is_err());
            p.reference = " 004512 ".into();
            let s = settle(50_000, &p).unwrap();
            assert_eq!((s.tendered_cents, s.change_cents), (50_000, 0));
            assert_eq!(s.reference, "004512");
        }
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

    fn adj(
        override_cents: Option<Cents>,
        discount: Discount,
        reason: &str,
        below_cost_ok: bool,
    ) -> LineAdjust {
        LineAdjust {
            override_cents,
            discount,
            reason: reason.into(),
            below_cost_ok,
            new_retail_price: false,
            new_cost_cents: None,
        }
    }

    #[test]
    fn a_new_cost_comes_only_with_a_new_retail_price_and_above_0() {
        let mut a = LineAdjust {
            override_cents: Some(30_000),
            new_retail_price: true,
            new_cost_cents: Some(20_000),
            ..LineAdjust::default()
        };
        assert_eq!(new_cost(&a, "X").unwrap(), Some(20_000));
        a.new_cost_cents = Some(0);
        assert!(new_cost(&a, "X").is_err());
        a.new_cost_cents = Some(20_000);
        a.new_retail_price = false;
        let err = new_cost(&a, "X").unwrap_err().to_string();
        assert!(err.contains("together with its New Retail Price"), "{err}");
        assert_eq!(new_cost(&LineAdjust::default(), "X").unwrap(), None);
    }

    #[test]
    fn an_override_needs_a_reason_and_a_real_price() {
        let none = Discount::default();
        let lp = line_price(
            30_000,
            25_000,
            2.0,
            &adj(Some(28_000), none, "suki", false),
            "X",
        )
        .unwrap();
        assert_eq!(
            (
                lp.list_cents,
                lp.unit_cents,
                lp.discount_cents,
                lp.amount_cents
            ),
            (30_000, 28_000, 0, 56_000)
        );
        assert!(
            line_price(
                30_000,
                25_000,
                2.0,
                &adj(Some(28_000), none, "  ", false),
                "X"
            )
            .is_err()
        );
        assert!(line_price(30_000, 25_000, 2.0, &adj(Some(0), none, "x", false), "X").is_err());
        // The same price as the list is not an override.
        assert_eq!(
            line_price(
                30_000,
                25_000,
                1.0,
                &adj(Some(30_000), none, "", false),
                "X"
            )
            .unwrap()
            .unit_cents,
            30_000
        );
        assert!(
            line_price(
                30_000,
                0,
                1.0,
                &adj(Some(1), none, &"r".repeat(81), false),
                "X"
            )
            .is_err()
        );
    }

    #[test]
    fn a_line_discount_is_an_amount_or_a_percent_of_the_line() {
        let pct = Discount {
            kind: DiscountKind::Percent,
            value: 5,
        };
        let lp = line_price(30_000, 0, 3.0, &adj(None, pct, "", false), "X").unwrap();
        assert_eq!((lp.discount_cents, lp.amount_cents), (4_500, 85_500));
        let amt = Discount {
            kind: DiscountKind::Amount,
            value: 1_000,
        };
        assert_eq!(
            line_price(30_000, 0, 1.0, &adj(None, amt, "", false), "X")
                .unwrap()
                .amount_cents,
            29_000
        );
        let big = Discount {
            kind: DiscountKind::Amount,
            value: 30_001,
        };
        assert!(line_price(30_000, 0, 1.0, &adj(None, big, "", false), "X").is_err());
    }

    #[test]
    fn below_cost_needs_the_encoders_ok() {
        let none = Discount::default();
        assert!(
            line_price(
                30_000,
                25_000,
                1.0,
                &adj(Some(24_000), none, "damaged", false),
                "X"
            )
            .is_err()
        );
        assert!(
            line_price(
                30_000,
                25_000,
                1.0,
                &adj(Some(24_000), none, "damaged", true),
                "X"
            )
            .is_ok()
        );
        let pct = Discount {
            kind: DiscountKind::Percent,
            value: 20,
        };
        assert!(line_price(30_000, 25_000, 1.0, &adj(None, pct, "", false), "X").is_err());
        // A list price already below cost (old data) is not the encoder's doing.
        assert!(line_price(20_000, 25_000, 1.0, &adj(None, none, "", false), "X").is_ok());
    }

    #[test]
    fn a_sale_discount_below_cost_needs_the_encoders_ok() {
        let amt = |v| Discount {
            kind: DiscountKind::Amount,
            value: v,
        };
        // ₱1,000 of goods that cost ₱900.
        let fine = totals_of(&[100_000], amt(5_000), true).unwrap();
        assert!(check_sale_discount(&fine, 90_000, false).is_ok());
        let low = totals_of(&[100_000], amt(15_000), true).unwrap();
        assert!(check_sale_discount(&low, 90_000, false).is_err());
        assert!(check_sale_discount(&low, 90_000, true).is_ok());
        // No discount: lines already below cost were confirmed on their own.
        let none = totals_of(&[80_000], NONE, true).unwrap();
        assert!(check_sale_discount(&none, 90_000, false).is_ok());
    }

    #[test]
    fn a_sale_discount_is_shared_by_the_lines_to_the_centavo() {
        // ₱100 off ₱300 + ₱600: one third each way.
        assert_eq!(
            spread_discount(&[30_000, 60_000], 10_000),
            vec![3_333, 6_667]
        );
        // Three equal lines, 1 centavo left over: the earlier line takes it.
        assert_eq!(spread_discount(&[100, 100, 100], 100), vec![34, 33, 33]);
        // Nothing off, or nothing to share.
        assert_eq!(spread_discount(&[500, 700], 0), vec![0, 0]);
        assert_eq!(spread_discount(&[], 500), Vec::<Cents>::new());
        // 100% off: every line to zero, never more than the line.
        assert_eq!(spread_discount(&[1, 99_999], 100_000), vec![1, 99_999]);
        let odd = [1, 2, 3, 5, 7, 11, 13];
        for d in [1, 17, 41, 42] {
            let s = spread_discount(&odd, d);
            assert_eq!(s.iter().sum::<Cents>(), d);
            assert!(s.iter().zip(odd).all(|(s, a)| *s <= a));
        }
    }

    #[test]
    fn totals_of_charged_lines_split_vat_on_what_is_charged() {
        let t = totals_of(&[56_000, 85_500], Discount::default(), true).unwrap();
        assert_eq!(t.total_cents, 141_500);
        assert_eq!(t.vatable_cents + t.vat_cents, 141_500);
    }

    #[test]
    fn a_new_retail_price_becomes_the_shelf_price_and_needs_no_reason() {
        use crate::domain::invoice::PriceLevel;
        let mut a = adj(Some(30_000), NONE, "", false);
        a.new_retail_price = true;
        // ₱350.00 → ₱300.00, cost ₱146.00: charged as the list price, no override left.
        let (shelf, rest) = new_retail_price(PriceLevel::Retail, 35_000, 14_600, &a, "X").unwrap();
        assert_eq!(
            (shelf, rest.override_cents, rest.new_retail_price),
            (30_000, None, false)
        );
        let lp = line_price(shelf, 14_600, 1.0, &rest, "X").unwrap();
        assert_eq!(
            (lp.list_cents, lp.unit_cents, lp.amount_cents),
            (30_000, 30_000, 30_000)
        );
        // Untouched without the flag.
        let plain = adj(Some(30_000), NONE, "suki", false);
        assert_eq!(
            new_retail_price(PriceLevel::Retail, 35_000, 0, &plain, "X").unwrap(),
            (35_000, plain.clone())
        );
    }

    #[test]
    fn a_new_retail_price_is_refused_without_a_price_off_retail_or_below_cost_unconfirmed() {
        use crate::domain::invoice::PriceLevel;
        let mut a = adj(None, NONE, "", false);
        a.new_retail_price = true;
        assert!(
            new_retail_price(PriceLevel::Retail, 35_000, 0, &a, "X").is_err(),
            "no price"
        );
        a.override_cents = Some(30_000);
        assert!(
            new_retail_price(PriceLevel::Terms30, 35_000, 0, &a, "X").is_err(),
            "not from Retail Price"
        );
        a.override_cents = Some(0);
        assert!(
            new_retail_price(PriceLevel::Retail, 35_000, 0, &a, "X").is_err(),
            "zero"
        );
        a.override_cents = Some(10_000);
        let err = new_retail_price(PriceLevel::Retail, 35_000, 14_600, &a, "X")
            .unwrap_err()
            .to_string();
        assert!(err.contains("below"), "{err}");
        a.below_cost_ok = true;
        assert_eq!(
            new_retail_price(PriceLevel::Retail, 35_000, 14_600, &a, "X")
                .unwrap()
                .0,
            10_000
        );
    }
}
