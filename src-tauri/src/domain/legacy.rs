//! Import from the store's old back-office system (see `docs/OLD-SYSTEM.md`).
//!
//! The old program keeps its products in a SQL Server table, `stock_mstr`. It is exported with
//! SQL Server's own `bcp` tool as plain text: one product per line, fields separated by `|`, no
//! header, in the fixed column order of [`STOCK_COLUMNS`] (the export command selects exactly
//! these). The category list (`category` table: code, description) is exported the same way.
//!
//! These are pure cleaning rules. Nothing is guessed: anything changed or left out is listed
//! as an issue so the owner can check it before importing.

use super::catalog::{MAX_CATEGORY_LEN, next_sku};
use super::money::{Cents, MAX_CENTS};
use super::products::{PriceLevels, clean_location};
use crate::error::{AppError, AppResult};
use serde::Serialize;
use std::collections::{HashMap, HashSet};

/// Column order of the product export (their names, as in the old database).
pub const STOCK_COLUMNS: &[&str] = &[
    "stock_code",
    "stock_desc",
    "stock_categ",
    "stock_um",
    "stock_qty",
    "unit_price",
    "list_price_g",
    "price_b",
    "price_c",
    "price_d",
    "price_e",
    "stante",
    "actv",
];

/// Column order of the category export.
pub const CATEGORY_COLUMNS: &[&str] = &["catcode", "catdesc"];

/// Column order of the customer table `c1` (Customer's Entry), as its full export writes it. The
/// supplier table `s1` (Supplier's Entry) has the same columns, with `sid` first.
pub const CUSTOMER_COLUMNS: &[&str] = &[
    "cid", "cpy", "camt", "cnm", "ad", "ctc", "cl", "ptot", "lc", "actv",
];
/// Longest Cust. no / supplier code and Contact no kept.
const MAX_PARTY_CODE: usize = 20;
const MAX_PARTY_CONTACT: usize = 60;
/// Longest customer name and address kept (the same limits as Customer Sales Entry).
const MAX_CUSTOMER_NAME: usize = 80;
const MAX_CUSTOMER_ADDRESS: usize = 120;

/// More lines than this is not a product list: refuse rather than freeze the screen.
pub const MAX_LINES: usize = 50_000;

/// Prefix of the item codes given to products whose old code is missing, unusable or taken twice.
pub const GIVEN_CODE_PREFIX: &str = "OLD";

const MAX_NAME_LEN: usize = 120;
const MAX_SKU_LEN: usize = 32;
const MAX_STOCK: f64 = 10_000_000.0;

/// One product as it will be saved.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportProduct {
    /// Line in the export file (1 = first line), to find it again.
    pub line: usize,
    pub sku: String,
    pub name: String,
    pub category: String,
    pub unit: String,
    /// Their Cash Price (`list_price_g`), as stored.
    pub price_cents: Cents,
    /// Their "Unit Price" (`unit_price`), which is what the store paid.
    pub cost_cents: Cents,
    /// Their Stock on Hand, 0 when it is NaN (see `stock_counted`).
    pub stock: f64,
    /// False = NaN (not counted yet): their Stock on Hand was blank, unreadable or below zero.
    pub stock_counted: bool,
    /// `actv = 'N'` in the old system: kept, but hidden from selling.
    pub active: bool,
    /// Credit (`price_b`), Price A (`price_c`), Price B (`price_d`), as stored: the columns their
    /// Stock Maintenance screen saves those boxes into.
    pub levels: PriceLevels,
    /// Their Stante Location (`stante`), tidied; empty when missing or too long.
    pub location: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum IssueKind {
    /// The line was left out.
    Skipped,
    /// The product got a new item code (`OLD-0001`…).
    CodeGiven,
    /// The unit was missing or unknown and became `pc`.
    UnitChanged,
    /// Stock on Hand blank, unreadable or below zero: imported as NaN (not counted yet).
    NegativeStock,
    /// No Cash Price yet (₱0).
    NoPrice,
    /// A number could not be read and became 0.
    BadNumber,
    /// Text was longer than the app allows and was shortened.
    Shortened,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportIssue {
    pub line: usize,
    pub kind: IssueKind,
    /// The old item code (or the description when there is no code), to find the product.
    pub item: String,
    pub message: String,
}

/// Everything the import would do, before anything is saved.
#[derive(Debug, Clone, Default, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportPlan {
    pub products: Vec<ImportProduct>,
    /// Active customers from `c1` (optional file), for the CUSTOMER suggestions.
    pub customers: Vec<ImportCustomer>,
    /// Suppliers from the old `s1` table (Supplier's Entry), when that file was chosen.
    pub suppliers: Vec<ImportCustomer>,
    /// Categories the products use, in first-seen order.
    pub categories: Vec<String>,
    pub issues: Vec<ImportIssue>,
}

