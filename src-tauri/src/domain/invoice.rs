//! Rules of the old system's Customer Query & Billing Window (Customer Sales Entry): the paper
//! invoice's details and the price choices in its Qty box. Pure functions; the database layer
//! applies them inside the checkout transaction.

use super::money::Cents;
use super::products::PriceLevels;
use super::sale::PaymentMethod;
use crate::error::{AppError, AppResult};
use serde::{Deserialize, Serialize};

/// "Select Price" in the old Qty box. Whole Sale exists in their data but is hidden on that screen.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum PriceLevel {
    /// Retail Price = the Cash Price.
    #[default]
    Retail,
    /// Terms 30 Days = the Credit price.
    Terms30,
    /// Terms 60 Days = Price A.
    Terms60,
    /// Whole Sale = Price B.
    Wholesale,
}

impl PriceLevel {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Retail => "retail",
            Self::Terms30 => "terms30",
            Self::Terms60 => "terms60",
            Self::Wholesale => "wholesale",
        }
    }

    /// The old screen's caption.
    pub fn label(self) -> &'static str {
        match self {
            Self::Retail => "Retail Price",
            Self::Terms30 => "Terms 30 Days",
            Self::Terms60 => "Terms 60 Days",
            Self::Wholesale => "Whole Sale",
        }
    }

    /// The shelf price (VAT included) of this choice for a product. A choice with no price set
    /// (0) is refused, so an item is never billed at ₱0 by mistake.
    pub fn price(self, cash_cents: Cents, levels: PriceLevels, name: &str) -> AppResult<Cents> {
        let cents = match self {
            Self::Retail => cash_cents,
            Self::Terms30 => levels.credit_cents,
            Self::Terms60 => levels.price_a_cents,
            Self::Wholesale => levels.price_b_cents,
        };
        if cents <= 0 && self != Self::Retail {
            return Err(AppError::invalid(format!(
                "{name} has no {} price. Set it in Product Entry.",
                self.label()
            )));
        }
        Ok(cents)
    }
}

/// INV TYPE in the old screen.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Deserialize, Serialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum InvType {
    /// Paid now; the customer is "Cash / Walk-in".
    #[default]
    Cash,
    /// On account: needs a customer, paid later (terms).
    Charge,
}

impl InvType {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Cash => "CASH",
            Self::Charge => "CHARGE",
        }
    }
}

/// The paper invoice's details typed in the billing window.
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InvoiceInput {
    /// INV REF NO: the number on the paper invoice. Required, never used twice.
    pub inv_ref: String,
    #[serde(default)]
    pub inv_type: InvType,
    /// TERMS (CASH, 30 DAYS…).
    #[serde(default)]
    pub terms: String,
    /// P. O. Number (optional).
    #[serde(default)]
    pub po_number: String,
    /// ADDRESS (optional).
    #[serde(default)]
    pub address: String,
    /// Encode by: who typed it in (optional until staff log on exists).
    #[serde(default)]
    pub encoded_by: String,
    /// Date of the invoice (back-office encoding can be for an earlier day). `None` = now.
    #[serde(default)]
    pub sold_at: Option<i64>,
}

/// An invoice ready to store.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CleanInvoice {
    pub inv_ref: String,
    pub inv_type: InvType,
    pub terms: String,
    pub po_number: String,
    pub address: String,
    pub encoded_by: String,
    pub sold_at: i64,
}

pub const MAX_INV_REF_LEN: usize = 20;
/// Earliest invoice date accepted: 1 Jan 2000.
const EARLIEST_MS: i64 = 946_684_800_000;
/// A little slack for a clock a few minutes off.
const FUTURE_SLACK_MS: i64 = 60 * 60 * 1000;

fn tidy(raw: &str, max: usize, what: &str) -> AppResult<String> {
    let text = raw.split_whitespace().collect::<Vec<_>>().join(" ");
    if text.chars().count() > max {
        return Err(AppError::invalid(format!(
            "{what} must be at most {max} characters."
        )));
    }
    Ok(text)
}

