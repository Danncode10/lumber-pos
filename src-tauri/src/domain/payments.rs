//! Transaction → Payment ▸ Customer / Supplier (the old Payment Entry, `cpymnt01` / `spaymnt2`): one payment,
//! Cash or Check, paid on the unpaid invoices picked. Compute spreads the TOTAL PAYMENT over them, oldest
//! first, like theirs (the last one may be paid in part). Pure rules.

use super::money::{Cents, MAX_CENTS};
use super::parties::Party;
use crate::error::{AppError, AppResult};
use serde::{Deserialize, Serialize};

/// Mode of Payment, as in their list (Cash, Check).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Serialize)]
pub enum PayMode {
    Cash,
    Check,
}

impl PayMode {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Cash => "Cash",
            Self::Check => "Check",
        }
    }
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PaymentInput {
    pub party: Party,
    pub party_id: i64,
    /// Date of Payment; `None` = now.
    #[serde(default)]
    pub paid_at: Option<i64>,
    pub mode: PayMode,
    #[serde(default)]
    pub bank: String,
    #[serde(default)]
    pub check_no: String,
    /// Check Date (Check only). After the Date of Payment = a PDC.
    #[serde(default)]
    pub check_date: Option<i64>,
    #[serde(default)]
    pub or_no: String,
    /// TOTAL PAYMENT.
    pub amount_cents: Cents,
    /// The invoices (sales) or deliveries (purchases) picked, by id.
    pub invoices: Vec<i64>,
}

/// A payment's details, checked.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CleanPayment {
    pub paid_at: i64,
    pub mode: PayMode,
    pub bank: String,
    pub check_no: String,
    pub check_date: Option<i64>,
    pub or_no: String,
}

const EARLIEST_MS: i64 = 946_684_800_000;
const SLACK_MS: i64 = 60 * 60 * 1000;
/// A check can be dated up to a year after the payment.
const MAX_PDC_MS: i64 = 366 * 86_400_000;
pub const MAX_INVOICES: usize = 500;

fn tidy(raw: &str, max: usize, what: &str) -> AppResult<String> {
    let t = raw.split_whitespace().collect::<Vec<_>>().join(" ");
    if t.chars().count() > max {
        return Err(AppError::invalid(format!(
            "{what} must be at most {max} characters."
        )));
    }
    Ok(t)
}

/// Check the boxes like their Save. Customers need the OR Number (the receipt given to them).
pub fn clean(input: &PaymentInput, now_ms: i64) -> AppResult<CleanPayment> {
    if input.invoices.is_empty() {
        return Err(AppError::invalid(
            "Pick the unpaid invoices first (tick them, or Select all), then Add.",
        ));
    }
    if input.invoices.len() > MAX_INVOICES {
        return Err(AppError::invalid(format!(
            "One payment can be for at most {MAX_INVOICES} invoices."
        )));
    }
    if !(1..=MAX_CENTS).contains(&input.amount_cents) {
        return Err(AppError::invalid("Type the TOTAL PAYMENT."));
    }
    let paid_at = input.paid_at.unwrap_or(now_ms);
    if paid_at < EARLIEST_MS || paid_at > now_ms + SLACK_MS {
        return Err(AppError::invalid(
            "The Date of Payment can't be in the future.",
        ));
    }
    let or_no = tidy(&input.or_no, 20, "OR Number")?;
    if input.party == Party::Customer && or_no.is_empty() {
        return Err(AppError::invalid(
            "Type the OR Number (the receipt given to the customer).",
        ));
    }
    let (bank, check_no, check_date) = match input.mode {
        PayMode::Cash => (String::new(), String::new(), None),
        PayMode::Check => {
            let bank = tidy(&input.bank, 60, "Bank")?;
            let check_no = tidy(&input.check_no, 30, "Check Number")?;
            if bank.is_empty() {
                return Err(AppError::invalid("Choose the Bank of the check."));
            }
            if check_no.is_empty() {
                return Err(AppError::invalid("Type the Check Number."));
            }
            let Some(date) = input.check_date else {
                return Err(AppError::invalid("Type the Check Date."));
            };
            if date < EARLIEST_MS || date > paid_at + MAX_PDC_MS {
                return Err(AppError::invalid(
                    "The Check Date must be within a year of the Date of Payment.",
                ));
            }
            (bank, check_no, Some(date))
        }
    };
    Ok(CleanPayment {
        paid_at,
        mode: input.mode,
        bank,
        check_no,
        check_date,
        or_no,
    })
}

