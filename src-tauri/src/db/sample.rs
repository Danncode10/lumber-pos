//! Development only: fill an empty store with realistic products and about 13 months of sales,
//! so screens and reports can be seen with data. Not compiled into release builds
//! (see `commands::dev`); a client's store always starts empty.
//!
//! Sales go through the real `checkout` (same prices, VAT, stock and slip numbers), then get
//! moved back in time. Random but repeatable: the same seed gives the same store.

use super::products::{self, StockReason};
use super::sales::{self, CartLine, CheckoutInput};
use super::{Db, now_ms};
use crate::domain::lumber::LumberSpec;
use crate::domain::money::Cents;
use crate::domain::products::ProductInput;
use crate::domain::sale::{Discount, DiscountKind, PaymentInput, PaymentMethod};
use crate::error::{AppError, AppResult};
use rusqlite::params;
use serde::Serialize;

const DAY_MS: i64 = 86_400_000;
const HOUR_MS: i64 = 3_600_000;
const DAYS_BACK: i64 = 400;

/// (name, category, unit, price ₱, popularity) or lumber (name, t, w, l, ₱ per bd ft, popularity).
enum Item {
    Unit(&'static str, &'static str, &'static str, f64, u32),
    Lumber(&'static str, f64, f64, f64, f64, u32),
}

const ITEMS: &[Item] = &[
    Item::Lumber("Good lumber 2x2x8", 2.0, 2.0, 8.0, 45.0, 6),
    Item::Lumber("Good lumber 2x3x10", 2.0, 3.0, 10.0, 50.0, 6),
    Item::Lumber("Good lumber 2x4x10", 2.0, 4.0, 10.0, 55.0, 9),
    Item::Lumber("Good lumber 2x6x12", 2.0, 6.0, 12.0, 58.0, 3),
    Item::Lumber("Coco lumber 2x3x10", 2.0, 3.0, 10.0, 28.0, 7),
    Item::Unit(
        "Marine plywood 1/4\" 4x8",
        "Plywood & Boards",
        "sheet",
        520.0,
        5,
    ),
    Item::Unit(
        "Marine plywood 1/2\" 4x8",
        "Plywood & Boards",
        "sheet",
        1050.0,
        4,
    ),
    Item::Unit(
        "Marine plywood 3/4\" 4x8",
        "Plywood & Boards",
        "sheet",
        1650.0,
        2,
    ),
    Item::Unit("Hardiflex 4.5mm 4x8", "Plywood & Boards", "sheet", 480.0, 3),
    Item::Unit(
        "Portland cement 40kg",
        "Cement & Aggregates",
        "sack",
        265.0,
        10,
    ),
    Item::Unit("Washed sand", "Cement & Aggregates", "cu m", 1400.0, 4),
    Item::Unit("Gravel 3/4", "Cement & Aggregates", "cu m", 1600.0, 3),
    Item::Unit("Hollow block 4\"", "Cement & Aggregates", "pc", 16.0, 8),
    Item::Unit(
        "Deformed bar 10mm x 6m",
        "Steel & Rebar",
        "length",
        215.0,
        6,
    ),
    Item::Unit(
        "Deformed bar 12mm x 6m",
        "Steel & Rebar",
        "length",
        315.0,
        4,
    ),
    Item::Unit("GI tie wire #16", "Steel & Rebar", "kg", 95.0, 5),
    Item::Unit("Common nail 2\"", "Nails & Fasteners", "kg", 90.0, 8),
    Item::Unit("Common nail 3\"", "Nails & Fasteners", "kg", 88.0, 6),
    Item::Unit("Concrete nail 2\"", "Nails & Fasteners", "kg", 140.0, 3),
    Item::Unit("Tekscrew 2\" (100s)", "Nails & Fasteners", "box", 320.0, 3),
    Item::Unit("PVC pipe 1/2\" x 3m", "Plumbing", "length", 120.0, 4),
    Item::Unit("PVC elbow 1/2\"", "Plumbing", "pc", 15.0, 4),
    Item::Unit("Teflon tape", "Plumbing", "roll", 25.0, 4),
    Item::Unit("THHN wire 2.0mm", "Electrical", "m", 28.0, 4),
    Item::Unit("Convenience outlet, duplex", "Electrical", "pc", 120.0, 3),
    Item::Unit("LED bulb 9W", "Electrical", "pc", 95.0, 4),
    Item::Unit("Latex paint white 4L", "Paint", "gal", 680.0, 3),
    Item::Unit("Paint brush 2\"", "Paint", "pc", 45.0, 3),
    Item::Unit(
        "GI corrugated sheet ga.26 8ft",
        "Roofing",
        "sheet",
        420.0,
        4,
    ),
    Item::Unit("Umbrella roofing nail", "Roofing", "kg", 120.0, 3),
    Item::Unit("Claw hammer 16oz", "Tools", "pc", 350.0, 2),
    Item::Unit("Measuring tape 5m", "Tools", "pc", 180.0, 2),
    Item::Unit("Hacksaw frame", "Tools", "pc", 280.0, 1),
];

const CUSTOMERS: &[&str] = &[
    "Juan Dela Cruz",
    "Maria Santos",
    "JM Construction",
    "Rosales Builders",
    "Engr. Reyes",
    "Ka Ben Garcia",
    "Villanueva Hardware Works",
    "Aling Nena",
];

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SampleSummary {
    pub products: i64,
    pub sales: i64,
}

/// Small repeatable random numbers (xorshift64); no crate needed for sample data.
struct Rng(u64);

impl Rng {
    fn next(&mut self) -> u64 {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        self.0
    }
    /// 0.0 ≤ x < 1.0
    fn unit(&mut self) -> f64 {
        (self.next() >> 11) as f64 / (1_u64 << 53) as f64
    }
    fn range(&mut self, lo: i64, hi: i64) -> i64 {
        lo + (self.next() % u64::try_from(hi - lo + 1).unwrap_or(1)) as i64
    }
    fn chance(&mut self, p: f64) -> bool {
        self.unit() < p
    }
}

/// Shelves the sample products sit on (Stante Location).
const SAMPLE_LOCATIONS: &[&str] = &["FRONT001", "FRONT002", "DISPLAY", "CHB STOCK", "BODEGA"];

fn cents(pesos: f64) -> Cents {
    (pesos * 100.0).round() as Cents
}

fn qty_for(unit: &str, rng: &mut Rng) -> f64 {
    match unit {
        "sack" => rng.range(1, 20) as f64,
        "kg" => rng.range(1, 10) as f64 / 2.0,
        "cu m" => rng.range(1, 6) as f64 / 2.0,
        "m" => rng.range(2, 40) as f64,
        "sheet" | "gal" | "box" | "roll" => rng.range(1, 6) as f64,
        "length" => rng.range(1, 15) as f64,
        _ => rng.range(1, 12) as f64,
    }
}

/// Construction is busier in the dry season (Dec–May) and quieter in the rainy months.
fn season(month: i64) -> f64 {
    match month {
        12 | 1 | 2 | 3 | 4 | 5 => 1.25,
        7..=9 => 0.75,
        _ => 1.0,
    }
}

/// Load the sample store. Refused if the store already has sales (never mixes with real ones).
pub fn load(db: &Db, tz_offset_min: i32) -> AppResult<SampleSummary> {
    let has_sales: i64 = db
        .conn()
        .query_row("SELECT COUNT(*) FROM sales", [], |r| r.get(0))?;
    if has_sales > 0 {
        return Err(AppError::invalid(
            "Sample data only goes into a store with no sales yet.",
        ));
    }
    // Thousands of small transactions: skip the per-commit disk flush while loading.
    db.conn().pragma_update(None, "synchronous", "OFF")?;
    let result = load_inner(db, tz_offset_min);
    db.conn().pragma_update(None, "synchronous", "FULL")?;
    result
}

fn load_inner(db: &Db, tz_offset_min: i32) -> AppResult<SampleSummary> {
    let mut rng = Rng(0x5eed_1ab0_c0ff_ee42);
    let mut catalog: Vec<(i64, String, u32, i64)> = Vec::new(); // id, unit, popularity, reorder
    for item in ITEMS {
        let (name, category, unit, price, lumber, pop) = match *item {
            Item::Unit(name, category, unit, price, pop) => {
                (name, category, unit, cents(price), None, pop)
            }
            Item::Lumber(name, t, w, l, rate, pop) => {
                let spec = LumberSpec {
                    thickness_in: t,
                    width_in: w,
                    length_ft: l,
                    rate_cents: cents(rate),
                };
                let price = crate::domain::lumber::quote(&spec)?.piece_price_cents;
                (name, "Lumber", "pc", price, Some(spec), pop)
            }
        };
        let reorder = match unit {
            "cu m" => 3,
            "sack" | "pc" | "kg" | "m" => 20,
            _ => 10,
        };
        let p = products::save(
            db,
            &ProductInput {
                id: None,
                sku: products::suggest_sku(db, category)?,
                name: name.into(),
                category: category.into(),
                unit: unit.into(),
                price_cents: price,
                cost_cents: price * 78 / 100,
                reorder_level: Some(reorder as f64),
                initial_stock: 100_000.0,
                stock_count: None,
                price_includes_vat: true,
                lumber,
                levels: crate::domain::products::PriceLevels {
                    credit_cents: price * 105 / 100,
                    price_a_cents: price * 110 / 100,
                    price_b_cents: 0,
                },
                location: SAMPLE_LOCATIONS[catalog.len() % SAMPLE_LOCATIONS.len()].into(),
            },
        )?;
        catalog.push((p.id, unit.to_string(), pop, reorder));
    }
    let total_pop: u32 = catalog.iter().map(|c| c.2).sum();

    let offset = i64::from(tz_offset_min) * 60_000;
    let now = now_ms();
    let today_start = (now + offset).div_euclid(DAY_MS) * DAY_MS - offset;
    // The products were just saved "now", but their sales go back DAYS_BACK days: date the
    // opening stock and starting prices the day before the first sale, so Stock Movement and
    // Price history start with them, like a store that imported its items first.
    let opened = today_start - (DAYS_BACK + 1) * DAY_MS;
    {
        let conn = db.conn();
        conn.execute(
            "UPDATE stock_moves SET created_at = ?1 WHERE reason = 'initial'",
            params![opened],
        )?;
        conn.execute("UPDATE price_changes SET changed_at = ?1", params![opened])?;
    }
    let mut count = 0;
    for days_ago in (0..=DAYS_BACK).rev() {
        let day_start = today_start - days_ago * DAY_MS;
        let (_, month) = year_month(day_start + offset);
        let weekday = (day_start + offset).div_euclid(DAY_MS).rem_euclid(7); // 0 = Thursday
        let base = match weekday {
            3 => 2.0,  // Sunday: half day
            2 => 13.0, // Saturday
            _ => 10.0,
        };
        let n = (base * season(month) * (0.6 + rng.unit() * 0.8)).round() as i64;
        let mut times: Vec<i64> = (0..n)
            .map(|_| {
                // 7 AM–6 PM, busiest mid-morning and mid-afternoon.
                let hour =
                    [7, 8, 9, 9, 10, 10, 11, 13, 14, 14, 15, 16, 17][rng.range(0, 12) as usize];
                day_start + hour * HOUR_MS + rng.range(0, HOUR_MS - 1)
            })
            .filter(|t| *t < now)
            .collect();
        times.sort_unstable();
        for at in times {
            sell_one(db, &mut rng, &catalog, total_pop, at)?;
            count += 1;
        }
        add_sample_expenses(db, &mut rng, day_start, tz_offset_min, now)?;
    }

    // Shelf counts that look real, with a few items running low.
    for (i, (id, unit, _, reorder)) in catalog.iter().enumerate() {
        let factor = if i % 9 == 4 {
            0.5
        } else {
            2.0 + rng.unit() * 6.0
        };
        let mut on_hand = (*reorder as f64 * factor).round();
        if unit == "cu m" {
            on_hand = on_hand.max(1.0);
        }
        settle_opening_stock(db, *id, on_hand)?;
    }
    log::info!("sample data loaded");
    Ok(SampleSummary {
        products: catalog.len() as i64,
        sales: count,
    })
}

/// The items start with a huge stock so the sales never run out. Once the sales are in, size the
/// opening stock so the item ends at `on_hand`: Stock Movement then reads like a real store (a
/// sensible opening, no giant correction at the end). If a late delivery means that would dip below
/// zero, open higher and finish with a shelf count instead.
fn settle_opening_stock(db: &Db, id: i64, on_hand: f64) -> AppResult<()> {
    let moves: Vec<f64> = {
        let conn = db.conn();
        let mut stmt = conn.prepare(
            "SELECT delta FROM stock_moves WHERE product_id = ?1 AND reason != 'initial' ORDER BY created_at, id",
        )?;
        let rows = stmt.query_map(params![id], |r| r.get(0))?;
        rows.collect::<Result<_, _>>()?
    };
    let (mut sum, mut lowest) = (0.0_f64, 0.0_f64);
    for d in &moves {
        sum += d;
        lowest = lowest.min(sum);
    }
    let opening = crate::domain::stock::round_qty((on_hand - sum).max(-lowest));
    let ends_at = crate::domain::stock::round_qty(opening + sum);
    {
        let conn = db.conn();
        conn.execute(
            "UPDATE stock_moves SET delta = ?2 WHERE product_id = ?1 AND reason = 'initial'",
            params![id, opening],
        )?;
        conn.execute(
            "UPDATE products SET stock = ?2 WHERE id = ?1",
            params![id, ends_at],
        )?;
    }
    if (ends_at - on_hand).abs() > 1e-9 {
        products::change_stock(db, id, StockReason::Count, on_hand, "sample count")?;
    }
    Ok(())
}

fn sell_one(
    db: &Db,
    rng: &mut Rng,
    catalog: &[(i64, String, u32, i64)],
    total_pop: u32,
    at: i64,
) -> AppResult<()> {
    let lines_n = [1, 1, 1, 2, 2, 3, 4][rng.range(0, 6) as usize];
    let mut lines: Vec<CartLine> = Vec::new();
    for _ in 0..lines_n {
        let mut pick = rng.range(0, i64::from(total_pop) - 1);
        let item = catalog
            .iter()
            .find(|c| {
                pick -= i64::from(c.2);
                pick < 0
            })
            .unwrap_or(&catalog[0]);
        if lines.iter().all(|l| l.product_id != item.0) {
            lines.push(CartLine {
                adjust: Default::default(),
                level: Default::default(),
                product_id: item.0,
                qty: qty_for(&item.1, rng),
            });
        }
    }
    let discount = if rng.chance(0.08) {
        Discount {
            kind: DiscountKind::Percent,
            value: 5,
        }
    } else {
        Discount::default()
    };
    let with_vat = !rng.chance(0.15);
    let total = sales::quote(db, &lines, discount, true, with_vat)?
        .totals
        .total_cents;
    let r = rng.unit();
    let method = if r < 0.58 {
        PaymentMethod::Cash
    } else if r < 0.80 {
        PaymentMethod::GCash
    } else if r < 0.86 {
        PaymentMethod::Maya
    } else if r < 0.92 {
        PaymentMethod::Card
    } else {
        PaymentMethod::BankTransfer
    };
    let tendered = match method {
        PaymentMethod::Cash => (total + 9_999) / 10_000 * 10_000, // next ₱100
        _ => 0,
    };
    let customer = if rng.chance(0.25) {
        CUSTOMERS[rng.range(0, CUSTOMERS.len() as i64 - 1) as usize]
    } else {
        ""
    };
    let sale = sales::checkout(
        db,
        &CheckoutInput {
            discount_below_cost_ok: true,
            invoice: None,
            lines,
            discount,
            payment: PaymentInput {
                method,
                tendered_cents: tendered,
                reference: format!("{}", rng.range(1_000_000_000, 9_999_999_999)),
            },
            customer: customer.into(),
            with_vat,
            supervisor: None,
        },
    )?;
    let conn = db.conn();
    conn.execute(
        "UPDATE sales SET created_at = ?1 WHERE id = ?2",
        params![at, sale.id],
    )?;
    conn.execute(
        "UPDATE stock_moves SET created_at = ?1 WHERE reason = 'sale' AND note = ?2",
        params![at, sale.receipt_no],
    )?;
    Ok(())
}

/// The usual bills of a hardware store: rent, power, water, wages and stock bought each week.
fn add_sample_expenses(
    db: &Db,
    rng: &mut Rng,
    day_start: i64,
    tz_offset_min: i32,
    now: i64,
) -> AppResult<()> {
    use crate::domain::expenses::{ExpenseInput, STOCK_PURCHASE};
    let (date, _) = crate::domain::report::local_date_time(day_start, tz_offset_min);
    let day: i64 = date.get(8..10).and_then(|d| d.parse().ok()).unwrap_or(0);
    let weekday = (day_start + i64::from(tz_offset_min) * 60_000)
        .div_euclid(DAY_MS)
        .rem_euclid(7);
    let mut bills: Vec<(&str, &str, i64)> = Vec::new();
    match day {
        1 => bills.push(("Rent", "Store and bodega", 2_500_000)),
        10 => bills.push(("Electricity", "Meralco", rng.range(600_000, 950_000))),
        12 => bills.push(("Water", "", rng.range(60_000, 110_000))),
        15 | 30 => bills.push(("Salaries & wages", "3 helpers, half month", 2_700_000)),
        20 => bills.push(("Internet & phone", "PLDT", 169_900)),
        _ => {}
    }
    if weekday == 0 {
        bills.push((
            STOCK_PURCHASE,
            "Weekly supplier delivery",
            rng.range(3_000_000, 8_000_000),
        ));
    }
    if rng.chance(0.08) {
        bills.push((
            "Transport & delivery",
            "Truck fuel",
            rng.range(150_000, 400_000),
        ));
    }
    for (category, note, amount_cents) in bills {
        let at = day_start + 10 * HOUR_MS;
        if at >= now {
            continue;
        }
        super::expenses::add(
            db,
            &ExpenseInput {
                spent_at: at,
                category: category.into(),
                note: note.into(),
                amount_cents,
                items: vec![],
            },
        )?;
    }
    Ok(())
}

/// Back to a new, empty store: no products, sales or stock history, default categories, slip
/// numbers from 00000001 again. Store details (name, address…) are kept. One transaction.
pub fn clear(db: &Db) -> AppResult<()> {
    let mut conn = db.conn();
    let tx = conn.transaction()?;
    tx.execute_batch(
        "DELETE FROM expense_items;
         DELETE FROM expenses;
         DELETE FROM sale_items;
         DELETE FROM sales;
         DELETE FROM stock_moves;
         DELETE FROM price_changes;
         DELETE FROM products;
         DELETE FROM categories;
         DELETE FROM sqlite_sequence WHERE name IN ('sale_items', 'sales', 'stock_moves', 'price_changes', 'products', 'expenses', 'expense_items');",
    )?;
    for name in crate::domain::catalog::DEFAULT_CATEGORIES {
        tx.execute(
            "INSERT INTO categories (name, created_at) VALUES (?1, 0)",
            [name],
        )?;
    }
    tx.commit()?;
    log::info!("development store cleared");
    Ok(())
}

/// (year, month) of a local time in ms.
fn year_month(local_ms: i64) -> (i64, i64) {
    let (date, _) = crate::domain::report::local_date_time(local_ms, 0);
    let mut parts = date.split('-').map(|p| p.parse::<i64>().unwrap_or(1));
    (parts.next().unwrap_or(1970), parts.next().unwrap_or(1))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn fills_an_empty_store_and_refuses_twice() {
        let db = Db::in_memory().unwrap();
        let s = load(&db, 480).unwrap();
        assert_eq!(s.products, ITEMS.len() as i64);
        assert!(s.sales > 2_000, "about 13 months of sales, got {}", s.sales);
        let oldest: i64 = db
            .conn()
            .query_row("SELECT MIN(created_at) FROM sales", [], |r| r.get(0))
            .unwrap();
        assert!(now_ms() - oldest > 390 * DAY_MS);
        assert!(products::low_stock(&db).unwrap().total > 0);
        assert!(load(&db, 480).is_err());
    }

    #[test]
    fn opening_stock_is_sensible_and_comes_before_the_first_sale() {
        let db = Db::in_memory().unwrap();
        load(&db, 480).unwrap();
        let ids: Vec<i64> = db
            .conn()
            .prepare("SELECT id FROM products")
            .unwrap()
            .query_map([], |r| r.get(0))
            .unwrap()
            .collect::<Result<_, _>>()
            .unwrap();
        for id in ids {
            let l = crate::db::stock::item_ledger(&db, id, 0, i64::MAX).unwrap();
            assert!(
                l.rows.iter().all(|r| r.balance >= 0.0),
                "item {id}: Stock Movement balance went below zero"
            );
            let (opening, stock): (f64, f64) = db
                .conn()
                .query_row(
                    "SELECT (SELECT delta FROM stock_moves WHERE product_id = ?1 AND reason = 'initial'),
                            (SELECT stock FROM products WHERE id = ?1)",
                    params![id],
                    |r| Ok((r.get(0)?, r.get(1)?)),
                )
                .unwrap();
            assert!(
                opening < 10_000.0,
                "item {id}: opening stock {opening} looks made up"
            );
            let last = l.rows.last().map_or(0.0, |r| r.balance);
            assert!(
                (last - stock).abs() < 1e-6,
                "item {id}: ledger ends at {last}, Stock on Hand is {stock}"
            );
        }
        let (first_price, first_sale): (i64, i64) = db
            .conn()
            .query_row(
                "SELECT (SELECT MIN(changed_at) FROM price_changes), (SELECT MIN(created_at) FROM sales)",
                [],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .unwrap();
        assert!(
            first_price < first_sale,
            "price history starts after the sales"
        );
    }

    #[test]
    fn clear_goes_back_to_an_empty_store_and_keeps_store_details() {
        let db = Db::in_memory().unwrap();
        let mine = crate::domain::store::StoreSettings {
            store_name: "Big A".into(),
            ..Default::default()
        };
        crate::db::settings::set(&db, &mine).unwrap();
        load(&db, 480).unwrap();
        crate::db::categories::add(&db, "Glass").unwrap();

        clear(&db).unwrap();
        assert_eq!(products::count(&db).unwrap(), 0);
        assert!(sales::list(&db, 0, i64::MAX).unwrap().is_empty());
        let moves: i64 = db
            .conn()
            .query_row("SELECT COUNT(*) FROM stock_moves", [], |r| r.get(0))
            .unwrap();
        assert_eq!(moves, 0);
        let cats = crate::db::categories::list(&db).unwrap();
        assert_eq!(cats.len(), crate::domain::catalog::DEFAULT_CATEGORIES.len());
        assert_eq!(crate::db::settings::get(&db).unwrap().store_name, "Big A");

        // Loading again starts the slip numbers over.
        load(&db, 480).unwrap();
        let first: String = db
            .conn()
            .query_row("SELECT MIN(receipt_no) FROM sales", [], |r| r.get(0))
            .unwrap();
        assert_eq!(first, "00000001");
    }
}
