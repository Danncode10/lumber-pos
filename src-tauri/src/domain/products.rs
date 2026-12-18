//! Product rules: units, quantities and validation of what the user types in the product form.

use super::catalog::clean_category;
use super::lumber::{self, LumberSpec};
use super::money::{Cents, MAX_CENTS, add_vat, vat_breakdown};
use crate::error::{AppError, AppResult};
use serde::{Deserialize, Serialize};

/// Units sold in Philippine hardware stores, and whether they can be sold in fractions.
pub const UNITS: &[(&str, bool)] = &[
    ("pc", false),
    ("length", false),
    ("sheet", false),
    ("sack", false),
    ("box", false),
    ("roll", false),
    ("set", false),
    ("pair", false),
    ("gal", false),
    // Units the store's old system uses (kept so imported products keep their own unit).
    ("can", false),
    ("bottle", false),
    ("bag", false),
    ("pack", false),
    ("kg", true),
    ("m", true),
    ("ft", true),
    ("bd ft", true),
    ("cu m", true),
    ("L", true),
    ("yd", true),
    ("load", true),
];

pub const MAX_QTY: f64 = 100_000.0;

/// Longest Stante Location (the shelf or rack where an item sits, e.g. FRONT003).
pub const MAX_LOCATION_LEN: usize = 40;

/// The old system's other selling prices, next to the Cash Price: Credit, Price A and Price B.
/// Stored with VAT like the Cash Price; 0 = not set. Sell still charges the Cash Price.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PriceLevels {
    #[serde(default)]
    pub credit_cents: Cents,
    #[serde(default)]
    pub price_a_cents: Cents,
    #[serde(default)]
    pub price_b_cents: Cents,
}

impl PriceLevels {
    /// Each price changed the same way (VAT added, or taken out to show it as typed).
    pub fn map(self, f: impl Fn(Cents) -> Cents) -> Self {
        Self {
            credit_cents: f(self.credit_cents),
            price_a_cents: f(self.price_a_cents),
            price_b_cents: f(self.price_b_cents),
        }
    }
}

/// Most products one page can show (the screens use 50 or 60).
pub const MAX_PAGE: i64 = 200;

/// One page of the product list: search text, an optional category, and where the page starts.
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProductQuery {
    #[serde(default)]
    pub query: String,
    #[serde(default)]
    pub include_inactive: bool,
    /// Only hidden (deleted) items: Utility → View Deleted Item-individual. Wins over `include_inactive`.
    #[serde(default)]
    pub only_inactive: bool,
    /// Only this category (any case). `None` = all.
    #[serde(default)]
    pub category: Option<String>,
    /// Only items shown for sale whose Stock on Hand is NaN (not counted yet): the tablet's To do → Count.
    #[serde(default)]
    pub only_not_counted: bool,
    #[serde(default)]
    pub offset: i64,
    #[serde(default)]
    pub limit: i64,
}

impl ProductQuery {
    /// Offset and page size kept in range (a bad value from the screen never errors).
    pub fn window(&self) -> (i64, i64) {
        let limit = if self.limit <= 0 {
            50
        } else {
            self.limit.min(MAX_PAGE)
        };
        (self.offset.max(0), limit)
    }
}

pub fn unit_allows_fraction(unit: &str) -> AppResult<bool> {
    UNITS
        .iter()
        .find(|(u, _)| *u == unit)
        .map(|(_, f)| *f)
        .ok_or_else(|| AppError::invalid(format!("Unknown unit \"{unit}\".")))
}