/// The Mode of Payment an invoice is saved with (owner's request, 2026-12-07). A CASH invoice is paid
/// now, by the mode staff pick (Cash, GCash, MariBank, Bank Transfer, Cheque); a CHARGE invoice is paid
/// later (Payment ▸ Customer), so it is always saved as Charge whatever was picked.
pub fn payment_method(inv_type: InvType, picked: PaymentMethod) -> AppResult<PaymentMethod> {
    match (inv_type, picked) {
        (InvType::Charge, _) => Ok(PaymentMethod::Charge),
        (InvType::Cash, PaymentMethod::Charge) => Err(AppError::invalid(
            "A CASH invoice is paid now: pick its Mode of Payment.",
        )),
        (InvType::Cash, m) => Ok(m),
    }
}

/// Check the invoice details like the old screen did ("Empty Field Blank"), plus the date.
/// `customer` is the CUSTOMER box (already tidied by the caller).
pub fn clean(input: &InvoiceInput, customer: &str, now_ms: i64) -> AppResult<CleanInvoice> {
    let inv_ref = tidy(&input.inv_ref, MAX_INV_REF_LEN, "INV REF NO")?;
    if inv_ref.is_empty() {
        return Err(AppError::invalid(
            "Type the INV REF NO (the number on the paper invoice).",
        ));
    }
    let terms = tidy(&input.terms, 20, "TERMS")?.to_uppercase();
    if input.inv_type == InvType::Charge {
        if super::customers::is_walk_in(customer) {
            return Err(AppError::invalid("A CHARGE invoice needs the CUSTOMER."));
        }
        if terms.is_empty() || terms == "CASH" {
            return Err(AppError::invalid(
                "Choose the TERMS of this CHARGE invoice.",
            ));
        }
    }
    let sold_at = input.sold_at.unwrap_or(now_ms);
    if sold_at < EARLIEST_MS || sold_at > now_ms + FUTURE_SLACK_MS {
        return Err(AppError::invalid(
            "The invoice date can't be in the future.",
        ));
    }
    Ok(CleanInvoice {
        inv_ref,
        inv_type: input.inv_type,
        terms: if input.inv_type == InvType::Cash {
            "CASH".into()
        } else {
            terms
        },
        po_number: tidy(&input.po_number, 30, "P. O. Number")?,
        address: tidy(&input.address, 120, "ADDRESS")?,
        encoded_by: tidy(&input.encoded_by, 40, "Encode by")?,
        sold_at,
    })
}

/// The money columns of one line in View Customer Sales Entry, worked out like the old screen:
/// Cash or Credit = the line amount (by INV TYPE), Cm = S-Price − Unit Cost, Tcm = Cm × Qty,
/// Net = Tcm − Freight. The line's cost is its amount − Tcm, so Total Cost = Total Cash + Credit −
/// Total Profit to the centavo, like their screen (Unit Cost × Qty can round a centavo differently).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EntryFigures {
    pub cash_cents: Cents,
    pub credit_cents: Cents,
    pub cost_cents: Cents,
    pub cm_cents: Cents,
    pub tcm_cents: Cents,
    pub net_cents: Cents,
}

