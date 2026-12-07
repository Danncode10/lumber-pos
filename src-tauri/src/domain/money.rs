//! Money is always whole centavos (`i64`), never floating point, so totals never drift.
//! Prices in the Philippines are VAT-inclusive (12%); the receipt shows the split.

pub type Cents = i64;

/// Highest single price or payment the app accepts (₱10,000,000). Catches typos like an extra zero row.
pub const MAX_CENTS: Cents = 1_000_000_000;

/// Split a VAT-inclusive amount into (VATable sales, 12% VAT), rounded to the centavo.
/// VATable = total ÷ 1.12, rounded half up; VAT = the rest, so both always add up to the total.
pub fn vat_breakdown(total: Cents) -> (Cents, Cents) {
    let vatable = (total * 100 + 56).div_euclid(112);
    (vatable, total - vatable)
}

/// The VAT-inclusive price of an amount typed before VAT: ₱100.00 → ₱112.00 (rounded half up).
/// The exact inverse of `vat_breakdown`: `vat_breakdown(add_vat(x)).0 == x` for every amount,
/// so a price typed without VAT always shows back unchanged.
pub fn add_vat(before_vat: Cents) -> Cents {
    (before_vat * 112 + 50).div_euclid(100)
}

/// Price × quantity, rounded to the nearest centavo (quantities can be fractional, e.g. 2.5 kg).
pub fn line_total(price: Cents, qty: f64) -> Cents {
    #[allow(clippy::cast_possible_truncation, clippy::cast_precision_loss)]
    let total = (price as f64 * qty).round() as Cents;
    total
}

/// Pesos for a message: 1234567 → "12,345.67".
pub fn pesos(cents: Cents) -> String {
    let sign = if cents < 0 { "-" } else { "" };
    let c = cents.unsigned_abs();
    let whole = (c / 100).to_string();
    let mut grouped = String::with_capacity(whole.len() + whole.len() / 3);
    for (i, ch) in whole.chars().enumerate() {
        if i > 0 && (whole.len() - i).is_multiple_of(3) {
            grouped.push(',');
        }
        grouped.push(ch);
    }
    format!("{sign}{grouped}.{:02}", c % 100)
}

#[cfg(test)]
mod tests {
    #[test]
    fn pesos_groups_thousands() {
        assert_eq!(super::pesos(1_234_567), "12,345.67");
        assert_eq!(super::pesos(5), "0.05");
        assert_eq!(super::pesos(-100_000), "-1,000.00");
    }

    use super::*;

    #[test]
    fn vat_split_of_round_number() {
        assert_eq!(vat_breakdown(11_200), (10_000, 1_200)); // ₱112.00 = ₱100.00 + ₱12.00
    }

    #[test]
    fn vat_split_always_adds_up() {
        for total in [0, 1, 99, 26_500, 123_457, 99_999_999] {
            let (vatable, vat) = vat_breakdown(total);
            assert_eq!(vatable + vat, total);
            assert!(vat >= 0);
        }
    }

    #[test]
    fn adding_vat_is_the_inverse_of_the_split() {
        assert_eq!(add_vat(10_000), 11_200);
        assert_eq!(add_vat(9_999), 11_199); // ₱99.99 → ₱111.99
        for before in (0..20_000).chain([123_457, 99_999_999]) {
            assert_eq!(
                vat_breakdown(add_vat(before)).0,
                before,
                "₱{before} before VAT"
            );
        }
    }

    #[test]
    fn line_total_rounds_to_centavo() {
        assert_eq!(line_total(8_500, 2.5), 21_250); // 2.5 kg nails at ₱85.00
        assert_eq!(line_total(3_333, 3.0), 9_999);
        assert_eq!(line_total(1_001, 0.5), 501); // ₱5.005 rounds up
    }
}