/// Pesos as the export writes them ("1250", "1250.5", "1250.5000", "-3.25") → centavos,
/// rounded half away from zero. Exponent forms ("1.25E+3") are read too. `None` if unreadable.
pub fn parse_pesos(raw: &str) -> Option<Cents> {
    let s = raw.trim().replace(',', "");
    if s.is_empty() {
        return Some(0);
    }
    let (neg, body) = match s.strip_prefix('-') {
        Some(rest) => (true, rest),
        None => (false, s.strip_prefix('+').unwrap_or(&s)),
    };
    let (whole, frac) = body.split_once('.').unwrap_or((body, ""));
    let digits = |t: &str| t.chars().all(|c| c.is_ascii_digit());
    if (whole.is_empty() && frac.is_empty()) || !digits(whole) || !digits(frac) {
        // Not a plain decimal: try a float form (only used for small amounts).
        let v: f64 = s.parse().ok()?;
        if !v.is_finite() || v.abs() > 1e12 {
            return None;
        }
        #[allow(clippy::cast_possible_truncation)]
        return Some((v * 100.0).round() as Cents);
    }
    if whole.len() > 12 {
        return None;
    }
    let pesos: Cents = if whole.is_empty() {
        0
    } else {
        whole.parse().ok()?
    };
    let mut f = frac.chars().map(|c| Cents::from(c as u8 - b'0'));
    let tenths = f.next().unwrap_or(0);
    let hundredths = f.next().unwrap_or(0);
    let round_up = f.next().unwrap_or(0) >= 5;
    let cents = pesos * 100 + tenths * 10 + hundredths + Cents::from(round_up);
    Some(if neg { -cents } else { cents })
}

/// A quantity ("12", "12.50", "-3") rounded to 3 decimals. Empty means 0. `None` if unreadable.
pub fn parse_qty(raw: &str) -> Option<f64> {
    let s = raw.trim().replace(',', "");
    if s.is_empty() {
        return Some(0.0);
    }
    let v: f64 = s.parse().ok()?;
    if !v.is_finite() || v.abs() > MAX_STOCK {
        return None;
    }
    Some((v * 1000.0).round() / 1000.0)
}

/// Their unit (Um, up to 3 letters, typed freely) → one of our units. Spellings only: a unit is
/// never converted into another (yards stay yards). `None` when it is not known.
pub fn map_unit(raw: &str) -> Option<&'static str> {
    let u = raw.trim().trim_end_matches('.').to_ascii_uppercase();
    Some(match u.as_str() {
        "PCS" | "PC" | "PCE" | "PIECE" | "PIECES" | "EA" => "pc",
        "LTR" | "LTRS" | "L" | "LT" | "LITER" | "LITRE" => "L",
        "MTR" | "MTRS" | "M" | "METER" | "METRE" => "m",
        "KLS" | "KL" | "KGS" | "KG" | "KILO" | "KILOS" => "kg",
        "SET" | "SETS" => "set",
        "ROL" | "RL" | "ROLL" | "ROLLS" => "roll",
        "BFT" | "BF" | "BDFT" => "bd ft",
        "FT" | "FEET" => "ft",
        "BOX" | "BXS" | "BOXES" => "box",
        "GAL" | "GALS" => "gal",
        "PRS" | "PR" | "PAIR" => "pair",
        "SHT" | "SHEET" | "SHEETS" => "sheet",
        "SCK" | "SACK" | "SACKS" => "sack",
        "LGT" | "LENGTH" => "length",
        "CAN" | "CANS" => "can",
        "BTL" | "BOT" | "BOTTLE" => "bottle",
        "YRD" | "YD" | "YDS" | "YARD" => "yd",
        "LOA" | "LOAD" => "load",
        "BAG" | "BAGS" => "bag",
        "PCK" | "PK" | "PAK" | "PACK" => "pack",
        "CU M" | "CUM" => "cu m",
        _ => return None,
    })
}

fn squeeze(raw: &str) -> String {
    raw.split_whitespace().collect::<Vec<_>>().join(" ")
}

fn shorten(text: &str, max: usize) -> (String, bool) {
    if text.chars().count() > max {
        (
            text.chars()
                .take(max)
                .collect::<String>()
                .trim_end()
                .to_string(),
            true,
        )
    } else {
        (text.to_string(), false)
    }
}

fn usable_sku(code: &str) -> bool {
    !code.is_empty()
        && code.chars().count() <= MAX_SKU_LEN
        && code
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || "-_./".contains(c))
}

/// Lines of an export: `(line number, fields)`, skipping blank lines and a header line.
fn rows(text: &str, header: &str) -> AppResult<Vec<(usize, Vec<String>)>> {
    let mut out = Vec::new();
    for (i, line) in text.lines().enumerate() {
        let line = line.trim_end_matches('\r');
        if line.trim().is_empty() {
            continue;
        }
        let fields: Vec<String> = line.split('|').map(str::to_string).collect();
        if out.is_empty() && fields[0].trim().eq_ignore_ascii_case(header) {
            continue;
        }
        out.push((i + 1, fields));
        if out.len() > MAX_LINES {
            return Err(AppError::invalid(format!(
                "That file has more than {MAX_LINES} lines. Choose the stock_mstr export."
            )));
        }
    }
    Ok(out)
}

