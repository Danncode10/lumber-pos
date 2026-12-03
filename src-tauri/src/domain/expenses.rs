//! Expenses: money the store paid out (electricity, rent, stock bought for resale…).
//! A "Stock purchase" can list the products bought: their quantities are added to stock and
//! the amount is worked out from quantity × cost.

use super::money::{Cents, MAX_CENTS, line_total};
use crate::error::{AppError, AppResult};
use serde::{Deserialize, Serialize};

/// The expense kind that adds what was bought to stock.
pub const STOCK_PURCHASE: &str = "Stock purchase";

/// Expense kinds, in the order the form lists them.
pub const EXPENSE_CATEGORIES: &[&str] = &[
    STOCK_PURCHASE,
    "Electricity",
    "Water",
    "Rent",
    "Salaries & wages",
    "Transport & delivery",
    "Internet & phone",
    "Repairs & maintenance",
    "Taxes & permits",
    "Supplies",
    "Other",
];

#[derive(Debug, Clone, Copy, PartialEq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExpenseItemInput {
    pub product_id: i64,
    pub qty: f64,
    /// What the store paid for one unit. Ignored when `line_total_cents` is given.
    #[serde(default)]
    pub unit_cost_cents: Cents,
    /// What the store paid for the whole line (e.g. ₱2,808 for 20 tapes), when the receipt
    /// shows that instead of the price of one. The cost of one is then worked out from it.
    #[serde(default)]
    pub line_total_cents: Option<Cents>,
}

/// The cost of one and of the whole line, whichever way it was typed.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LineCost {
    pub unit_cost_cents: Cents,
    pub line_total_cents: Cents,
}

/// What the form shows while typing: each line's costs (None while not filled in) and the total.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ItemsQuote {
    pub lines: Vec<Option<LineCost>>,
    pub total_cents: Cents,
}

/// A line's costs, or None if its quantity or cost isn't a usable number yet.
pub fn line_cost(item: &ExpenseItemInput) -> Option<LineCost> {
    let qty = round_qty(item.qty);
    if !qty.is_finite() || qty <= 0.0 {
        return None;
    }
    match item.line_total_cents {
        Some(total) if (0..=MAX_CENTS).contains(&total) => {
            #[allow(clippy::cast_possible_truncation, clippy::cast_precision_loss)]
            let unit = (total as f64 / qty).round() as Cents;
            Some(LineCost {
                unit_cost_cents: unit,
                line_total_cents: total,
            })
        }
        Some(_) => None,
        None if (0..=MAX_CENTS).contains(&item.unit_cost_cents) => Some(LineCost {
            unit_cost_cents: item.unit_cost_cents,
            line_total_cents: line_total(item.unit_cost_cents, qty),
        }),
        None => None,
    }
}

#[derive(Debug, Clone, PartialEq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExpenseInput {
    /// When it was paid (ms since 1970). The screen sends the chosen day.
    pub spent_at: i64,
    pub category: String,
    #[serde(default)]
    pub note: String,
    /// Ignored when `items` is not empty: the amount is then the sum of the items.
    #[serde(default)]
    pub amount_cents: Cents,
    #[serde(default)]
    pub items: Vec<ExpenseItemInput>,
}

/// A checked expense. Item quantities are checked against each product's unit when saving.
#[derive(Debug, Clone, PartialEq)]
pub struct CleanExpense {
    pub spent_at: i64,
    pub category: String,
    pub note: String,
    pub amount_cents: Cents,
    /// `(item, line total)`.
    pub items: Vec<(ExpenseItemInput, Cents)>,
}

/// Quantity rounded like stock quantities (3 decimals).
fn round_qty(qty: f64) -> f64 {
    (qty * 1000.0).round() / 1000.0
}

/// What a list of products bought costs in all (the form's running total). Lines that aren't
/// filled in yet (no quantity, bad numbers) count as 0.
pub fn items_quote(items: &[ExpenseItemInput]) -> ItemsQuote {
    let lines: Vec<Option<LineCost>> = items.iter().map(line_cost).collect();
    let total_cents = lines.iter().flatten().map(|l| l.line_total_cents).sum();
    ItemsQuote { lines, total_cents }
}

/// Most products one stock purchase can list.
pub const MAX_ITEMS: usize = 200;

