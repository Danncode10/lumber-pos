//! Store details printed on the receipt header.

use crate::error::{AppError, AppResult};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StoreSettings {
    pub store_name: String,
    pub address: String,
    pub tin: String,
    pub phone: String,
    pub receipt_footer: String,
    /// Where Settings → Send data to developer addresses the email (typed at install; blank = not set).
    #[serde(default)]
    pub developer_email: String,
}

impl Default for StoreSettings {
    fn default() -> Self {
        Self {
            store_name: "Big A Lumber and Hardware".into(),
            address: "Bagabag, Nueva Vizcaya".into(),
            tin: String::new(),
            phone: String::new(),
            receipt_footer: "Thank you! Please keep this slip for returns.".into(),
            developer_email: String::new(),
        }
    }
}

fn limit(text: &str, max: usize, what: &str) -> AppResult<String> {
    let t = text.trim().to_string();
    if t.chars().count() > max {
        return Err(AppError::invalid(format!(
            "{what} must be at most {max} characters."
        )));
    }
    Ok(t)
}

pub fn validate(s: &StoreSettings) -> AppResult<StoreSettings> {
    let store_name = limit(&s.store_name, 60, "Store name")?;
    if store_name.is_empty() {
        return Err(AppError::invalid("Store name is required."));
    }
    Ok(StoreSettings {
        store_name,
        address: limit(&s.address, 160, "Address")?,
        tin: limit(&s.tin, 30, "TIN")?,
        phone: limit(&s.phone, 40, "Phone")?,
        receipt_footer: limit(&s.receipt_footer, 200, "Receipt message")?,
        developer_email: email(&s.developer_email)?,
    })
}

/// Blank, or something@somewhere.tld without spaces.
fn email(raw: &str) -> AppResult<String> {
    let e = limit(raw, 120, "Developer's email")?;
    if e.is_empty() {
        return Ok(e);
    }
    let ok = !e.chars().any(char::is_whitespace)
        && matches!(e.split_once('@'), Some((user, host)) if !user.is_empty() && !host.contains('@')
            && host.split('.').count() >= 2 && host.split('.').all(|p| !p.is_empty()));
    if !ok {
        return Err(AppError::invalid(
            "Developer's email doesn't look right (like name@example.com).",
        ));
    }
    Ok(e)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn developer_email_is_blank_or_looks_like_an_email() {
        let with = |e: &str| {
            validate(&StoreSettings {
                developer_email: e.into(),
                ..StoreSettings::default()
            })
        };
        assert_eq!(with("  ").unwrap().developer_email, "");
        assert_eq!(
            with(" dev@example.com ").unwrap().developer_email,
            "dev@example.com"
        );
        for bad in [
            "dev",
            "dev@",
            "@example.com",
            "dev@example",
            "d ev@example.com",
            "a@b@c.com",
            "dev@example.",
        ] {
            assert!(with(bad).is_err(), "{bad}");
        }
        // Settings saved before this field existed still load.
        let old: StoreSettings = serde_json::from_str(
            r#"{"storeName":"X","address":"","tin":"","phone":"","receiptFooter":""}"#,
        )
        .unwrap();
        assert_eq!(old.developer_email, "");
    }

    #[test]
    fn name_is_required_and_text_is_trimmed() {
        let mut s = StoreSettings {
            store_name: "  JM Hardware ".into(),
            ..StoreSettings::default()
        };
        assert_eq!(validate(&s).unwrap().store_name, "JM Hardware");
        s.store_name = " ".into();
        assert!(validate(&s).is_err());
    }
}
