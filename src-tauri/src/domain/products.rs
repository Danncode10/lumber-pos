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
    /// Only this category (any case). `None` = all.
    #[serde(default)]
    pub category: Option<String>,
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
    #[serde(default)]
    pub reorder_level: f64,
    /// Stock on hand when the product is first added. Ignored when editing (use Receive stock).
    #[serde(default)]
    pub initial_stock: f64,
    /// When editing: the stock on hand the owner typed in the edit window. Saved as a physical
    /// count (logged like any count). `None` leaves the stock as it is.
    #[serde(default)]
    pub stock_count: Option<f64>,
    #[serde(default)]
    pub lumber: Option<LumberSpec>,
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
    pub reorder_level: f64,
    pub initial_stock: f64,
    /// Price per board foot VAT included.
    pub lumber: Option<LumberSpec>,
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
    let sku = clean_text(&input.sku, 32, "Item code")?.to_uppercase();
    if !sku
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || "-_./".contains(c))
    {
        return Err(AppError::invalid(
            "Item code can only use letters, numbers and - _ . /",
        ));
    }
    let name = clean_text(&input.name, 120, "Name")?;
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
    unit_allows_fraction(&unit)?;
    check_money(price_cents, "Price")?;
    check_money(input.cost_cents, "Cost")?;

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
        reorder_level: check_level(input.reorder_level, "Reorder level")?,
        initial_stock: check_level(input.initial_stock, "Starting stock")?,
        lumber,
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
            reorder_level: 20.0,
            initial_stock: 100.0,
            stock_count: None,
            lumber: None,
            price_includes_vat: true,
        }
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
    fn whole_units_need_whole_numbers() {
        assert!(check_qty(2.5, "sack").is_err());
        assert_eq!(check_qty(2.5, "kg").unwrap(), 2.5);
        assert_eq!(check_qty(1.2345, "m").unwrap(), 1.235);
        assert!(check_qty(0.0, "kg").is_err());
        assert!(check_qty(f64::INFINITY, "kg").is_err());
    }
}