/// Check a quantity for a unit: more than 0, at most 3 decimals, whole numbers for pieces/sacks/etc.
pub fn check_qty(qty: f64, unit: &str) -> AppResult<f64> {
    if !qty.is_finite() || qty <= 0.0 || qty > MAX_QTY {
        return Err(AppError::invalid("Quantity must be more than 0."));
    }
    let rounded = (qty * 1000.0).round() / 1000.0;
    if !unit_allows_fraction(unit)? && rounded.fract() != 0.0 {
        return Err(AppError::invalid(format!(
            "Items sold per {unit} need a whole number."
        )));
    }
    Ok(rounded)
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProductInput {
    pub id: Option<i64>,
    pub sku: String,
    pub name: String,
    pub category: String,
    pub unit: String,
    pub price_cents: Cents,
    /// Whether the selling price (or the lumber price per board foot) was typed with VAT in it.
    /// When false, 12% is added before saving: stored prices always include VAT.
    #[serde(default = "yes")]
    pub price_includes_vat: bool,
    #[serde(default)]
    pub cost_cents: Cents,
    /// "Warn when stock is at or below". `None` = NaN: not set yet (no warning until staff type it).
    #[serde(default)]
    pub reorder_level: Option<f64>,
    /// Stock on hand when the product is first added. Ignored when editing (use Receive stock).
    #[serde(default)]
    pub initial_stock: f64,
    /// When editing: the stock on hand the owner typed in the edit window. Saved as a physical
    /// count (logged like any count). `None` leaves the stock as it is.
    #[serde(default)]
    pub stock_count: Option<f64>,
    #[serde(default)]
    pub lumber: Option<LumberSpec>,
    /// Credit, Price A, Price B, typed the same way as the Cash Price (with or without VAT).
    #[serde(default)]
    pub levels: PriceLevels,
    /// Stante Location: the shelf or rack. Empty = not set.
    #[serde(default)]
    pub location: String,
}

fn yes() -> bool {
    true
}

/// The shelf price (VAT included) of a price typed with or without VAT.
pub fn shelf_price(typed: Cents, includes_vat: bool) -> Cents {
    if includes_vat { typed } else { add_vat(typed) }
}

/// What the customer pays for a typed price, and the VAT inside it (the product form's preview).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PriceSplit {
    pub shelf_cents: Cents,
    pub vatable_cents: Cents,
    pub vat_cents: Cents,
}

pub fn price_split(typed: Cents, includes_vat: bool) -> AppResult<PriceSplit> {
    let shelf_cents = shelf_price(typed, includes_vat);
    check_money(shelf_cents, "Price")?;
    let (vatable_cents, vat_cents) = vat_breakdown(shelf_cents);
    Ok(PriceSplit {
        shelf_cents,
        vatable_cents,
        vat_cents,
    })
}

/// A lumber price per board foot typed with or without VAT, as stored (with VAT).
pub fn shelf_spec(spec: LumberSpec, includes_vat: bool) -> LumberSpec {
    LumberSpec {
        rate_cents: shelf_price(spec.rate_cents, includes_vat),
        ..spec
    }
}

/// A validated product, ready to store.
#[derive(Debug, Clone, PartialEq)]
pub struct CleanProduct {
    pub sku: String,
    pub name: String,
    pub category: String,
    pub unit: String,
    /// VAT included, whatever way it was typed.
    pub price_cents: Cents,
    /// How the owner typed it, so the edit window shows it back the same way.
    pub price_has_vat: bool,
    pub cost_cents: Cents,
    /// `None` = NaN: not set yet.
    pub reorder_level: Option<f64>,
    pub initial_stock: f64,
    /// Price per board foot VAT included.
    pub lumber: Option<LumberSpec>,
    /// VAT included, whatever way they were typed.
    pub levels: PriceLevels,
    pub location: String,
}

/// A Stante Location as stored: spaces tidied, upper case like the old system's (FRONT003). May be empty.
pub fn clean_location(raw: &str) -> AppResult<String> {
    let text = raw
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .to_uppercase();
    if text.chars().count() > MAX_LOCATION_LEN {
        return Err(AppError::invalid(format!(
            "Stante Location must be at most {MAX_LOCATION_LEN} characters."
        )));
    }
    Ok(text)
}