/// The category list: their code (upper case) → its description.
pub fn parse_categories(text: &str) -> AppResult<HashMap<String, String>> {
    let mut map = HashMap::new();
    for (_, f) in rows(text, CATEGORY_COLUMNS[0])? {
        if f.len() < 2 {
            continue;
        }
        let code = f[0].trim().to_uppercase();
        let name = squeeze(&f[1]);
        if !code.is_empty() && !name.is_empty() {
            map.entry(code).or_insert(name);
        }
    }
    Ok(map)
}

/// Read the exports and work out every product to save, and every issue to show first.
pub fn plan(stock_text: &str, categories_text: Option<&str>) -> AppResult<ImportPlan> {
    let categories = match categories_text {
        Some(t) => parse_categories(t)?,
        None => HashMap::new(),
    };
    let lines = rows(stock_text, STOCK_COLUMNS[0])?;
    if lines.is_empty() {
        return Err(AppError::invalid("That file has no products in it."));
    }

    // Codes that can be kept as they are, so a given code never takes one of them.
    let real_codes: HashSet<String> = lines
        .iter()
        .filter(|(_, f)| f.len() == STOCK_COLUMNS.len())
        .map(|(_, f)| f[0].trim().to_uppercase())
        .filter(|c| usable_sku(c))
        .collect();

    let mut plan = ImportPlan::default();
    let mut used: HashSet<String> = HashSet::new();
    let mut given: Vec<String> = Vec::new();
    let mut seen_categories: HashSet<String> = HashSet::new();

    for (line, f) in lines {
        let old_code = f[0].trim().to_uppercase();
        let mut issue = |kind: IssueKind, item: &str, message: String| {
            plan.issues.push(ImportIssue {
                line,
                kind,
                item: item.to_string(),
                message,
            });
        };
        if f.len() != STOCK_COLUMNS.len() {
            issue(
                IssueKind::Skipped,
                &old_code,
                format!(
                    "Skipped: the line has {} fields instead of {}.",
                    f.len(),
                    STOCK_COLUMNS.len()
                ),
            );
            continue;
        }
        let (name, long_name) = shorten(&squeeze(&f[1]), MAX_NAME_LEN);
        let item = if old_code.is_empty() {
            name.clone()
        } else {
            old_code.clone()
        };
        if name.is_empty() {
            issue(IssueKind::Skipped, &item, "Skipped: no description.".into());
            continue;
        }
        if long_name {
            issue(
                IssueKind::Shortened,
                &item,
                format!("Description shortened to {MAX_NAME_LEN} characters."),
            );
        }

        // Item code: theirs when it is usable and not taken yet, otherwise a given one.
        let sku = if usable_sku(&old_code) && !used.contains(&old_code) {
            old_code.clone()
        } else {
            let code = next_sku(GIVEN_CODE_PREFIX, given.iter().map(String::as_str));
            let code = if real_codes.contains(&code) {
                // Extremely unlikely: their own data already uses OLD-000x. Skip past it.
                next_sku(
                    GIVEN_CODE_PREFIX,
                    given
                        .iter()
                        .map(String::as_str)
                        .chain(real_codes.iter().map(String::as_str)),
                )
            } else {
                code
            };
            let why = if old_code.is_empty() {
                "No item code".to_string()
            } else if used.contains(&old_code) {
                format!("Item code {old_code} is used twice")
            } else {
                format!("Item code {old_code} has characters the app can't use")
            };
            issue(IssueKind::CodeGiven, &item, format!("{why}: given {code}."));
            given.push(code.clone());
            code
        };
        used.insert(sku.clone());

        let raw_category = f[2].trim();
        let category_name = categories
            .get(&raw_category.to_uppercase())
            .cloned()
            .unwrap_or_else(|| squeeze(raw_category));
        let (category, long_cat) = shorten(
            if category_name.is_empty() {
                "Others"
            } else {
                &category_name
            },
            MAX_CATEGORY_LEN,
        );
        if long_cat {
            issue(
                IssueKind::Shortened,
                &item,
                format!("Category shortened to {MAX_CATEGORY_LEN} characters."),
            );
        }

        let raw_unit = f[3].trim();
        let unit = match map_unit(raw_unit) {
            Some(u) => u,
            None => {
                let message = if raw_unit.is_empty() {
                    "No unit: set to pc.".to_string()
                } else {
                    format!("Unit \"{raw_unit}\" is not known: set to pc. Check it.")
                };
                issue(IssueKind::UnitChanged, &item, message);
                "pc"
            }
        };

        // Blank, unreadable or below zero: nobody knows the stock, so it is NaN until counted
        // (owner, 2026-12-06), never a guessed 0 or a minus number.
        let (stock, stock_counted) = match parse_qty(&f[4]) {
            Some(q) if q >= 0.0 => (q, true),
            Some(q) => {
                issue(
                    IssueKind::NegativeStock,
                    &item,
                    format!(
                        "Stock on Hand is below zero ({q}): imported as NaN (not counted yet)."
                    ),
                );
                (0.0, false)
            }
            None => {
                let raw = f[4].trim();
                issue(
                    IssueKind::NegativeStock,
                    &item,
                    if raw.is_empty() {
                        "Stock on Hand is blank: imported as NaN (not counted yet).".to_string()
                    } else {
                        format!(
                            "Stock on Hand \"{raw}\" can't be read: imported as NaN (not counted yet)."
                        )
                    },
                );
                (0.0, false)
            }
        };

        let mut money = |raw: &str, what: &str| -> Cents {
            match parse_pesos(raw) {
                Some(c) if (0..=MAX_CENTS).contains(&c) => c,
                Some(c) if c < 0 => {
                    issue(
                        IssueKind::BadNumber,
                        &item,
                        format!("{what} is below zero ({}): set to 0.", raw.trim()),
                    );
                    0
                }
                _ => {
                    issue(
                        IssueKind::BadNumber,
                        &item,
                        format!("{what} \"{}\" can't be read: set to 0.", raw.trim()),
                    );
                    0
                }
            }
        };
        let cost_cents = money(&f[5], "Unit Price (cost)");
        let price_cents = money(&f[6], "Cash Price");
        let levels = PriceLevels {
            credit_cents: money(&f[7], "Credit"),
            price_a_cents: money(&f[8], "Price A"),
            price_b_cents: money(&f[9], "Price B"),
        };
        let location = match clean_location(&f[11]) {
            Ok(l) => l,
            Err(_) => {
                issue(
                    IssueKind::Shortened,
                    &item,
                    format!("Stante \"{}\" is too long: left empty.", f[11].trim()),
                );
                String::new()
            }
        };
        let active = !f[12].trim().eq_ignore_ascii_case("N");
        if price_cents == 0 && active {
            issue(IssueKind::NoPrice, &item, "No Cash Price yet.".into());
        }

        if seen_categories.insert(category.to_lowercase()) {
            plan.categories.push(category.clone());
        }
        plan.products.push(ImportProduct {
            line,
            sku,
            name,
            category,
            unit: unit.to_string(),
            price_cents,
            cost_cents,
            stock,
            stock_counted,
            active,
            levels,
            location,
        });
    }
    Ok(plan)
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportCustomer {
    /// Cust. no (`cid`), or the supplier's code (`sid`).
    pub code: String,
    pub name: String,
    pub address: String,
    /// Contact no (`ctc`).
    pub contact: String,
    /// Credit Limit (`cl`), customers only; 0 = none.
    pub credit_limit_cents: Cents,
}

/// Which old table a party file is: Customer's Entry (`c1`) or Supplier's Entry (`s1`).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum PartyKind {
    Customer,
    Supplier,
}