/// Compute: spread `amount` over the balances in order (oldest first). Refused when it is more than all of them.
pub fn spread(amount: Cents, balances: &[Cents]) -> AppResult<Vec<Cents>> {
    let owed: Cents = balances.iter().sum();
    if amount > owed {
        return Err(AppError::invalid(format!(
            "The TOTAL PAYMENT ₱{} is more than the TOTAL AMOUNT of the invoices picked (₱{}).",
            super::money::pesos(amount),
            super::money::pesos(owed)
        )));
    }
    let mut left = amount;
    Ok(balances
        .iter()
        .map(|&b| {
            let part = left.min(b.max(0));
            left -= part;
            part
        })
        .collect())
}

/// A check dated after the day of payment is a post-dated check (PDC).
pub fn is_pdc(paid_at: i64, check_date: Option<i64>) -> bool {
    check_date.is_some_and(|d| d / 86_400_000 > paid_at / 86_400_000)
}

/// The next check number after `used` (their bank counter), when it is a number.
pub fn next_check_no(used: &str) -> Option<String> {
    let t = used.trim();
    if t.is_empty() || !t.chars().all(|c| c.is_ascii_digit()) || t.len() > 18 {
        return None;
    }
    let n: u64 = t.parse().ok()?;
    Some(format!("{:0width$}", n + 1, width = t.len()))
}

#[cfg(test)]
mod tests {
    use super::*;

    const NOW: i64 = 1_766_000_000_000;

    fn input() -> PaymentInput {
        PaymentInput {
            party: Party::Customer,
            party_id: 1,
            paid_at: None,
            mode: PayMode::Cash,
            bank: String::new(),
            check_no: String::new(),
            check_date: None,
            or_no: " OR-55 ".into(),
            amount_cents: 10_000,
            invoices: vec![1],
        }
    }

    #[test]
    fn cash_needs_the_or_number_for_customers_only() {
        let c = clean(&input(), NOW).unwrap();
        assert_eq!(
            (c.or_no.as_str(), c.paid_at, c.check_date),
            ("OR-55", NOW, None)
        );
        let mut i = input();
        i.or_no = String::new();
        assert!(
            clean(&i, NOW)
                .unwrap_err()
                .user_message()
                .contains("OR Number")
        );
        i.party = Party::Supplier;
        assert!(clean(&i, NOW).is_ok());
    }

    #[test]
    fn a_check_needs_bank_number_and_date() {
        let mut i = input();
        i.mode = PayMode::Check;
        assert_eq!(
            clean(&i, NOW).unwrap_err().user_message(),
            "Choose the Bank of the check."
        );
        i.bank = "Test Bank".into();
        assert_eq!(
            clean(&i, NOW).unwrap_err().user_message(),
            "Type the Check Number."
        );
        i.check_no = "000123".into();
        assert_eq!(
            clean(&i, NOW).unwrap_err().user_message(),
            "Type the Check Date."
        );
        i.check_date = Some(NOW + 400 * 86_400_000);
        assert!(clean(&i, NOW).is_err());
        i.check_date = Some(NOW + 30 * 86_400_000);
        let c = clean(&i, NOW).unwrap();
        assert!(is_pdc(c.paid_at, c.check_date));
        assert!(!is_pdc(NOW, Some(NOW)));
    }

    #[test]
    fn nothing_picked_no_amount_or_future_date_is_refused() {
        let mut i = input();
        i.invoices.clear();
        assert!(clean(&i, NOW).is_err());
        let mut i = input();
        i.amount_cents = 0;
        assert_eq!(
            clean(&i, NOW).unwrap_err().user_message(),
            "Type the TOTAL PAYMENT."
        );
        let mut i = input();
        i.paid_at = Some(NOW + 2 * 86_400_000);
        assert!(clean(&i, NOW).is_err());
    }

    #[test]
    fn spread_pays_the_oldest_first() {
        assert_eq!(
            spread(150_000, &[100_000, 80_000, 20_000]).unwrap(),
            vec![100_000, 50_000, 0]
        );
        assert_eq!(
            spread(200_000, &[100_000, 100_000]).unwrap(),
            vec![100_000, 100_000]
        );
        let err = spread(200_001, &[100_000, 100_000])
            .unwrap_err()
            .user_message();
        assert!(err.contains("more than the TOTAL AMOUNT"), "{err}");
    }

    #[test]
    fn next_check_number_keeps_the_zeros() {
        assert_eq!(next_check_no("000123").as_deref(), Some("000124"));
        assert_eq!(next_check_no("99").as_deref(), Some("100"));
        assert_eq!(next_check_no("A-1"), None);
        assert_eq!(next_check_no(""), None);
    }
}
