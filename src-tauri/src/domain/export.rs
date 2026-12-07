//! Export all data (Settings): what goes in the support `.zip` and how it is named.
//! The store sends the file to the developer to see what went wrong; nothing leaves the PC by itself.

use super::report::{csv_text, local_date_time};

/// A table cell as CSV text. Blobs are not exported (only their size).
#[derive(Debug, Clone, PartialEq)]
pub enum Cell {
    Null,
    Int(i64),
    Real(f64),
    Text(String),
    Blob(usize),
}

pub fn csv_cell(c: &Cell) -> String {
    match c {
        Cell::Null => String::new(),
        Cell::Int(n) => n.to_string(),
        Cell::Real(x) => x.to_string(),
        Cell::Text(t) => csv_text(t),
        Cell::Blob(n) => format!("<{n} bytes>"),
    }
}

/// `lumber-pos-data-2026-12-04-1530.zip` (local time).
/// The `mailto:` link of Send data to developer: to the developer, with a subject and a body that
/// tell staff to attach the .zip (a mail link can't attach a file by itself).
pub fn developer_mail(to: &str, store: &str, file_name: &str) -> String {
    let subject = format!("{store}: data for the developer");
    let body = format!(
        "Hello,\r\n\r\nThe store's data is attached: {file_name}\r\n(If it is not attached yet: \
         drag the file from the folder that opened into this email.)\r\n\r\nWhat happened:\r\n\r\n"
    );
    format!(
        "mailto:{}?subject={}&body={}",
        encode(to),
        encode(&subject),
        encode(&body)
    )
}

/// Percent-encode everything but letters, digits and `-_.~@` (RFC 3986 unreserved, plus @ for the address).
fn encode(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    for b in text.bytes() {
        if b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.' | b'~' | b'@') {
            out.push(char::from(b));
        } else {
            out.push_str(&format!("%{b:02X}"));
        }
    }
    out
}

pub fn zip_name(now_ms: i64, tz_offset_min: i32) -> String {
    let (date, time) = local_date_time(now_ms, tz_offset_min);
    format!("lumber-pos-data-{date}-{}.zip", time.replace(':', ""))
}

/// The `info.txt` at the top of the zip.
pub fn info_text(
    app_version: &str,
    schema: i64,
    now_ms: i64,
    tz_offset_min: i32,
    tables: &[(String, usize)],
) -> String {
    let (date, time) = local_date_time(now_ms, tz_offset_min);
    let mut s = format!(
        "Lumber POS data export\nApp version: {app_version}\nDatabase version: v{schema}\nMade: {date} {time}\nOS: {}\n\nTables (rows):\n",
        std::env::consts::OS
    );
    for (name, rows) in tables {
        s.push_str(&format!("  {name}: {rows}\n"));
    }
    s.push_str("\ndatabase/lumber-pos.db is a copy of the whole database; tables/*.csv are the same data for a spreadsheet.\n");
    s
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_developer_mail_link_is_encoded_and_names_the_file() {
        let link = developer_mail(
            "dev@example.com",
            "Test & Sons",
            "lumber-pos-data-2026-12-07-0930.zip",
        );
        assert!(link.starts_with("mailto:dev@example.com?subject=Test%20%26%20Sons%3A%20data%20for%20the%20developer&body=Hello%2C%0D%0A"), "{link}");
        assert!(link.contains("lumber-pos-data-2026-12-07-0930.zip"));
        assert!(!link.contains(' ') && !link.contains('\n'));
    }

    #[test]
    fn cells_are_plain_csv_and_formulas_are_disarmed() {
        assert_eq!(csv_cell(&Cell::Null), "");
        assert_eq!(csv_cell(&Cell::Int(-5)), "-5");
        assert_eq!(csv_cell(&Cell::Real(2.5)), "2.5");
        assert_eq!(csv_cell(&Cell::Text("a,b".into())), "\"a,b\"");
        assert_eq!(csv_cell(&Cell::Text("=1+1".into())), "'=1+1");
        assert_eq!(csv_cell(&Cell::Blob(3)), "<3 bytes>");
    }

    #[test]
    fn the_zip_is_named_by_local_date_and_time() {
        // 2026-12-04 07:30 UTC = 15:30 in Manila.
        assert_eq!(
            zip_name(1_796_369_400_000, 480),
            "lumber-pos-data-2026-12-04-1530.zip"
        );
    }

    #[test]
    fn info_lists_versions_and_tables() {
        let t = info_text("1.0.24", 12, 0, 0, &[("products".into(), 3)]);
        assert!(t.contains("App version: 1.0.24"));
        assert!(t.contains("Database version: v12"));
        assert!(t.contains("  products: 3"));
    }
}