impl PartyKind {
    fn word(self) -> &'static str {
        match self {
            Self::Customer => "customer",
            Self::Supplier => "supplier",
        }
    }
}

/// Lines of the customer export: the table dump (fields `|~|`, rows end in `|~~|`, as EXPORT.BAT
/// writes every table) or plain `|`-separated lines.
fn customer_rows(text: &str) -> AppResult<Vec<(usize, Vec<String>)>> {
    if !text.contains("|~|") {
        return rows(text, CUSTOMER_COLUMNS[0]);
    }
    let mut out = Vec::new();
    for (i, row) in text.split("|~~|").enumerate() {
        let row = row.trim_start_matches(['\r', '\n']);
        if row.trim().is_empty() {
            continue;
        }
        out.push((i + 1, row.split("|~|").map(str::to_string).collect()));
        if out.len() > MAX_LINES {
            return Err(AppError::invalid(format!(
                "That file has more than {MAX_LINES} lines. Choose the c1 or s1 export."
            )));
        }
    }
    Ok(out)
}

/// Add the customers of the old `c1` table to the plan: Cust. no, company name (`cpy`), address,
/// Contact no and Credit Limit. Inactive customers (`actv` not Y) are left out, like the old screen's
/// list; the same name twice is kept once. Every change is listed as an issue.
pub fn add_customers(plan: &mut ImportPlan, text: &str) -> AppResult<()> {
    plan.customers = parties(&mut plan.issues, text, PartyKind::Customer)?;
    Ok(())
}

/// The same for the suppliers of the old `s1` table (Supplier's Entry); they have no credit limit.
pub fn add_suppliers(plan: &mut ImportPlan, text: &str) -> AppResult<()> {
    plan.suppliers = parties(&mut plan.issues, text, PartyKind::Supplier)?;
    Ok(())
}

