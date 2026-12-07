//! Transaction → Expense Entry (their **Voucher**, `cshvoucher1`): money paid out, with who received it and how
//! it was paid. Saved as an expense (the Expense lists and Print Daily Expense read the same rows).

use super::money::{Cents, MAX_CENTS};
use super::payments::PayMode;
use crate::error::{AppError, AppResult};
use serde::Deserialize;

/// Their Particulars box: "Maximum of 254 characters only including space".
pub const MAX_PARTICULARS: usize = 254;
const MAX_TEXT: usize = 60;

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VoucherInput {
    /// Transaction Date; `None` = now.
    #[serde(default)]
    pub at: Option<i64>,
    pub ref_no: String,
    /// Expense for: a name from Setup ▸ Expense Description.
    pub expense_for: String,
    pub received_by: String,
    pub amount_cents: Cents,
    pub mode: PayMode,
    #[serde(default)]
    pub check_no: String,
    #[serde(default)]
    pub check_date: Option<i64>,
    #[serde(default)]
    pub bank: String,
    #[serde(default)]
    pub particulars: String,
}

#[derive(Debug, Clone, PartialEq)]
pub struct CleanVoucher {
    pub at: i64,
    pub ref_no: String,
    pub expense_for: String,
    pub received_by: String,
    pub amount_cents: Cents,
    pub mode: PayMode,
    pub check_no: String,
    pub check_date: Option<i64>,
    pub bank: String,
    pub particulars: String,
}

fn tidy(s: &str) -> String {
    s.split_whitespace().collect::<Vec<_>>().join(" ")
}

fn short(label: &str, s: &str) -> AppResult<String> {
    let s = tidy(s);
    if s.chars().count() > MAX_TEXT {
        return Err(AppError::invalid(format!(
            "{label} must be at most {MAX_TEXT} characters."
        )));
    }
    Ok(s)
}

/// The boxes checked, like their Save: everything a voucher needs, nothing too long.
pub fn clean(input: &VoucherInput, now: i64) -> AppResult<CleanVoucher> {
    let at = input.at.unwrap_or(now);
    if at <= 0 {
        return Err(AppError::invalid("Pick the Transaction Date."));
    }
    if at > now {
        return Err(AppError::invalid(
            "The Transaction Date can't be in the future.",
        ));
    }
    let ref_no = short("Ref. no.", &input.ref_no)?;
    if ref_no.is_empty() {
        return Err(AppError::invalid("Type the Ref. no. of the voucher."));
    }
    let expense_for = short("Expense for", &input.expense_for)?;
    if expense_for.is_empty() {
        return Err(AppError::invalid(
            "Choose what the expense is for (Expense for).",
        ));
    }
    let received_by = short("Received by", &input.received_by)?;
    if received_by.is_empty() {
        return Err(AppError::invalid(
            "Type who received the money (Received by).",
        ));
    }
    if input.amount_cents <= 0 || input.amount_cents > MAX_CENTS {
        return Err(AppError::invalid("Type the Amount (more than ₱0)."));
    }
    let particulars = input.particulars.trim().to_string();
    if particulars.chars().count() > MAX_PARTICULARS {
        return Err(AppError::invalid(
            "Particulars: maximum of 254 characters only including space.",
        ));
    }
    let (check_no, check_date, bank) = match input.mode {
        PayMode::Cash => (String::new(), None, String::new()),
        PayMode::Check => {
            let no = short("Check no.", &input.check_no)?;
            if no.is_empty() {
                return Err(AppError::invalid("Type the Check no."));
            }
            let date = input
                .check_date
                .filter(|d| *d > 0)
                .ok_or_else(|| AppError::invalid("Pick the Check Date."))?;
            (no, Some(date), short("Bank", &input.bank)?)
        }
    };
    Ok(CleanVoucher {
        at,
        ref_no,
        expense_for,
        received_by,
        amount_cents: input.amount_cents,
        mode: input.mode,
        check_no,
        check_date,
        bank,
        particulars,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    const NOW: i64 = 1_800_000_000_000;

    fn cash() -> VoucherInput {
        VoucherInput {
            at: None,
            ref_no: " V-0001 ".into(),
            expense_for: "Light  bill".into(),
            received_by: "Test Clerk".into(),
            amount_cents: 150_000,
            mode: PayMode::Cash,
            check_no: "should go".into(),
            check_date: Some(NOW),
            bank: "should go".into(),
            particulars: "  November  ".into(),
        }
    }

    #[test]
    fn a_cash_voucher_is_tidied_and_drops_check_boxes() {
        let v = clean(&cash(), NOW).unwrap();
        assert_eq!(
            (v.at, v.ref_no.as_str(), v.expense_for.as_str()),
            (NOW, "V-0001", "Light bill")
        );
        assert_eq!(
            (v.check_no.as_str(), v.check_date, v.bank.as_str()),
            ("", None, "")
        );
        assert_eq!(v.particulars, "November");
    }

    #[test]
    fn each_box_says_what_is_missing() {
        let msg = |f: &dyn Fn(&mut VoucherInput)| {
            let mut i = cash();
            f(&mut i);
            clean(&i, NOW).unwrap_err().user_message()
        };
        assert!(msg(&|i| i.ref_no = " ".into()).contains("Ref. no."));
        assert!(msg(&|i| i.expense_for = String::new()).contains("Expense for"));
        assert!(msg(&|i| i.received_by = String::new()).contains("Received by"));
        assert!(msg(&|i| i.amount_cents = 0).contains("Amount"));
        assert!(msg(&|i| i.at = Some(NOW + 1)).contains("future"));
        assert!(msg(&|i| i.particulars = "x".repeat(255)).contains("254"));
        assert!(
            msg(&|i| {
                i.mode = PayMode::Check;
                i.check_no = String::new();
            })
            .contains("Check no.")
        );
        assert!(
            msg(&|i| {
                i.mode = PayMode::Check;
                i.check_date = None;
            })
            .contains("Check Date")
        );
    }

    #[test]
    fn a_check_voucher_keeps_its_check() {
        let mut i = cash();
        i.mode = PayMode::Check;
        i.check_no = "000123".into();
        i.bank = "Test Bank".into();
        let v = clean(&i, NOW).unwrap();
        assert_eq!(
            (v.check_no.as_str(), v.check_date, v.bank.as_str()),
            ("000123", Some(NOW), "Test Bank")
        );
        assert_eq!(
            clean(
                &VoucherInput {
                    particulars: "é".repeat(254),
                    ..cash()
                },
                NOW
            )
            .unwrap()
            .particulars
            .chars()
            .count(),
            254
        );
    }
}
