//! Lumber is priced by the board foot (bd ft), the way Philippine lumber yards quote it.
//! One board foot = 1 inch × 12 inches × 1 foot, so bd ft = thickness(in) × width(in) × length(ft) ÷ 12.
//! Example: a 2"×4"×10' piece is 6.67 bd ft.

use super::money::{Cents, MAX_CENTS, line_total};
use crate::error::{AppError, AppResult};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LumberSpec {
    pub thickness_in: f64,
    pub width_in: f64,
    pub length_ft: f64,
    /// Price per board foot.
    pub rate_cents: Cents,
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LumberQuote {
    pub board_feet: f64,
    pub piece_price_cents: Cents,
}

fn check(value: f64, max: f64, what: &str) -> AppResult<()> {
    if !value.is_finite() || value <= 0.0 || value > max {
        return Err(AppError::invalid(format!(
            "{what} must be more than 0 and at most {max}."
        )));
    }
    Ok(())
}

/// Board feet of one piece, rounded to 2 decimals (as written on lumber yard price lists).
pub fn board_feet(spec: &LumberSpec) -> AppResult<f64> {
    check(spec.thickness_in, 24.0, "Thickness (inches)")?;
    check(spec.width_in, 48.0, "Width (inches)")?;
    check(spec.length_ft, 40.0, "Length (feet)")?;
    let bdft = spec.thickness_in * spec.width_in * spec.length_ft / 12.0;
    Ok((bdft * 100.0).round() / 100.0)
}

/// Board feet and the price of one piece.
pub fn quote(spec: &LumberSpec) -> AppResult<LumberQuote> {
    if spec.rate_cents <= 0 || spec.rate_cents > MAX_CENTS {
        return Err(AppError::invalid("Enter the price per board foot."));
    }
    let board_feet = board_feet(spec)?;
    Ok(LumberQuote {
        board_feet,
        piece_price_cents: line_total(spec.rate_cents, board_feet),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn spec(t: f64, w: f64, l: f64, rate: Cents) -> LumberSpec {
        LumberSpec {
            thickness_in: t,
            width_in: w,
            length_ft: l,
            rate_cents: rate,
        }
    }

    #[test]
    fn two_by_four_by_ten() {
        let q = quote(&spec(2.0, 4.0, 10.0, 5_500)).unwrap();
        assert!((q.board_feet - 6.67).abs() < f64::EPSILON);
        assert_eq!(q.piece_price_cents, 36_685); // 6.67 × ₱55.00
    }

    #[test]
    fn two_by_two_by_eight_coco() {
        let q = quote(&spec(2.0, 2.0, 8.0, 2_800)).unwrap();
        assert!((q.board_feet - 2.67).abs() < f64::EPSILON);
        assert_eq!(q.piece_price_cents, 7_476);
    }

    #[test]
    fn rejects_impossible_sizes() {
        assert!(quote(&spec(0.0, 4.0, 10.0, 5_500)).is_err());
        assert!(quote(&spec(2.0, 4.0, 400.0, 5_500)).is_err());
        assert!(quote(&spec(f64::NAN, 4.0, 10.0, 5_500)).is_err());
        assert!(quote(&spec(2.0, 4.0, 10.0, 0)).is_err());
    }
}