pub fn validate(input: &ExpenseInput) -> AppResult<CleanExpense> {
    let category = EXPENSE_CATEGORIES
        .iter()
        .find(|c| c.eq_ignore_ascii_case(input.category.trim()))
        .ok_or_else(|| AppError::invalid("Choose what the expense was for."))?
        .to_string();
    if input.spent_at <= 0 {
        return Err(AppError::invalid("Pick the date it was paid."));
    }
    let note: String = input
        .note
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .chars()
        .take(200)
        .collect();
    if !input.items.is_empty() && category != STOCK_PURCHASE {
        return Err(AppError::invalid(
            "Only a stock purchase can list products.",
        ));
    }
    if input.items.len() > MAX_ITEMS {
        return Err(AppError::invalid(format!(
            "A purchase can list at most {MAX_ITEMS} products. Split it in two."
        )));
    }
    let mut items = Vec::with_capacity(input.items.len());
    for item in &input.items {
        if items
            .iter()
            .any(|(i, _): &(ExpenseItemInput, Cents)| i.product_id == item.product_id)
        {
            return Err(AppError::invalid(
                "A product is listed twice. Put the whole quantity on one line.",
            ));
        }
        if !item.qty.is_finite() || item.qty <= 0.0 {
            return Err(AppError::invalid(
                "Each quantity bought must be more than 0.",
            ));
        }
        let cost = line_cost(item)
            .ok_or_else(|| AppError::invalid("Each cost must be between ₱0 and ₱10,000,000."))?;
        // Same rounding as stock quantities (3 decimals), so the amount matches what is stored.
        items.push((
            ExpenseItemInput {
                qty: round_qty(item.qty),
                unit_cost_cents: cost.unit_cost_cents,
                line_total_cents: Some(cost.line_total_cents),
                ..*item
            },
            cost.line_total_cents,
        ));
    }
    let amount_cents = if items.is_empty() {
        input.amount_cents
    } else {
        items.iter().map(|(_, total)| total).sum()
    };
    if amount_cents <= 0 || amount_cents > MAX_CENTS {
        return Err(AppError::invalid(if items.is_empty() {
            "Enter the amount paid (more than ₱0)."
        } else {
            "Enter what you paid for the products (more than ₱0 in all)."
        }));
    }
    Ok(CleanExpense {
        spent_at: input.spent_at,
        category,
        note,
        amount_cents,
        items,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn bill() -> ExpenseInput {
        ExpenseInput {
            spent_at: 1_796_054_400_000,
            category: "electricity".into(),
            note: "  Meralco   November ".into(),
            amount_cents: 450_000,
            items: vec![],
        }
    }

    #[test]
    fn a_bill_keeps_its_amount_and_tidies_the_note() {
        let e = validate(&bill()).unwrap();
        assert_eq!(e.category, "Electricity");
        assert_eq!(e.note, "Meralco November");
        assert_eq!(e.amount_cents, 450_000);
    }

    #[test]
    fn a_stock_purchase_adds_up_its_items() {
        let e = validate(&ExpenseInput {
            category: STOCK_PURCHASE.into(),
            amount_cents: 1, // ignored
            items: vec![
                ExpenseItemInput {
                    product_id: 1,
                    qty: 10.0,
                    unit_cost_cents: 24_000,
                    line_total_cents: None,
                },
                ExpenseItemInput {
                    product_id: 2,
                    qty: 2.5,
                    unit_cost_cents: 7_000,
                    line_total_cents: None,
                },
            ],
            ..bill()
        })
        .unwrap();
        assert_eq!(e.amount_cents, 240_000 + 17_500);
        assert_eq!(e.items[1].1, 17_500);
    }

    #[test]
    fn running_total_skips_lines_not_filled_in() {
        let line = |qty: f64, unit_cost_cents| ExpenseItemInput {
            product_id: 1,
            qty,
            unit_cost_cents,
            line_total_cents: None,
        };
        let q = items_quote(&[line(10.0, 24_000), line(0.0, 500), line(f64::NAN, 1)]);
        assert_eq!(q.total_cents, 240_000);
        assert_eq!(q.lines[1], None);
        assert_eq!(items_quote(&[line(1.0005, 10_000)]).total_cents, 10_010);
    }

    #[test]
    fn the_cost_of_the_whole_line_works_out_the_cost_of_one() {
        let item = ExpenseItemInput {
            product_id: 1,
            qty: 20.0,
            unit_cost_cents: 0,
            line_total_cents: Some(280_800), // ₱2,808 for 20
        };
        assert_eq!(
            line_cost(&item),
            Some(LineCost {
                unit_cost_cents: 14_040,
                line_total_cents: 280_800
            })
        );
        // The typed total is kept exactly, even when it doesn't divide evenly.
        let e = validate(&ExpenseInput {
            category: STOCK_PURCHASE.into(),
            items: vec![ExpenseItemInput {
                qty: 3.0,
                line_total_cents: Some(100_000),
                ..item
            }],
            ..bill()
        })
        .unwrap();
        assert_eq!(e.amount_cents, 100_000);
        assert_eq!(e.items[0].0.unit_cost_cents, 33_333);
    }

    #[test]
    fn mistakes_are_refused() {
        let item = ExpenseItemInput {
            product_id: 1,
            qty: 1.0,
            unit_cost_cents: 100,
            line_total_cents: None,
        };
        let bad = [
            ExpenseInput {
                category: "Snacks".into(),
                ..bill()
            },
            ExpenseInput {
                amount_cents: 0,
                ..bill()
            },
            ExpenseInput {
                spent_at: 0,
                ..bill()
            },
            ExpenseInput {
                items: vec![item],
                ..bill()
            }, // products on a non-purchase
            ExpenseInput {
                category: STOCK_PURCHASE.into(),
                items: vec![item, item],
                ..bill()
            },
            ExpenseInput {
                category: STOCK_PURCHASE.into(),
                items: vec![ExpenseItemInput { qty: 0.0, ..item }],
                ..bill()
            },
            ExpenseInput {
                category: STOCK_PURCHASE.into(),
                items: vec![ExpenseItemInput {
                    unit_cost_cents: 0,
                    ..item
                }],
                ..bill()
            }, // ₱0 in all
        ];
        for input in &bad {
            assert!(validate(input).is_err(), "{input:?}");
        }
    }

    #[test]
    fn a_stock_purchase_without_items_is_just_an_amount() {
        let e = validate(&ExpenseInput {
            category: STOCK_PURCHASE.into(),
            ..bill()
        })
        .unwrap();
        assert!(e.items.is_empty());
        assert_eq!(e.amount_cents, 450_000);
    }
}
