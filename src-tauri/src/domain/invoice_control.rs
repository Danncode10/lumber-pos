//! Invoice Control (the old `invctrl` screen): paper invoice booklets of 50 numbers, each with a Control
//! No. Typing a Control No., the Start and End numbers and pressing Go lists the booklets; Save keeps them.
//! Pure rules.

use crate::error::{AppError, AppResult};
use serde::{Deserialize, Serialize};

/// Numbers in one booklet, as in their data (e.g. 20601 to 20650).
pub const PER_BOOKLET: i64 = 50;
/// Most booklets one Go may make.
pub const MAX_BOOKLETS: i64 = 500;
const MAX_NO: i64 = 999_999_999;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Booklet {
    pub control_no: i64,
    pub start_no: i64,
    pub end_no: i64,
}

/// No of Booklet for Start..End, or why it can't be split into whole booklets.
pub fn booklet_count(start: i64, end: i64) -> AppResult<i64> {
    if start < 1 || end > MAX_NO {
        return Err(AppError::invalid(
            "Start and End must be invoice numbers (1 or more).",
        ));
    }
    if end < start {
        return Err(AppError::invalid("End must be after Start."));
    }
    let numbers = end - start + 1;
    if numbers % PER_BOOKLET != 0 {
        return Err(AppError::invalid(format!(
            "Start to End must be whole booklets of {PER_BOOKLET} (e.g. 20601 to 20650): this is {numbers} numbers."
        )));
    }
    let count = numbers / PER_BOOKLET;
    if count > MAX_BOOKLETS {
        return Err(AppError::invalid(format!(
            "At most {MAX_BOOKLETS} booklets at a time."
        )));
    }
    Ok(count)
}

/// Go: the booklets from Start to End, Control No. counting up from `control_no`.
pub fn plan(control_no: i64, start: i64, end: i64) -> AppResult<Vec<Booklet>> {
    if !(1..=MAX_NO).contains(&control_no) {
        return Err(AppError::invalid("Type the Control No. (1 or more)."));
    }
    let count = booklet_count(start, end)?;
    Ok((0..count)
        .map(|i| Booklet {
            control_no: control_no + i,
            start_no: start + i * PER_BOOKLET,
            end_no: start + (i + 1) * PER_BOOKLET - 1,
        })
        .collect())
}

/// The invoice number an INV REF NO stands for, when it is all digits (paper invoices are numbered).
pub fn ref_number(inv_ref: &str) -> Option<i64> {
    let t = inv_ref.trim();
    if t.is_empty() || t.len() > 9 || !t.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    t.parse().ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn go_splits_start_to_end_into_booklets_of_50() {
        assert_eq!(
            plan(13, 20601, 20750).unwrap(),
            vec![
                Booklet {
                    control_no: 13,
                    start_no: 20601,
                    end_no: 20650
                },
                Booklet {
                    control_no: 14,
                    start_no: 20651,
                    end_no: 20700
                },
                Booklet {
                    control_no: 15,
                    start_no: 20701,
                    end_no: 20750
                },
            ]
        );
        assert_eq!(booklet_count(1, 50).unwrap(), 1);
    }

    #[test]
    fn only_whole_booklets_in_order() {
        let err = plan(1, 20601, 20640).unwrap_err().user_message();
        assert!(
            err.contains("whole booklets of 50") && err.contains("40 numbers"),
            "{err}"
        );
        assert!(plan(1, 200, 100).is_err());
        assert!(plan(0, 1, 50).is_err());
        assert!(plan(1, 1, 50 * (MAX_BOOKLETS + 1)).is_err());
    }

    #[test]
    fn only_all_digit_refs_are_invoice_numbers() {
        assert_eq!(ref_number(" 20605 "), Some(20605));
        assert_eq!(ref_number("T0001dr"), None);
        assert_eq!(ref_number(""), None);
        assert_eq!(ref_number("1234567890"), None);
    }
}