pub fn entry_figures(
    charge: bool,
    price: Cents,
    unit_cost: Cents,
    qty: f64,
    amount: Cents,
    freight: Cents,
) -> EntryFigures {
    let cm = price - unit_cost;
    // A line discount (Customer Query Details) comes off the profit: amount < price × qty.
    let line_discount = (super::money::line_total(price, qty) - amount).max(0);
    let tcm = super::money::line_total(cm, qty) - line_discount;
    EntryFigures {
        cash_cents: if charge { 0 } else { amount },
        credit_cents: if charge { amount } else { 0 },
        cost_cents: amount - tcm,
        cm_cents: cm,
        tcm_cents: tcm,
        net_cents: tcm - freight,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_cash_invoice_keeps_its_mode_of_payment_and_a_charge_is_owed() {
        for m in [
            PaymentMethod::Cash,
            PaymentMethod::GCash,
            PaymentMethod::MariBank,
            PaymentMethod::BankTransfer,
            PaymentMethod::Cheque,
        ] {
            assert_eq!(payment_method(InvType::Cash, m).unwrap(), m);
            assert_eq!(
                payment_method(InvType::Charge, m).unwrap(),
                PaymentMethod::Charge
            );
        }
        assert!(payment_method(InvType::Cash, PaymentMethod::Charge).is_err());
    }

    const NOW: i64 = 1_796_000_000_000;

    fn invoice() -> InvoiceInput {
        InvoiceInput {
            inv_ref: "  T0001dr ".into(),
            ..InvoiceInput::default()
        }
    }

    #[test]
    fn price_choices_follow_the_old_qty_box() {
        let levels = PriceLevels {
            credit_cents: 3_200,
            price_a_cents: 3_100,
            price_b_cents: 0,
        };
        assert_eq!(PriceLevel::Retail.price(3_000, levels, "X").unwrap(), 3_000);
        assert_eq!(
            PriceLevel::Terms30.price(3_000, levels, "X").unwrap(),
            3_200
        );
        assert_eq!(
            PriceLevel::Terms60.price(3_000, levels, "X").unwrap(),
            3_100
        );
        let err = PriceLevel::Wholesale
            .price(3_000, levels, "COUPLING")
            .unwrap_err()
            .to_string();
        assert!(err.contains("COUPLING has no Whole Sale price"), "{err}");
    }

    #[test]
    fn entry_figures_match_the_old_view_screen() {
        // 3 at ₱275.00, cost ₱245.00: Cm 30.00, Tcm and Net 90.00, cost 735.00.
        let f = entry_figures(false, 27_500, 24_500, 3.0, 82_500, 0);
        assert_eq!(
            (
                f.cash_cents,
                f.credit_cents,
                f.cost_cents,
                f.cm_cents,
                f.tcm_cents,
                f.net_cents
            ),
            (82_500, 0, 73_500, 3_000, 9_000, 9_000)
        );
        // Half a kilo, cost ₱49.13, price ₱80.00: Tcm rounds to 15.44 and the cost is the rest,
        // 24.56 (not 24.57), so cost + profit = the amount, like their totals.
        let half = entry_figures(false, 8_000, 4_913, 0.5, 4_000, 0);
        assert_eq!((half.tcm_cents, half.cost_cents), (1_544, 2_456));
        // A CHARGE line goes to Credit.
        // A ₱15.00 discount on the line: less cash, less profit, the same cost.
        let d = entry_figures(false, 27_500, 24_500, 3.0, 81_000, 0);
        assert_eq!(
            (d.cash_cents, d.tcm_cents, d.cost_cents),
            (81_000, 7_500, 73_500)
        );
        let c = entry_figures(true, 1_000, 0, 2.0, 2_000, 0);
        assert_eq!((c.cash_cents, c.credit_cents), (0, 2_000));
    }

    #[test]
    fn a_cash_invoice_needs_only_its_number() {
        let c = clean(&invoice(), "", NOW).unwrap();
        assert_eq!(c.inv_ref, "T0001dr");
        assert_eq!(
            (c.inv_type, c.terms.as_str(), c.sold_at),
            (InvType::Cash, "CASH", NOW)
        );
        let mut blank = invoice();
        blank.inv_ref = "  ".into();
        assert!(clean(&blank, "", NOW).is_err());
    }

    #[test]
    fn a_charge_invoice_needs_a_customer_and_terms() {
        let mut i = invoice();
        i.inv_type = InvType::Charge;
        i.terms = "30 days".into();
        assert!(
            clean(&i, "", NOW)
                .unwrap_err()
                .to_string()
                .contains("CUSTOMER")
        );
        assert!(
            clean(&i, "Cash / Walk-in", NOW)
                .unwrap_err()
                .to_string()
                .contains("CUSTOMER")
        );
        assert_eq!(clean(&i, "SAMPLE BUILDERS", NOW).unwrap().terms, "30 DAYS");
        i.terms = "CASH".into();
        assert!(clean(&i, "SAMPLE BUILDERS", NOW).is_err());
    }

    #[test]
    fn an_earlier_date_is_fine_a_future_one_is_not() {
        let mut i = invoice();
        i.sold_at = Some(NOW - 3 * 86_400_000);
        assert_eq!(clean(&i, "", NOW).unwrap().sold_at, NOW - 3 * 86_400_000);
        i.sold_at = Some(NOW + 2 * 86_400_000);
        assert!(clean(&i, "", NOW).is_err());
    }
}
