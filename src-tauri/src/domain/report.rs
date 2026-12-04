//! Report rules: the period being reported, chart buckets, and CSV formatting.
//!
//! Times are stored as UTC milliseconds. The screen sends the local start/end of the period
//! and the computer's UTC offset, so days and hours in the report match the store's clock.

use super::money::Cents;
use crate::error::{AppError, AppResult};
use serde::{Deserialize, Serialize};

const DAY_MS: i64 = 86_400_000;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Period {
    /// One day, charted by hour.
    Day,
    /// One month, charted by day.
    Month,
    /// One year, charted by month.
    Year,
}

impl Period {
    /// `strftime` field that names the chart bucket of a (local) time.
    pub fn bucket_format(self) -> &'static str {
        match self {
            Self::Day => "%H",
            Self::Month => "%d",
            Self::Year => "%m",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReportRange {
    pub period: Period,
    pub from_ms: i64,
    pub to_ms: i64,
    /// Minutes ahead of UTC (Philippines: 480).
    pub tz_offset_min: i32,
}

impl ReportRange {
    pub fn offset_ms(&self) -> i64 {
        i64::from(self.tz_offset_min) * 60_000
    }
}

/// Reject impossible ranges before they reach the database.
pub fn check_range(r: &ReportRange) -> AppResult<()> {
    if !(-14 * 60..=14 * 60).contains(&r.tz_offset_min) {
        return Err(AppError::invalid("The computer's time zone looks wrong."));
    }
    let max_days = match r.period {
        Period::Day => 2,
        Period::Month => 32,
        Period::Year => 367,
    };
    if r.from_ms < 0 || r.to_ms <= r.from_ms || r.to_ms - r.from_ms > max_days * DAY_MS {
        return Err(AppError::invalid("Pick a day, month or year to report on."));
    }
    Ok(())
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Bucket {
    /// Hour 0–23 (day), day of month 1–31 (month) or month 1–12 (year).
    pub key: u32,
    pub total_cents: Cents,
    pub count: i64,
}

/// Every bucket of the period in order, with zeros where nothing was sold, so the chart
/// shows quiet hours/days instead of skipping them.
pub fn fill_buckets(r: &ReportRange, sold: &[Bucket]) -> Vec<Bucket> {
    let keys: Vec<u32> = match r.period {
        Period::Day => (0..24).collect(),
        Period::Year => (1..=12).collect(),
        Period::Month => {
            // Rounded: a daylight-saving month is a few hours off a whole number of days.
            let days = ((r.to_ms - r.from_ms) as f64 / DAY_MS as f64).round();
            let days = u32::try_from(days as i64).unwrap_or(31).clamp(28, 31);
            (1..=days).collect()
        }
    };
    keys.into_iter()
        .map(|key| {
            sold.iter()
                .find(|b| b.key == key)
                .copied()
                .unwrap_or(Bucket {
                    key,
                    total_cents: 0,
                    count: 0,
                })
        })
        .collect()
}

// ── CSV ─────────────────────────────────────────────────────────────────────

/// One CSV text field: quoted when needed (RFC 4180). A leading `= + - @` gets a `'` so a
/// spreadsheet shows it as text instead of running it as a formula (e.g. a customer name).
pub fn csv_text(raw: &str) -> String {
    let guarded = if raw.starts_with(['=', '+', '-', '@', '\t', '\r']) {
        format!("'{raw}")
    } else {
        raw.to_string()
    };
    if guarded.contains([',', '"', '\n', '\r']) {
        format!("\"{}\"", guarded.replace('"', "\"\""))
    } else {
        guarded
    }
}

/// Centavos as a plain number a spreadsheet can add up: 123456 → `1234.56`.
pub fn csv_money(cents: Cents) -> String {
    let sign = if cents < 0 { "-" } else { "" };
    let abs = cents.unsigned_abs();
    format!("{sign}{}.{:02}", abs / 100, abs % 100)
}

/// Quantity without trailing zeros: 2.0 → `2`, 2.5 → `2.5`.
pub fn csv_qty(qty: f64) -> String {
    let s = format!("{qty:.3}");
    s.trim_end_matches('0').trim_end_matches('.').to_string()
}

/// Local date `YYYY-MM-DD` and time `HH:MM` of a stored moment.
pub fn local_date_time(ms: i64, tz_offset_min: i32) -> (String, String) {
    let local = ms + i64::from(tz_offset_min) * 60_000;
    let days = local.div_euclid(DAY_MS);
    let of_day = local.rem_euclid(DAY_MS) / 60_000;
    let (y, m, d) = civil_from_days(days);
    (
        format!("{y:04}-{m:02}-{d:02}"),
        format!("{:02}:{:02}", of_day / 60, of_day % 60),
    )
}

/// Days since 1970-01-01 → (year, month, day). Howard Hinnant's `civil_from_days`.
fn civil_from_days(z: i64) -> (i64, i64, i64) {
    let z = z + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z.rem_euclid(146_097);
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = yoe + era * 400 + i64::from(m <= 2);
    (y, m, d)
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ExportKind {
    /// One row per sale.
    Sales,
    /// One row per item line sold.
    Items,
    /// One row per expense.
    Expenses,
    /// View Customer Sales Entry: one row per item line, in the old screen's columns and order.
    SalesEntry,
}

/// File name for an export, e.g. `sales-2026-12.csv`. `label` comes from the screen, so it is
/// checked: digits and dashes only (safe on every OS, no folder tricks).
pub fn export_file_name(kind: ExportKind, label: &str) -> AppResult<String> {
    if label.is_empty()
        || label.len() > 17
        || !label.bytes().all(|b| b.is_ascii_digit() || b == b'-')
    {
        return Err(AppError::invalid("Pick a day, month or year to export."));
    }
    let base = match kind {
        ExportKind::Sales => "sales",
        ExportKind::Items => "items-sold",
        ExportKind::Expenses => "expenses",
        ExportKind::SalesEntry => "sales-entry",
    };
    Ok(format!("{base}-{label}.csv"))
}

#[cfg(test)]
mod tests {
    use super::*;

    // 2026-12-01 00:00 in Manila (UTC+8).
    const DEC_1_MANILA: i64 = 1_796_054_400_000;

    fn range(period: Period, days: i64) -> ReportRange {
        ReportRange {
            period,
            from_ms: DEC_1_MANILA,
            to_ms: DEC_1_MANILA + days * DAY_MS,
            tz_offset_min: 480,
        }
    }

    #[test]
    fn local_time_uses_the_offset() {
        assert_eq!(
            local_date_time(DEC_1_MANILA, 480),
            ("2026-12-01".into(), "00:00".into())
        );
        assert_eq!(
            local_date_time(DEC_1_MANILA, 0),
            ("2026-11-30".into(), "16:00".into())
        );
        assert_eq!(local_date_time(0, 0), ("1970-01-01".into(), "00:00".into()));
        // Leap day.
        assert_eq!(
            local_date_time(1_709_164_800_000, 0),
            ("2024-02-29".into(), "00:00".into())
        );
    }

    #[test]
    fn buckets_cover_the_whole_period() {
        let sold = [Bucket {
            key: 3,
            total_cents: 500,
            count: 1,
        }];
        let day = fill_buckets(&range(Period::Day, 1), &sold);
        assert_eq!(day.len(), 24);
        assert_eq!(day[3].total_cents, 500);
        assert_eq!(day[0].key, 0);
        assert_eq!(fill_buckets(&range(Period::Month, 31), &sold).len(), 31);
        assert_eq!(fill_buckets(&range(Period::Month, 28), &[]).len(), 28);
        let year = fill_buckets(&range(Period::Year, 365), &sold);
        assert_eq!((year.len(), year[0].key, year[11].key), (12, 1, 12));
        assert_eq!(year[2].count, 1);
    }

    #[test]
    fn impossible_ranges_are_refused() {
        assert!(check_range(&range(Period::Month, 31)).is_ok());
        assert!(check_range(&range(Period::Day, 40)).is_err());
        assert!(check_range(&range(Period::Year, 0)).is_err());
        let mut r = range(Period::Day, 1);
        r.tz_offset_min = 5000;
        assert!(check_range(&r).is_err());
        r = range(Period::Day, 1);
        r.from_ms = -5;
        assert!(check_range(&r).is_err());
    }

    #[test]
    fn csv_fields_are_quoted_and_formulas_disarmed() {
        assert_eq!(csv_text("Juan"), "Juan");
        assert_eq!(csv_text("Dela Cruz, Juan"), "\"Dela Cruz, Juan\"");
        assert_eq!(csv_text("2\" nail"), "\"2\"\" nail\"");
        assert_eq!(csv_text("=HYPERLINK(\"x\")"), "\"'=HYPERLINK(\"\"x\"\")\"");
        assert_eq!(csv_text("-5"), "'-5");
        assert_eq!(csv_text("Ñiño"), "Ñiño");
    }

    #[test]
    fn csv_numbers_are_plain() {
        assert_eq!(csv_money(123_456), "1234.56");
        assert_eq!(csv_money(5), "0.05");
        assert_eq!(csv_money(-250), "-2.50");
        assert_eq!(csv_qty(2.0), "2");
        assert_eq!(csv_qty(2.5), "2.5");
        assert_eq!(csv_qty(6.667), "6.667");
    }

    #[test]
    fn export_names_are_safe() {
        assert_eq!(
            export_file_name(ExportKind::Sales, "2026-12").unwrap(),
            "sales-2026-12.csv"
        );
        assert_eq!(
            export_file_name(ExportKind::Items, "2026").unwrap(),
            "items-sold-2026.csv"
        );
        assert_eq!(
            export_file_name(ExportKind::Expenses, "2026-12").unwrap(),
            "expenses-2026-12.csv"
        );
        assert!(export_file_name(ExportKind::Sales, "../x").is_err());
        assert!(export_file_name(ExportKind::Sales, "").is_err());
        assert!(export_file_name(ExportKind::Sales, "2026/12").is_err());
        assert_eq!(
            export_file_name(ExportKind::SalesEntry, "20261201-20261204").unwrap(),
            "sales-entry-20261201-20261204.csv"
        );
    }
}