fn clean_text(raw: &str, max: usize, what: &str) -> AppResult<String> {
    let text = raw.split_whitespace().collect::<Vec<_>>().join(" ");
    if text.is_empty() {
        return Err(AppError::invalid(format!("{what} is required.")));
    }
    if text.chars().count() > max {
        return Err(AppError::invalid(format!(
            "{what} must be at most {max} characters."
        )));
    }
    Ok(text)
}

fn check_money(cents: Cents, what: &str) -> AppResult<()> {
    if !(0..=MAX_CENTS).contains(&cents) {
        return Err(AppError::invalid(format!(
            "{what} must be between ₱0 and ₱10,000,000."
        )));
    }
    Ok(())
}

pub fn validate(input: &ProductInput) -> AppResult<CleanProduct> {
    let sku = clean_text(&input.sku, 32, "Stock Code")?.to_uppercase();
    if !sku
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || "-_./".contains(c))
    {
        return Err(AppError::invalid(
            "Stock Code can only use letters, numbers and - _ . /",
        ));
    }
    let name = clean_text(&input.name, 120, "Description")?;
    let category = clean_category(&input.category)?;

    // Lumber: sold per piece, price comes from board feet × rate.
    let vat = input.price_includes_vat;
    let lumber = input.lumber.map(|spec| shelf_spec(spec, vat));
    let (unit, price_cents) = match &lumber {
        Some(spec) => ("pc".to_string(), lumber::quote(spec)?.piece_price_cents),
        None => (
            input.unit.trim().to_string(),
            shelf_price(input.price_cents, vat),
        ),
    };
    if unit.is_empty() {
        return Err(AppError::invalid("Um is required."));
    }
    unit_allows_fraction(&unit)?;
    check_money(price_cents, "Price")?;
    // 0 = not known: the old system's items may have it, but nobody saves one that way any more.
    if input.cost_cents == 0 {
        return Err(AppError::invalid("Unit Price is required."));
    }
    check_money(input.cost_cents, "Unit Price")?;
    let levels = input.levels.map(|c| shelf_price(c, vat));
    check_money(levels.credit_cents, "Credit")?;
    check_money(levels.price_a_cents, "Price A")?;
    check_money(levels.price_b_cents, "Price B")?;

    let check_level = |v: f64, what: &str| -> AppResult<f64> {
        if !v.is_finite() || !(0.0..=MAX_QTY).contains(&v) {
            return Err(AppError::invalid(format!("{what} must be 0 or more.")));
        }
        Ok((v * 1000.0).round() / 1000.0)
    };

    Ok(CleanProduct {
        sku,
        name,
        category,
        unit,
        price_cents,
        price_has_vat: vat,
        cost_cents: input.cost_cents,
        reorder_level: input
            .reorder_level
            .map(|v| check_level(v, "Warn when stock is at or below"))
            .transpose()?,
        initial_stock: check_level(input.initial_stock, "Starting stock")?,
        lumber,
        levels,
        location: clean_location(&input.location)?,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn input() -> ProductInput {
        ProductInput {
            id: None,
            sku: " cem-40 ".into(),
            name: "Portland  cement 40kg".into(),
            category: "Cement & Aggregates".into(),
            unit: "sack".into(),
            price_cents: 26_500,
            cost_cents: 24_000,
            reorder_level: Some(20.0),
            initial_stock: 100.0,
            stock_count: None,
            lumber: None,
            price_includes_vat: true,
            levels: PriceLevels {
                credit_cents: 28_000,
                price_a_cents: 27_500,
                price_b_cents: 0,
            },
            location: " front  003 ".into(),
        }
    }

    #[test]
    fn keeps_the_other_prices_and_the_stante() {
        let p = validate(&input()).unwrap();
        assert_eq!(p.location, "FRONT 003");
        assert_eq!(
            (
                p.levels.credit_cents,
                p.levels.price_a_cents,
                p.levels.price_b_cents
            ),
            (28_000, 27_500, 0)
        );
        // Typed without VAT: every price gets the same 12%, and "not set" stays 0.
        let mut i = input();
        i.price_includes_vat = false;
        i.levels.credit_cents = 10_000;
        let p = validate(&i).unwrap();
        assert_eq!((p.levels.credit_cents, p.levels.price_b_cents), (11_200, 0));
        let mut i = input();
        i.levels.price_a_cents = -1;
        assert!(validate(&i).is_err());
        let mut i = input();
        i.location = "X".repeat(MAX_LOCATION_LEN + 1);
        assert!(validate(&i).is_err());
        assert_eq!(clean_location("   ").unwrap(), "");
    }

    #[test]
    fn preview_shows_what_the_customer_pays() {
        let p = price_split(10_000, false).unwrap();
        assert_eq!(
            (p.shelf_cents, p.vatable_cents, p.vat_cents),
            (11_200, 10_000, 1_200)
        );
        assert_eq!(price_split(11_200, true).unwrap(), p);
        assert!(price_split(-5, true).is_err());
    }

    #[test]
    fn a_price_typed_without_vat_is_saved_with_vat() {
        let mut i = input();
        i.price_includes_vat = false;
        i.price_cents = 10_000;
        let p = validate(&i).unwrap();
        assert_eq!((p.price_cents, p.price_has_vat), (11_200, false));
        i.lumber = Some(LumberSpec {
            thickness_in: 2.0,
            width_in: 4.0,
            length_ft: 12.0,
            rate_cents: 5_000,
        });
        let p = validate(&i).unwrap();
        // ₱50.00 per bd ft before VAT → ₱56.00 with VAT × 8 bd ft = ₱448.00 a piece.
        assert_eq!(p.lumber.map(|s| s.rate_cents), Some(5_600));
        assert_eq!((p.price_cents, p.unit.as_str()), (44_800, "pc"));
    }

    #[test]
    fn cleans_a_normal_product() {
        let p = validate(&input()).unwrap();
        assert_eq!(p.sku, "CEM-40");
        assert_eq!(p.name, "Portland cement 40kg");
    }

    #[test]
    fn lumber_price_comes_from_board_feet() {
        let mut i = input();
        i.unit = "kg".into(); // ignored for lumber
        i.price_cents = 1; // ignored for lumber
        i.lumber = Some(LumberSpec {
            thickness_in: 2.0,
            width_in: 4.0,
            length_ft: 10.0,
            rate_cents: 5_500,
        });
        let p = validate(&i).unwrap();
        assert_eq!(p.unit, "pc");
        assert_eq!(p.price_cents, 36_685);
    }

    #[test]
    fn rejects_bad_input() {
        let mut i = input();
        i.sku = "CEM 40!".into();
        assert!(validate(&i).is_err());
        let mut i = input();
        i.unit = "bucket".into();
        assert!(validate(&i).is_err());
        let mut i = input();
        i.price_cents = -1;
        assert!(validate(&i).is_err());
        let mut i = input();
        i.name = "   ".into();
        assert!(validate(&i).is_err());
    }

    #[test]
    fn stock_code_description_um_and_unit_price_are_required() {
        let says = |change: fn(&mut ProductInput)| {
            let mut i = input();
            change(&mut i);
            validate(&i).unwrap_err().to_string()
        };
        assert!(says(|i| i.sku = " ".into()).contains("Stock Code is required."));
        assert!(says(|i| i.name = " ".into()).contains("Description is required."));
        assert!(says(|i| i.unit = " ".into()).contains("Um is required."));
        assert!(says(|i| i.cost_cents = 0).contains("Unit Price is required."));
    }

    #[test]
    fn whole_units_need_whole_numbers() {
        assert!(check_qty(2.5, "sack").is_err());
        assert_eq!(check_qty(2.5, "kg").unwrap(), 2.5);
        assert_eq!(check_qty(1.2345, "m").unwrap(), 1.235);
        assert!(check_qty(0.0, "kg").is_err());
        assert!(check_qty(f64::INFINITY, "kg").is_err());
    }
}
