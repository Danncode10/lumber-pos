//! INV REF NO suggestions in Customer Sales Entry. The store's paper invoices run in order (19102, 19103, ...)
//! and a number used twice gets a mark after it in their old data (`19103*`, `19103/`, `19103dr//`). Letters are
//! fine too (`ALEX 01`, `ALEX 01/`). Pure rules.

use super::invoice::MAX_INV_REF_LEN;

/// The leading digits of an INV REF NO ("19103dr//" → "19103"), when it starts with a digit.
pub fn lead_digits(inv_ref: &str) -> Option<&str> {
    let t = inv_ref.trim();
    let end = t.find(|c: char| !c.is_ascii_digit()).unwrap_or(t.len());
    (end > 0).then(|| &t[..end])
}

/// The number after `digits`, keeping leading zeros ("0099" → "0100"). `None` when it is too long to count.
pub fn bump(digits: &str) -> Option<String> {
    if digits.is_empty() || digits.len() > 18 {
        return None;
    }
    let n: u64 = digits.parse().ok()?;
    Some(format!(
        "{:0width$}",
        n.checked_add(1)?,
        width = digits.len()
    ))
}

/// What the marks go after: the leading number ("19103dr//" → "19103"), or for one that starts with a letter the
/// text without its marks at the end ("ALEX 01//" → "ALEX 01").
pub fn base(inv_ref: &str) -> &str {
    if let Some(d) = lead_digits(inv_ref) {
        return d;
    }
    inv_ref
        .trim()
        .trim_end_matches(|c: char| matches!(c, '/' | '*' | '.') || c.is_whitespace())
}

/// The marks they put after a repeated number, in the order we offer them: `/`, `//`, `///`, `dr`, `dr/`, `dr//`,
/// `*`, `**`, then more and more slashes (`////`, `dr///`, ...) for as long as the INV REF NO fits.
pub fn variants(base: &str) -> Vec<String> {
    if base.is_empty() {
        return vec![];
    }
    let mut marks: Vec<String> = ["/", "//", "///", "dr", "dr/", "dr//", "*", "**"]
        .iter()
        .map(|m| (*m).to_string())
        .collect();
    for n in 4..=MAX_INV_REF_LEN {
        marks.push("/".repeat(n));
        marks.push(format!("dr{}", "/".repeat(n - 1)));
    }
    marks
        .into_iter()
        .map(|m| format!("{base}{m}"))
        .filter(|v| v.chars().count() <= MAX_INV_REF_LEN)
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn leading_digits_ignore_the_marks() {
        assert_eq!(lead_digits("19103"), Some("19103"));
        assert_eq!(lead_digits(" 19103dr// "), Some("19103"));
        assert_eq!(lead_digits("TEST-1"), None);
        assert_eq!(lead_digits(""), None);
    }

    #[test]
    fn bump_counts_on_and_keeps_zeros() {
        assert_eq!(bump("19103").as_deref(), Some("19104"));
        assert_eq!(bump("0099").as_deref(), Some("0100"));
        assert_eq!(bump("999").as_deref(), Some("1000"));
        assert_eq!(bump("1234567890123456789"), None);
    }

    #[test]
    fn base_is_the_number_or_the_text_without_marks() {
        assert_eq!(base("19103dr//"), "19103");
        assert_eq!(base("19103D"), "19103");
        assert_eq!(base("ALEX 01"), "ALEX 01");
        assert_eq!(base(" ALEX 01// "), "ALEX 01");
        assert_eq!(base("//"), "");
    }

    #[test]
    fn variants_are_the_marks_after_the_number_with_more_slashes_as_needed() {
        let v = variants("19103");
        assert_eq!(&v[..4], ["19103/", "19103//", "19103///", "19103dr"]);
        assert!(v.contains(&"19103dr//".to_string()));
        assert!(v.contains(&"19103////".to_string()));
        assert!(v.contains(&"19103/////".to_string()));
        assert!(v.iter().all(|x| x.len() <= MAX_INV_REF_LEN));
        assert_eq!(variants("ALEX 01")[0], "ALEX 01/");
        assert!(variants("").is_empty());
    }
}
