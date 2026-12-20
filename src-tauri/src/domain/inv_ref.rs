//! INV REF NO suggestions in Customer Sales Entry. The store's paper invoices run in order (19102, 19103, ...)
//! and a number used twice gets a mark after it in their old data (`19103*`, `19103/`, `19103dr//`). Pure rules.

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

/// The marks they put after a repeated number, in the order we offer them.
pub fn variants(digits: &str) -> Vec<String> {
    [
        "*", "**", "/", "//", "///", "dr", "dr/", "dr//", "dr///", "si",
    ]
    .iter()
    .map(|m| format!("{digits}{m}"))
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
    fn variants_are_the_marks_after_the_number() {
        let v = variants("19103");
        assert_eq!(&v[..3], ["19103*", "19103**", "19103/"]);
        assert!(v.contains(&"19103dr//".to_string()));
    }
}