fn parties(
    issues: &mut Vec<ImportIssue>,
    text: &str,
    kind: PartyKind,
) -> AppResult<Vec<ImportCustomer>> {
    let word = kind.word();
    let lines = customer_rows(text)?;
    if lines.is_empty() {
        return Err(AppError::invalid(format!(
            "That {word} file has no {word}s in it."
        )));
    }
    let mut out = Vec::new();
    let mut seen: HashSet<String> = HashSet::new();
    let mut inactive = 0;
    for (line, f) in lines {
        let raw_name = f.get(1).map_or("", String::as_str);
        let item = squeeze(raw_name);
        if f.len() != CUSTOMER_COLUMNS.len() {
            issues.push(ImportIssue {
                line,
                kind: IssueKind::Skipped,
                item,
                message: format!(
                    "{} line has {} columns instead of {}; left out.",
                    capital(word),
                    f.len(),
                    CUSTOMER_COLUMNS.len()
                ),
            });
            continue;
        }
        if !f[9].trim().eq_ignore_ascii_case("Y") {
            inactive += 1;
            continue;
        }
        if item.is_empty() {
            issues.push(ImportIssue {
                line,
                kind: IssueKind::Skipped,
                item: f[0].trim().to_string(),
                message: format!("{} without a name; left out.", capital(word)),
            });
            continue;
        }
        let (name, cut) = shorten(&item, MAX_CUSTOMER_NAME);
        if cut {
            issues.push(ImportIssue {
                line,
                kind: IssueKind::Shortened,
                item: item.clone(),
                message: format!(
                    "{} name shortened to {MAX_CUSTOMER_NAME} characters.",
                    capital(word)
                ),
            });
        }
        let (address, cut) = shorten(&squeeze(&f[4]), MAX_CUSTOMER_ADDRESS);
        if cut {
            issues.push(ImportIssue {
                line,
                kind: IssueKind::Shortened,
                item: name.clone(),
                message: format!("Address shortened to {MAX_CUSTOMER_ADDRESS} characters."),
            });
        }
        if !seen.insert(name.to_lowercase()) {
            issues.push(ImportIssue {
                line,
                kind: IssueKind::Skipped,
                item: name,
                message: format!("Same {word} name again; kept the first."),
            });
            continue;
        }
        let code = shorten(&squeeze(&f[0]), MAX_PARTY_CODE).0;
        let contact = shorten(&squeeze(&f[5]), MAX_PARTY_CONTACT).0;
        let credit_limit_cents = match (kind, f[6].trim()) {
            (PartyKind::Supplier, _) | (PartyKind::Customer, "") => 0,
            (PartyKind::Customer, raw) => match parse_pesos(raw) {
                Some(c) if (0..=MAX_CENTS).contains(&c) => c,
                _ => {
                    issues.push(ImportIssue {
                        line,
                        kind: IssueKind::BadNumber,
                        item: name.clone(),
                        message: format!("Credit Limit \"{raw}\" can't be read: set to 0."),
                    });
                    0
                }
            },
        };
        out.push(ImportCustomer {
            code,
            name,
            address,
            contact,
            credit_limit_cents,
        });
    }
    if inactive > 0 {
        log::info!("{word} import: {inactive} inactive {word}s left out");
    }
    Ok(out)
}

fn capital(word: &str) -> String {
    let mut c = word.chars();
    c.next()
        .map(|f| f.to_uppercase().collect::<String>() + c.as_str())
        .unwrap_or_default()
}

/// Most issues sent to the screen (the counts always cover all of them).
pub const MAX_SHOWN_ISSUES: usize = 500;
/// Products shown as a sample in the preview.
pub const SAMPLE_SIZE: usize = 8;

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct IssueCount {
    pub kind: IssueKind,
    pub count: usize,
}

/// What the owner sees before importing.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportPreview {
    pub products: usize,
    pub hidden: usize,
    pub with_stock: usize,
    /// Items whose Stock on Hand comes in as NaN (not counted yet).
    pub not_counted: usize,
    /// Customers that would be added (0 when no customer file was chosen).
    pub customers: usize,
    /// Suppliers that would be added (0 when no supplier file was chosen).
    pub suppliers: usize,
    pub categories: Vec<String>,
    pub sample: Vec<ImportProduct>,
    /// Per kind, in the order of `IssueKind`, only kinds that occur.
    pub issue_counts: Vec<IssueCount>,
    /// The first `MAX_SHOWN_ISSUES` issues, in file order.
    pub issues: Vec<ImportIssue>,
    pub issues_total: usize,
}

