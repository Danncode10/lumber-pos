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
}

impl Default for StoreSettings {
    fn default() -> Self {
        Self {
            store_name: "Big A Lumber and Hardware".into(),
            address: "Bagabag, Nueva Vizcaya".into(),
            tin: String::new(),
            phone: String::new(),
            receipt_footer: "Thank you! Please keep this slip for returns.".into(),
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
    })
}

#[cfg(test)]
mod tests {
    use super::*;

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