pub fn preview(plan: &ImportPlan) -> ImportPreview {
    const ORDER: [IssueKind; 7] = [
        IssueKind::Skipped,
        IssueKind::CodeGiven,
        IssueKind::UnitChanged,
        IssueKind::NegativeStock,
        IssueKind::BadNumber,
        IssueKind::Shortened,
        IssueKind::NoPrice,
    ];
    let issue_counts = ORDER
        .iter()
        .map(|&kind| IssueCount {
            kind,
            count: plan.issues.iter().filter(|i| i.kind == kind).count(),
        })
        .filter(|c| c.count > 0)
        .collect();
    ImportPreview {
        products: plan.products.len(),
        hidden: plan.products.iter().filter(|p| !p.active).count(),
        with_stock: plan.products.iter().filter(|p| p.stock != 0.0).count(),
        not_counted: plan.products.iter().filter(|p| !p.stock_counted).count(),
        customers: plan.customers.len(),
        suppliers: plan.suppliers.len(),
        categories: plan.categories.clone(),
        sample: plan.products.iter().take(SAMPLE_SIZE).cloned().collect(),
        issue_counts,
        issues: plan.issues.iter().take(MAX_SHOWN_ISSUES).cloned().collect(),
        issues_total: plan.issues.len(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// One export line: code, description, category, Um, Stock on Hand, Unit Price, Cash Price, actv.
    fn line(f: [&str; 8]) -> String {
        let [code, desc, categ, um, qty, cost, cash, actv] = f;
        format!("{code}|{desc}|{categ}|{um}|{qty}|{cost}|{cash}|0|0|0|0|FRONT001|{actv}")
    }

    #[test]
    fn pesos_become_exact_centavos() {
        assert_eq!(parse_pesos("1250"), Some(125_000));
        assert_eq!(parse_pesos("1250.5"), Some(125_050));
        assert_eq!(parse_pesos("1250.5000"), Some(125_050));
        assert_eq!(parse_pesos("0.125"), Some(13), "half rounds up");
        assert_eq!(parse_pesos("0.124"), Some(12));
        assert_eq!(
            parse_pesos("-3.255"),
            Some(-326),
            "half rounds away from zero"
        );
        assert_eq!(parse_pesos(".5"), Some(50));
        assert_eq!(parse_pesos("1,250.00"), Some(125_000));
        assert_eq!(parse_pesos("  "), Some(0));
        assert_eq!(parse_pesos("1.25E+3"), Some(125_000));
        assert_eq!(parse_pesos("abc"), None);
        assert_eq!(parse_pesos("."), None);
    }

    #[test]
    fn quantities_keep_fractions_and_signs() {
        assert_eq!(parse_qty("12.00"), Some(12.0));
        assert_eq!(parse_qty("-3"), Some(-3.0));
        assert_eq!(parse_qty("2.12345"), Some(2.123));
        assert_eq!(parse_qty(""), Some(0.0));
        assert_eq!(parse_qty("x"), None);
        assert_eq!(parse_qty("1e99"), None);
    }

    #[test]
    fn units_map_spellings_only_never_convert() {
        assert_eq!(map_unit("PCS"), Some("pc"));
        assert_eq!(map_unit(" pc "), Some("pc"));
        assert_eq!(map_unit("KLS"), Some("kg"));
        assert_eq!(map_unit("LTR"), Some("L"));
        assert_eq!(map_unit("BFT"), Some("bd ft"));
        assert_eq!(map_unit("YRD"), Some("yd"), "yards stay yards");
        assert_eq!(map_unit("LOA"), Some("load"));
        assert_eq!(map_unit("ROL"), Some("roll"));
        assert_eq!(map_unit("LM"), None);
        assert_eq!(map_unit(""), None);
    }

    #[test]
    fn every_mapped_unit_is_one_the_app_sells_in() {
        for raw in [
            "PCS", "LTR", "MTR", "KLS", "SET", "ROL", "BFT", "FT", "BOX", "GAL", "PRS", "SHT",
            "SCK", "LGT", "CAN", "BTL", "YRD", "LOA", "BAG", "PCK", "CUM",
        ] {
            let unit = map_unit(raw).unwrap();
            assert!(
                super::super::products::unit_allows_fraction(unit).is_ok(),
                "{raw} → {unit}"
            );
        }
    }

    #[test]
    fn a_clean_line_becomes_a_product() {
        let cats = "TOO|TOOLS\nHAR|HARDWARE\n";
        let text = line([
            "too25661",
            "  CLAW   HAMMER 16oz ",
            "TOO",
            "PCS",
            "12.00",
            "180.0000",
            "250.5000",
            "Y",
        ]);
        let p = plan(&text, Some(cats)).unwrap();
        assert!(p.issues.is_empty(), "{:?}", p.issues);
        assert_eq!(
            p.products,
            vec![ImportProduct {
                line: 1,
                sku: "TOO25661".into(),
                name: "CLAW HAMMER 16oz".into(),
                category: "TOOLS".into(),
                unit: "pc".into(),
                price_cents: 25_050,
                cost_cents: 18_000,
                stock: 12.0,
                stock_counted: true,
                active: true,
                levels: PriceLevels::default(),
                location: "FRONT001".into(),
            }]
        );
        assert_eq!(p.categories, vec!["TOOLS".to_string()]);
    }

    #[test]
    fn credit_price_a_price_b_and_stante_come_from_their_columns() {
        // price_b = Credit, price_c = Price A, price_d = Price B (price_e is not on their screen).
        let text = "T1|TEST COUPLING|PVC|PCS|3|7|25|27.5|26|0|99| front 003 |Y\n\
                    T2|TEST ELBOW|PVC|PCS|1|5|9|0|0|0|0|SHELF NUMBER ONE BY THE BACK DOOR NEAR CHB|Y";
        let p = plan(text, None).unwrap();
        let first = &p.products[0];
        assert_eq!(
            (
                first.levels.credit_cents,
                first.levels.price_a_cents,
                first.levels.price_b_cents
            ),
            (2_750, 2_600, 0)
        );
        assert_eq!(first.location, "FRONT 003");
        assert_eq!(p.products[1].location, "");
        assert!(
            p.issues
                .iter()
                .any(|i| i.kind == IssueKind::Shortened && i.message.contains("Stante"))
        );
    }

    #[test]
    fn without_a_category_list_the_code_is_kept_and_empty_means_others() {
        let text = [
            line(["A1", "ITEM A", "TOO", "PCS", "1", "1", "2", "Y"]),
            line(["A2", "ITEM B", "", "PCS", "1", "1", "2", "Y"]),
        ]
        .join("\r\n");
        let p = plan(&text, None).unwrap();
        assert_eq!(p.products[0].category, "TOO");
        assert_eq!(p.products[1].category, "Others");
        assert_eq!(p.categories, vec!["TOO".to_string(), "Others".to_string()]);
    }

    #[test]
    fn missing_bad_or_repeated_codes_get_a_given_code_and_an_issue() {
        let text = [
            line(["", "NO CODE", "TOO", "PCS", "1", "1", "2", "Y"]),
            line(["AB#1", "BAD CODE", "TOO", "PCS", "1", "1", "2", "Y"]),
            line(["X1", "FIRST", "TOO", "PCS", "1", "1", "2", "Y"]),
            line(["x1", "SECOND", "TOO", "PCS", "1", "1", "2", "Y"]),
        ]
        .join("\n");
        let p = plan(&text, None).unwrap();
        let skus: Vec<&str> = p.products.iter().map(|x| x.sku.as_str()).collect();
        assert_eq!(skus, ["OLD-0001", "OLD-0002", "X1", "OLD-0003"]);
        let msgs: Vec<&str> = p.issues.iter().map(|i| i.message.as_str()).collect();
        assert_eq!(
            msgs,
            [
                "No item code: given OLD-0001.",
                "Item code AB#1 has characters the app can't use: given OLD-0002.",
                "Item code X1 is used twice: given OLD-0003.",
            ]
        );
        assert_eq!(
            p.issues[0].item, "NO CODE",
            "no code: the description finds it"
        );
    }

    #[test]
    fn given_codes_never_take_a_code_their_data_already_uses() {
        let text = [
            line(["", "NO CODE", "TOO", "PCS", "1", "1", "2", "Y"]),
            line(["OLD-0001", "THEIRS", "TOO", "PCS", "1", "1", "2", "Y"]),
        ]
        .join("\n");
        let p = plan(&text, None).unwrap();
        assert_eq!(p.products[0].sku, "OLD-0002");
        assert_eq!(p.products[1].sku, "OLD-0001");
    }

    #[test]
    fn problems_are_listed_and_nothing_is_guessed() {
        let text = [
            line(["C1", "NEGATIVE", "TOO", "LM", "-3", "1", "0", "Y"]),
            line(["C2", "HIDDEN NO PRICE", "TOO", "", "x", "-5", "0", "N"]),
            "C3|TOO FEW FIELDS|TOO".to_string(),
            line(["C4", "   ", "TOO", "PCS", "1", "1", "1", "Y"]),
        ]
        .join("\n");
        let p = plan(&text, None).unwrap();
        assert_eq!(p.products.len(), 2);
        // Below zero and unreadable are NaN (not counted yet), never a guessed number.
        assert_eq!(
            (p.products[0].stock, p.products[0].stock_counted),
            (0.0, false)
        );
        assert_eq!(
            (p.products[1].stock, p.products[1].stock_counted),
            (0.0, false)
        );
        assert_eq!(p.products[0].unit, "pc");
        assert!(!p.products[1].active);
        let kinds: Vec<(usize, IssueKind)> = p.issues.iter().map(|i| (i.line, i.kind)).collect();
        assert_eq!(
            kinds,
            [
                (1, IssueKind::UnitChanged),
                (1, IssueKind::NegativeStock),
                (1, IssueKind::NoPrice),
                (2, IssueKind::UnitChanged),
                (2, IssueKind::NegativeStock),
                (2, IssueKind::BadNumber),
                (3, IssueKind::Skipped),
                (4, IssueKind::Skipped),
            ]
        );
        assert!(p.issues[0].message.contains("\"LM\""));
    }

    #[test]
    fn a_header_line_and_blank_lines_are_ignored() {
        let text = format!(
            "{}\n\n{}\n",
            STOCK_COLUMNS.join("|"),
            line(["A1", "ITEM", "TOO", "PCS", "1", "1", "2", "Y"])
        );
        let p = plan(&text, None).unwrap();
        assert_eq!(p.products.len(), 1);
        assert_eq!(p.products[0].line, 3);
    }

    #[test]
    fn an_empty_or_huge_file_is_refused() {
        assert!(plan("\n\n", None).is_err());
        let big = line(["A", "B", "C", "PCS", "1", "1", "1", "Y"]) + "\n";
        assert!(plan(&big.repeat(MAX_LINES + 1), None).is_err());
    }

    #[test]
    fn the_preview_counts_everything_and_groups_issues() {
        let text = [
            line(["A1", "ONE", "TOO", "PCS", "5", "1", "0", "Y"]),
            line(["A2", "TWO", "PAI", "LM", "0", "1", "2", "N"]),
            line(["A3", "THREE", "TOO", "PCS", "-1", "1", "2", "Y"]),
        ]
        .join("\n");
        let pv = preview(&plan(&text, None).unwrap());
        assert_eq!(
            (pv.products, pv.hidden, pv.with_stock, pv.not_counted),
            (3, 1, 1, 1)
        );
        assert_eq!(pv.categories, vec!["TOO".to_string(), "PAI".to_string()]);
        assert_eq!(pv.sample.len(), 3);
        assert_eq!(
            pv.issue_counts,
            vec![
                IssueCount {
                    kind: IssueKind::UnitChanged,
                    count: 1
                },
                IssueCount {
                    kind: IssueKind::NegativeStock,
                    count: 1
                },
                IssueCount {
                    kind: IssueKind::NoPrice,
                    count: 1
                },
            ]
        );
        assert_eq!(pv.issues_total, 3);
    }

    #[test]
    fn customers_come_from_the_c1_dump_active_only_without_duplicates() {
        // cid|~|cpy|~|camt|~|cnm|~|ad|~|ctc|~|cl|~|ptot|~|lc|~|actv, rows end in |~~| (made-up names).
        let dump = [
            "1|~|SAMPLE BUILDERS   |~|0|~|ANA|~|  12 Test St.  |~|0917|~|5000|~|0|~|A|~|Y|~~|\r\n",
            "2|~|Old Closed Shop|~|0|~||~||~||~|0|~|0|~||~|N|~~|\r\n",
            "3|~|sample  builders|~|0|~||~|Other St.|~||~|0|~|0|~||~|Y|~~|\r\n",
            "4|~|   |~|0|~||~||~||~|0|~|0|~||~|Y|~~|\r\n",
            "5|~|TEST HARDWARE|~|0|~|BEN|~||~||~|0|~|0|~||~|Y|~~|\r\n",
        ]
        .concat();
        let mut p = ImportPlan::default();
        add_customers(&mut p, &dump).unwrap();
        assert_eq!(
            p.customers,
            vec![
                ImportCustomer {
                    code: "1".into(),
                    name: "SAMPLE BUILDERS".into(),
                    address: "12 Test St.".into(),
                    contact: "0917".into(),
                    credit_limit_cents: 500_000,
                },
                ImportCustomer {
                    code: "5".into(),
                    name: "TEST HARDWARE".into(),
                    address: String::new(),
                    contact: String::new(),
                    credit_limit_cents: 0,
                },
            ]
        );
        let msgs: Vec<&str> = p.issues.iter().map(|i| i.message.as_str()).collect();
        assert!(
            msgs.iter().any(|m| m.contains("kept the first")),
            "{msgs:?}"
        );
        assert!(
            msgs.iter().any(|m| m.contains("without a name")),
            "{msgs:?}"
        );
        assert_eq!(preview(&p).customers, 2);
        // A plain |-separated file works too; an empty one is refused.
        let mut plain = ImportPlan::default();
        add_customers(
            &mut plain,
            "cid|cpy|camt|cnm|ad|ctc|cl|ptot|lc|actv\n7|TEST STORE|0||Here|||||Y\n",
        )
        .unwrap();
        assert_eq!(plain.customers.len(), 1);
        assert!(add_customers(&mut ImportPlan::default(), " \n").is_err());
    }

    #[test]
    fn suppliers_come_from_the_s1_dump_with_code_and_contact_but_no_credit_limit() {
        // sid|~|cpy|~|camt|~|cnm|~|ad|~|ctc|~|cl|~|ptot|~|lc|~|actv (made-up names).
        let dump = [
            "S01|~|TEST STEEL SUPPLY|~|0|~||~|Port Area|~|8123-4567|~|9999|~|0|~||~|Y|~~|\r\n",
            "S02|~|Closed Supplier|~|0|~||~||~||~|0|~|0|~||~|N|~~|\r\n",
        ]
        .concat();
        let mut p = ImportPlan::default();
        add_suppliers(&mut p, &dump).unwrap();
        assert_eq!(
            p.suppliers,
            vec![ImportCustomer {
                code: "S01".into(),
                name: "TEST STEEL SUPPLY".into(),
                address: "Port Area".into(),
                contact: "8123-4567".into(),
                credit_limit_cents: 0,
            }]
        );
        assert!(p.customers.is_empty());
        assert_eq!(preview(&p).suppliers, 1);
        let err = add_suppliers(&mut ImportPlan::default(), "\n")
            .unwrap_err()
            .user_message();
        assert!(err.contains("no suppliers"), "{err}");
    }
}
