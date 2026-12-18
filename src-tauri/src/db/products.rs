//! Product catalog and stock. Validation lives in `domain::products`.

use super::{Db, now_ms};
use crate::domain::catalog::{next_sku, sku_prefix};
use crate::domain::lumber::LumberSpec;
use crate::domain::money::{Cents, vat_breakdown};
use crate::domain::prices::{self, Prices};
use crate::domain::products::{PriceLevels, ProductInput, ProductQuery, check_qty, validate};
use crate::error::{AppError, AppResult};
use rusqlite::{Connection, OptionalExtension, Row, params};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Product {
    pub id: i64,
    pub sku: String,
    pub name: String,
    pub category: String,
    pub unit: String,
    /// Shelf price, VAT included.
    pub price_cents: Cents,
    /// False when the owner typed the price without VAT (12% was added on saving).
    pub price_has_vat: bool,
    /// The selling price as the owner typed it: `price_cents`, or its VATable part when
    /// `price_has_vat` is false. For lumber, the price per board foot the same way.
    pub typed_price_cents: Cents,
    pub cost_cents: Cents,
    pub stock: f64,
    pub reorder_level: f64,
    /// False = NaN: the warn level was never set (imported items); no warning until staff type one.
    pub reorder_set: bool,
    pub lumber: Option<LumberSpec>,
    pub active: bool,
    pub low_stock: bool,
    /// Credit, Price A, Price B with VAT (0 = not set).
    pub levels: PriceLevels,
    /// The same, the way the owner typed them (see `typed_price_cents`).
    pub typed_levels: PriceLevels,
    /// Stante Location (shelf / rack); empty = not set.
    pub location: String,
    /// False = NaN: nobody knows the Stock on Hand yet ("Not counted yet"). `stock` still moves with
    /// sales and deliveries, but the screens show NaN until a count is entered.
    pub stock_counted: bool,
}

pub(crate) const COLS: &str = "id, sku, name, category, unit, price_cents, cost_cents, stock, reorder_level, \
     lumber_thickness_in, lumber_width_in, lumber_length_ft, lumber_rate_cents, active, price_has_vat, \
     location, credit_cents, price_a_cents, price_b_cents, stock_counted, reorder_set";

pub(crate) fn row_to_product(row: &Row) -> rusqlite::Result<Product> {
    let stock: f64 = row.get(7)?;
    let reorder_level: f64 = row.get(8)?;
    let lumber = match (
        row.get::<_, Option<f64>>(9)?,
        row.get::<_, Option<f64>>(10)?,
        row.get::<_, Option<f64>>(11)?,
        row.get::<_, Option<i64>>(12)?,
    ) {
        (Some(thickness_in), Some(width_in), Some(length_ft), Some(rate_cents)) => {
            Some(LumberSpec {
                thickness_in,
                width_in,
                length_ft,
                rate_cents,
            })
        }
        _ => None,
    };
    let price_cents: Cents = row.get(5)?;
    let price_has_vat = row.get::<_, i64>(14)? != 0;
    let stock_counted = row.get::<_, i64>(19)? != 0;
    let reorder_set = row.get::<_, i64>(20)? != 0;
    let typed = |cents: Cents| {
        if price_has_vat {
            cents
        } else {
            vat_breakdown(cents).0
        }
    };
    let typed_price_cents = typed(lumber.map_or(price_cents, |s| s.rate_cents));
    let levels = PriceLevels {
        credit_cents: row.get(16)?,
        price_a_cents: row.get(17)?,
        price_b_cents: row.get(18)?,
    };
    Ok(Product {
        id: row.get(0)?,
        sku: row.get(1)?,
        name: row.get(2)?,
        category: row.get(3)?,
        unit: row.get(4)?,
        price_cents,
        price_has_vat,
        typed_price_cents,
        cost_cents: row.get(6)?,
        stock,
        reorder_level,
        reorder_set,
        lumber,
        active: row.get::<_, i64>(13)? != 0,
        low_stock: stock_counted && reorder_set && is_low(stock, reorder_level),
        levels,
        typed_levels: levels.map(typed),
        location: row.get(15)?,
        stock_counted,
    })
}

pub(crate) fn get_with(conn: &Connection, id: i64) -> AppResult<Product> {
    conn.query_row(
        &format!("SELECT {COLS} FROM products WHERE id = ?1"),
        [id],
        row_to_product,
    )
    .optional()?
    .ok_or_else(|| AppError::not_found("That product no longer exists."))
}

pub fn get(db: &Db, id: i64) -> AppResult<Product> {
    get_with(&db.conn(), id)
}

/// One page of products and how many match in all (for "51–100 of 230").
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProductPage {
    pub items: Vec<Product>,
    pub total: i64,
}

const MATCHES: &str = "(?2 OR active = 1)
    AND (sku LIKE ?1 ESCAPE '\\' OR name LIKE ?1 ESCAPE '\\' OR category LIKE ?1 ESCAPE '\\'
         OR location LIKE ?1 ESCAPE '\\')
    AND (?3 IS NULL OR category = ?3 COLLATE NOCASE)
    AND (?6 = 0 OR active = 0)
    AND (?7 = 0 OR (stock_counted = 0 AND active = 1))";

/// Products whose code, name, category or Stante contains the search text (any case), by name,
/// optionally in one category, one page at a time.
pub fn page(db: &Db, q: &ProductQuery) -> AppResult<ProductPage> {
    let conn = db.conn();
    let pattern = format!(
        "%{}%",
        q.query
            .trim()
            .replace('\\', "\\\\")
            .replace('%', "\\%")
            .replace('_', "\\_")
    );
    let category = q
        .category
        .as_deref()
        .map(str::trim)
        .filter(|c| !c.is_empty());
    let (offset, limit) = q.window();
    let total = conn.query_row(
        &format!("SELECT COUNT(*) FROM products WHERE {MATCHES}"),
        params![
            pattern,
            q.include_inactive || q.only_inactive,
            category,
            limit,
            offset,
            q.only_inactive,
            q.only_not_counted
        ],
        |r| r.get(0),
    )?;
    let mut stmt = conn.prepare(&format!(
        "SELECT {COLS} FROM products WHERE {MATCHES}
         ORDER BY active DESC, name COLLATE NOCASE, id LIMIT ?4 OFFSET ?5"
    ))?;
    let rows = stmt.query_map(
        params![
            pattern,
            q.include_inactive || q.only_inactive,
            category,
            limit,
            offset,
            q.only_inactive,
            q.only_not_counted
        ],
        row_to_product,
    )?;
    Ok(ProductPage {
        items: rows.collect::<Result<_, _>>()?,
        total,
    })
}

/// First page of a search (tests and small lists).
pub fn list(db: &Db, query: &str, include_inactive: bool) -> AppResult<Vec<Product>> {
    let q = ProductQuery {
        query: query.to_string(),
        include_inactive,
        limit: crate::domain::products::MAX_PAGE,
        ..ProductQuery::default()
    };
    Ok(page(db, &q)?.items)
}

/// A free item code for a product in `category`, like `LUM-0004`. Hidden products count too,
/// so an old code is never handed out again.
pub fn suggest_sku(db: &Db, category: &str) -> AppResult<String> {
    let prefix = sku_prefix(category);
    let conn = db.conn();
    let mut stmt = conn.prepare("SELECT sku FROM products WHERE sku LIKE ?1 ESCAPE '\\'")?;
    // The prefix is only A–Z/0–9, so it needs no LIKE escaping.
    let codes = stmt
        .query_map([format!("{prefix}-%")], |r| r.get::<_, String>(0))?
        .collect::<Result<Vec<_>, _>>()?;
    Ok(next_sku(&prefix, codes.iter().map(String::as_str)))
}

/// Low on stock: a warn level is set (0 = no warning) and the stock is at or below it.
pub fn is_low(stock: f64, reorder_level: f64) -> bool {
    reorder_level > 0.0 && stock <= reorder_level
}

/// The items to reorder: the furthest below their warn level first (at most [`LOW_STOCK_ROWS`]),
/// and how many there are in all.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LowStock {
    pub items: Vec<Product>,
    pub total: i64,
    /// Items shown for sale whose Stock on Hand is NaN (not counted yet): Home asks to count them.
    pub not_counted: i64,
}

pub const LOW_STOCK_ROWS: i64 = 100;
/// A NaN item (not counted yet) is never "low": its stock is unknown. Nor is one whose warn level is NaN (not set).
const LOW_WHERE: &str = "active = 1 AND stock_counted = 1 AND reorder_set = 1 AND reorder_level > 0 AND stock <= reorder_level";

pub fn low_stock(db: &Db) -> AppResult<LowStock> {
    let conn = db.conn();
    let total = conn.query_row(
        &format!("SELECT COUNT(*) FROM products WHERE {LOW_WHERE}"),
        [],
        |r| r.get(0),
    )?;
    let mut stmt = conn.prepare(&format!(
        "SELECT {COLS} FROM products WHERE {LOW_WHERE}
         ORDER BY (stock - reorder_level), name COLLATE NOCASE LIMIT {LOW_STOCK_ROWS}"
    ))?;
    let items = stmt
        .query_map([], row_to_product)?
        .collect::<Result<_, _>>()?;
    drop(stmt);
    drop(conn);
    Ok(LowStock {
        items,
        total,
        not_counted: not_counted(db)?,
    })
}

/// How many items (shown for sale) have NaN stock: not counted yet.
pub fn not_counted(db: &Db) -> AppResult<i64> {
    Ok(db.conn().query_row(
        "SELECT COUNT(*) FROM products WHERE stock_counted = 0 AND active = 1",
        [],
        |r| r.get(0),
    )?)
}

pub fn count(db: &Db) -> AppResult<i64> {
    Ok(db
        .conn()
        .query_row("SELECT COUNT(*) FROM products", [], |r| r.get(0))?)
}

/// `save_by` without a name (tests and sample data).
#[cfg(any(test, debug_assertions))]
pub fn save(db: &Db, input: &ProductInput) -> AppResult<Product> {
    save_by(db, input, "")
}

/// Add a product (with its starting stock) or update one; a typed count is logged with who saved it.
pub fn save_by(db: &Db, input: &ProductInput, who: &str) -> AppResult<Product> {
    let mut p = validate(input)?;
    let mut conn = db.conn();
    let tx = conn.transaction()?;
    let since = last_move(&tx)?;
    p.category = super::categories::ensure(&tx, &p.category)?;
    let taken: Option<i64> = tx
        .query_row(
            "SELECT id FROM products WHERE sku = ?1 AND id IS NOT ?2",
            params![p.sku, input.id],
            |r| r.get(0),
        )
        .optional()?;
    if taken.is_some() {
        return Err(AppError::invalid(format!(
            "Stock Code {} is already used.",
            p.sku
        )));
    }
    let (t, w, l, r) = match p.lumber {
        Some(s) => (
            Some(s.thickness_in),
            Some(s.width_in),
            Some(s.length_ft),
            Some(s.rate_cents),
        ),
        None => (None, None, None, None),
    };
    let now = now_ms();
    let new_prices = Prices {
        cash: p.price_cents,
        cost: p.cost_cents,
        credit: p.levels.credit_cents,
        price_a: p.levels.price_a_cents,
        price_b: p.levels.price_b_cents,
    };
    let id = match input.id {
        Some(id) => {
            let before = get_with(&tx, id).ok().map(|o| prices_of(&o));
            let changed = tx.execute(
                "UPDATE products SET sku=?1, name=?2, category=?3, unit=?4, price_cents=?5, cost_cents=?6,
                   reorder_level=?7, lumber_thickness_in=?8, lumber_width_in=?9, lumber_length_ft=?10,
                   lumber_rate_cents=?11, updated_at=?12, price_has_vat=?14, location=?15, credit_cents=?16,
                   price_a_cents=?17, price_b_cents=?18, reorder_set=?19 WHERE id=?13",
                params![p.sku, p.name, p.category, p.unit, p.price_cents, p.cost_cents, p.reorder_level.unwrap_or(0.0), t, w, l, r, now, id, p.price_has_vat,
                    p.location, p.levels.credit_cents, p.levels.price_a_cents, p.levels.price_b_cents, p.reorder_level.is_some()],
            )?;
            if changed == 0 {
                return Err(AppError::not_found("That product no longer exists."));
            }
            if let Some(before) = before {
                super::prices::record(
                    &tx,
                    id,
                    &prices::changes(&before, &new_prices),
                    "Product Entry",
                )?;
            }
            if let Some(counted) = input.stock_count {
                let current = get_with(&tx, id)?;
                apply_count(&tx, &current, counted, "Product Entry")?;
            }
            id
        }
        None => {
            tx.execute(
                "INSERT INTO products (sku, name, category, unit, price_cents, cost_cents, stock, reorder_level,
                   lumber_thickness_in, lumber_width_in, lumber_length_ft, lumber_rate_cents, created_at, updated_at, price_has_vat,
                   location, credit_cents, price_a_cents, price_b_cents, reorder_set)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?13, ?14, ?15, ?16, ?17, ?18, ?19)",
                params![p.sku, p.name, p.category, p.unit, p.price_cents, p.cost_cents, p.initial_stock, p.reorder_level.unwrap_or(0.0), t, w, l, r, now, p.price_has_vat,
                    p.location, p.levels.credit_cents, p.levels.price_a_cents, p.levels.price_b_cents, p.reorder_level.is_some()],
            )?;
            let id = tx.last_insert_rowid();
            super::prices::record(&tx, id, &prices::starting(&new_prices), "New item")?;
            if p.initial_stock > 0.0 {
                record_move(&tx, id, p.initial_stock, "initial", "")?;
            }
            id
        }
    };
    sign_moves(&tx, since, who)?;
    let product = get_with(&tx, id)?;
    tx.commit()?;
    Ok(product)
}

/// The remembered prices of an item (price history).
pub(crate) fn prices_of(p: &Product) -> Prices {
    Prices {
        cash: p.price_cents,
        cost: p.cost_cents,
        credit: p.levels.credit_cents,
        price_a: p.levels.price_a_cents,
        price_b: p.levels.price_b_cents,
    }
}

/// Every Stante Location in use, A–Z (the product form suggests them).
pub fn locations(db: &Db) -> AppResult<Vec<String>> {
    let conn = db.conn();
    let mut stmt = conn.prepare(
        "SELECT DISTINCT location FROM products WHERE location <> '' ORDER BY location COLLATE NOCASE",
    )?;
    let rows = stmt.query_map([], |r| r.get(0))?;
    Ok(rows.collect::<Result<_, _>>()?)
}

/// Hide a product from selling (kept for old receipts) or bring it back.
pub fn set_active(db: &Db, id: i64, active: bool) -> AppResult<Product> {
    let changed = db.conn().execute(
        "UPDATE products SET active = ?1, updated_at = ?2 WHERE id = ?3",
        params![active, now_ms(), id],
    )?;
    if changed == 0 {
        return Err(AppError::not_found("That product no longer exists."));
    }
    get(db, id)
}

/// Delete a hidden item for good, with its price history and stock counts: for one added by mistake. Refused once it
/// was on any paper (sold, bought, returned, transferred, also one deleted since): papers and reports point at it.
pub fn delete_forever(db: &Db, id: i64) -> AppResult<Product> {
    let mut conn = db.conn();
    let tx = conn.transaction()?;
    let product = get_with(&tx, id)?;
    if product.active {
        return Err(AppError::invalid(
            "Press Delete first: only a hidden item can be deleted forever.",
        ));
    }
    let used: bool = tx.query_row(
        "SELECT EXISTS (SELECT 1 FROM sale_items WHERE product_id = ?1)
             OR EXISTS (SELECT 1 FROM purchase_items WHERE product_id = ?1)
             OR EXISTS (SELECT 1 FROM expense_items WHERE product_id = ?1)
             OR EXISTS (SELECT 1 FROM sales_return_items WHERE product_id = ?1)
             OR EXISTS (SELECT 1 FROM purchase_return_items WHERE product_id = ?1)
             OR EXISTS (SELECT 1 FROM stock_transfer_items WHERE product_id = ?1)
             OR EXISTS (SELECT 1 FROM stock_moves WHERE product_id = ?1 AND reason NOT IN ('initial', 'count', 'receive'))",
        [id],
        |r| r.get(0),
    )?;
    if used {
        return Err(AppError::invalid(format!(
            "{} was already used (sold, bought, returned or moved), so it can't be deleted forever. It stays hidden, and old invoices still show it.",
            product.name
        )));
    }
    tx.execute("DELETE FROM stock_moves WHERE product_id = ?1", [id])?;
    tx.execute("DELETE FROM price_changes WHERE product_id = ?1", [id])?;
    tx.execute("DELETE FROM item_terms WHERE product_id = ?1", [id])?;
    tx.execute("DELETE FROM products WHERE id = ?1", [id])?;
    tx.commit()?;
    Ok(product)
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum StockReason {
    /// A delivery came in: adds `qty`.
    Receive,
    /// Physical count: sets stock to `qty`.
    Count,
}

/// Newest stock line so far: `sign_moves` puts the staff's name on the ones written after it.
pub(crate) fn last_move(conn: &Connection) -> AppResult<i64> {
    Ok(
        conn.query_row("SELECT COALESCE(MAX(id), 0) FROM stock_moves", [], |r| {
            r.get(0)
        })?,
    )
}

/// Keep who saved the stock lines written after `since` (same transaction), for Stock Movement.
pub(crate) fn sign_moves(conn: &Connection, since: i64, who: &str) -> AppResult<()> {
    conn.execute(
        "UPDATE stock_moves SET encoder = ?1 WHERE id > ?2",
        params![who, since],
    )?;
    Ok(())
}

/// `change_stock_by` without a name (tests and sample data).
#[cfg(any(test, debug_assertions))]
pub fn change_stock(
    db: &Db,
    id: i64,
    reason: StockReason,
    qty: f64,
    note: &str,
) -> AppResult<Product> {
    change_stock_by(db, id, reason, qty, note, "")
}

/// Receive a delivery or record a physical count. Every change is logged in `stock_moves`.
pub fn change_stock_by(
    db: &Db,
    id: i64,
    reason: StockReason,
    qty: f64,
    note: &str,
    who: &str,
) -> AppResult<Product> {
    let mut conn = db.conn();
    let tx = conn.transaction()?;
    let since = last_move(&tx)?;
    let product = get_with(&tx, id)?;
    let note: String = note.trim().chars().take(120).collect();
    match reason {
        StockReason::Receive => {
            let delta = check_qty(qty, &product.unit)?;
            start_at_zero(&tx, id, now_ms())?;
            add_stock(&tx, id, delta, "receive", &note)?;
        }
        StockReason::Count => apply_count(&tx, &product, qty, &note)?,
    }
    sign_moves(&tx, since, who)?;
    let product = get_with(&tx, id)?;
    tx.commit()?;
    Ok(product)
}

/// Set the stock to what was counted (0 allowed; whole numbers for pieces, sacks…), logged as a count.
pub(crate) fn apply_count(
    conn: &Connection,
    product: &Product,
    counted: f64,
    note: &str,
) -> AppResult<()> {
    let counted = if counted == 0.0 {
        0.0
    } else {
        check_qty(counted, &product.unit)
            .map_err(|e| AppError::invalid(format!("Stock on hand: {e}")))?
    };
    let delta = ((counted - product.stock) * 1000.0).round() / 1000.0;
    if !product.stock_counted {
        // The first count of a NaN item: its stock is known from now on. Logged even when it matches
        // the number the screens hid, so Stock Movement shows when it was counted.
        conn.execute(
            "UPDATE products SET stock_counted = 1, updated_at = ?1 WHERE id = ?2",
            params![now_ms(), product.id],
        )?;
        if delta == 0.0 {
            record_move(conn, product.id, 0.0, "count", note)?;
        }
    }
    add_stock(conn, product.id, delta, "count", note)
}

/// Note of the line written when a NaN item starts from 0.
pub const NAN_NOTE: &str = "NaN counted as 0";

/// Stock is coming in (delivery, Add stock, Delivery Item In, Sales Return): a NaN item counts as 0 first, so 2 that
/// arrive make it 2 (the user, 2026-12-16). Logged at `at` (the paper's date) as a count, just before what came in,
/// also when nothing changes. A sale doesn't do this: what is sold says nothing about what is left.
pub(crate) fn start_at_zero(conn: &Connection, id: i64, at: i64) -> AppResult<()> {
    let hidden: Option<f64> = conn
        .query_row(
            "SELECT stock FROM products WHERE id = ?1 AND stock_counted = 0",
            [id],
            |r| r.get(0),
        )
        .optional()?;
    if let Some(stock) = hidden {
        conn.execute(
            "UPDATE products SET stock = 0, stock_counted = 1, updated_at = ?1 WHERE id = ?2",
            params![now_ms(), id],
        )?;
        conn.execute(
            "INSERT INTO stock_moves (product_id, delta, reason, note, created_at) VALUES (?1, ?2, 'count', ?3, ?4)",
            params![id, 0.0 - stock, NAN_NOTE, at],
        )?;
    }
    Ok(())
}

pub(crate) fn add_stock(
    conn: &Connection,
    id: i64,
    delta: f64,
    reason: &str,
    note: &str,
) -> AppResult<()> {
    if delta != 0.0 {
        conn.execute(
            "UPDATE products SET stock = ROUND(stock + ?1, 3), updated_at = ?2 WHERE id = ?3",
            params![delta, now_ms(), id],
        )?;
        record_move(conn, id, delta, reason, note)?;
    }
    Ok(())
}

pub(crate) fn record_move(
    conn: &Connection,
    product_id: i64,
    delta: f64,
    reason: &str,
    note: &str,
) -> AppResult<()> {
    conn.execute(
        "INSERT INTO stock_moves (product_id, delta, reason, note, created_at) VALUES (?1, ?2, ?3, ?4, ?5)",
        params![product_id, delta, reason, note, now_ms()],
    )?;
    Ok(())
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;

    pub fn cement() -> ProductInput {
        ProductInput {
            id: None,
            sku: "CEM-40".into(),
            name: "Portland cement 40kg".into(),
            category: "Cement & Aggregates".into(),
            unit: "sack".into(),
            price_cents: 26_500,
            cost_cents: 24_000,
            reorder_level: Some(10.0),
            initial_stock: 50.0,
            stock_count: None,
            price_includes_vat: true,
            lumber: None,
            levels: PriceLevels::default(),
            location: String::new(),
        }
    }

    #[test]
    fn only_hidden_items_for_view_deleted_item_individual() {
        let db = Db::in_memory().unwrap();
        let kept = save(&db, &cement()).unwrap();
        let mut other = cement();
        other.sku = "CEM-25".into();
        other.name = "Portland cement 25kg".into();
        let gone = save(&db, &other).unwrap();
        set_active(&db, gone.id, false).unwrap();
        let q = ProductQuery {
            query: "cement".into(),
            only_inactive: true,
            limit: 50,
            ..ProductQuery::default()
        };
        let p = page(&db, &q).unwrap();
        assert_eq!((p.total, p.items.len(), p.items[0].id), (1, 1, gone.id));
        let all = page(
            &db,
            &ProductQuery {
                query: "cement".into(),
                limit: 50,
                ..ProductQuery::default()
            },
        )
        .unwrap();
        assert_eq!(
            (all.total, all.items[0].id),
            (1, kept.id),
            "hidden items stay out of the usual lists"
        );
    }

    #[test]
    fn saves_the_stante_and_other_prices_and_finds_by_stante() {
        let db = Db::in_memory().unwrap();
        let mut input = cement();
        input.location = "front003".into();
        input.price_includes_vat = false;
        input.price_cents = 23_661;
        input.levels = PriceLevels {
            credit_cents: 25_000,
            price_a_cents: 0,
            price_b_cents: 24_000,
        };
        let p = save(&db, &input).unwrap();
        assert_eq!(p.location, "FRONT003");
        assert_eq!(
            (p.levels.credit_cents, p.levels.price_b_cents),
            (28_000, 26_880)
        );
        assert_eq!(p.typed_levels, input.levels);
        assert_eq!(list(&db, "front0", false).unwrap().len(), 1);
        save(
            &db,
            &ProductInput {
                sku: "CEM-41".into(),
                location: "CHB STOCK".into(),
                ..cement()
            },
        )
        .unwrap();
        save(
            &db,
            &ProductInput {
                sku: "CEM-42".into(),
                ..cement()
            },
        )
        .unwrap();
        assert_eq!(locations(&db).unwrap(), ["CHB STOCK", "FRONT003"]);
        // Editing keeps them unless changed.
        let mut edit = input.clone();
        edit.id = Some(p.id);
        edit.location = "display".into();
        assert_eq!(save(&db, &edit).unwrap().location, "DISPLAY");
    }

    #[test]
    fn add_search_and_edit() {
        let db = Db::in_memory().unwrap();
        let p = save(&db, &cement()).unwrap();
        assert_eq!(p.stock, 50.0);
        assert_eq!(list(&db, "portland", false).unwrap().len(), 1);
        assert_eq!(list(&db, "cem-", false).unwrap().len(), 1);
        assert!(list(&db, "plywood", false).unwrap().is_empty());

        let mut edit = cement();
        edit.id = Some(p.id);
        edit.price_cents = 27_000;
        edit.initial_stock = 999.0; // ignored on edit
        let p2 = save(&db, &edit).unwrap();
        assert_eq!((p2.price_cents, p2.stock), (27_000, 50.0));
    }

    #[test]
    fn item_codes_are_unique_in_any_case() {
        let db = Db::in_memory().unwrap();
        save(&db, &cement()).unwrap();
        let mut dup = cement();
        dup.sku = "cem-40".into();
        assert!(matches!(save(&db, &dup), Err(AppError::Invalid(_))));
    }

    #[test]
    fn suggested_codes_follow_the_category_and_skip_used_ones() {
        let db = Db::in_memory().unwrap();
        assert_eq!(suggest_sku(&db, "Lumber").unwrap(), "LUM-0001");
        let mut p = cement();
        p.sku = suggest_sku(&db, "Cement & Aggregates").unwrap();
        assert_eq!(p.sku, "CA-0001");
        let saved = save(&db, &p).unwrap();
        set_active(&db, saved.id, false).unwrap(); // hidden still counts
        assert_eq!(suggest_sku(&db, "Cement & Aggregates").unwrap(), "CA-0002");
    }

    #[test]
    fn search_treats_percent_as_text() {
        let db = Db::in_memory().unwrap();
        save(&db, &cement()).unwrap();
        assert!(list(&db, "%", false).unwrap().is_empty());
    }

    #[test]
    fn receive_and_count_stock_are_logged() {
        let db = Db::in_memory().unwrap();
        let p = save(&db, &cement()).unwrap();
        assert_eq!(
            change_stock(&db, p.id, StockReason::Receive, 20.0, "DR 1001")
                .unwrap()
                .stock,
            70.0
        );
        assert_eq!(
            change_stock(&db, p.id, StockReason::Count, 68.0, "")
                .unwrap()
                .stock,
            68.0
        );
        assert!(
            change_stock(&db, p.id, StockReason::Receive, 1.5, "").is_err(),
            "sacks are whole"
        );
        let moves: i64 = db
            .conn()
            .query_row("SELECT COUNT(*) FROM stock_moves", [], |r| r.get(0))
            .unwrap();
        assert_eq!(moves, 3); // initial + receive + count
    }

    #[test]
    fn pages_and_category_filter() {
        let db = Db::in_memory().unwrap();
        for i in 0..7 {
            let category = if i < 3 { "Paint" } else { "Tools" };
            save(
                &db,
                &ProductInput {
                    sku: format!("P-{i}"),
                    name: format!("Item {i}"),
                    category: category.into(),
                    ..cement()
                },
            )
            .unwrap();
        }
        let q = |category: Option<&str>, offset, limit| ProductQuery {
            category: category.map(str::to_string),
            offset,
            limit,
            ..ProductQuery::default()
        };
        let first = page(&db, &q(None, 0, 5)).unwrap();
        assert_eq!((first.items.len(), first.total), (5, 7));
        let second = page(&db, &q(None, 5, 5)).unwrap();
        assert_eq!(second.items.len(), 2);
        assert_eq!(second.items[0].name, "Item 5");
        let paint = page(&db, &q(Some("paint"), 0, 50)).unwrap();
        assert_eq!((paint.items.len(), paint.total), (3, 3));
        // Out-of-range numbers from the screen are clamped, never an error.
        assert_eq!(page(&db, &q(None, -4, 0)).unwrap().items.len(), 7);
    }

    #[test]
    fn a_price_typed_without_vat_shows_back_the_same_way() {
        let db = Db::in_memory().unwrap();
        let mut input = cement();
        input.price_includes_vat = false;
        input.price_cents = 23_661; // ₱236.61 before VAT
        let p = save(&db, &input).unwrap();
        assert_eq!(
            (p.price_cents, p.price_has_vat, p.typed_price_cents),
            (26_500, false, 23_661)
        );
        assert_eq!(get(&db, p.id).unwrap(), p);
        // Older products (and new ones typed with VAT) show the shelf price.
        let q = save(
            &db,
            &ProductInput {
                sku: "CEM-41".into(),
                ..cement()
            },
        )
        .unwrap();
        assert_eq!((q.price_has_vat, q.typed_price_cents), (true, 26_500));
    }

    #[test]
    fn only_a_hidden_item_never_used_can_be_deleted_forever() {
        let db = Db::in_memory().unwrap();
        let p = save(&db, &cement()).unwrap();
        change_stock(&db, p.id, StockReason::Count, 12.0, "").unwrap();
        assert!(
            delete_forever(&db, p.id)
                .unwrap_err()
                .to_string()
                .contains("Press Delete first")
        );
        set_active(&db, p.id, false).unwrap();
        assert_eq!(delete_forever(&db, p.id).unwrap().name, p.name);
        assert!(get(&db, p.id).is_err());
        for table in ["stock_moves", "price_changes"] {
            let left: i64 = db
                .conn()
                .query_row(&format!("SELECT COUNT(*) FROM {table}"), [], |r| r.get(0))
                .unwrap();
            assert_eq!(left, 0, "{table}");
        }

        // Its code is free again. Once sold, even if that sale is deleted later, it stays.
        let p = save(&db, &cement()).unwrap();
        record_move(&db.conn(), p.id, -1.0, "sale", "").unwrap();
        set_active(&db, p.id, false).unwrap();
        let err = delete_forever(&db, p.id).unwrap_err().to_string();
        assert!(err.contains("was already used"), "{err}");
        assert_eq!(get(&db, p.id).unwrap().stock, 50.0);
    }

    #[test]
    fn stock_typed_in_the_edit_window_is_saved_as_a_count() {
        let db = Db::in_memory().unwrap();
        let p = save(&db, &cement()).unwrap();
        let mut edit = cement();
        edit.id = Some(p.id);
        edit.stock_count = Some(42.0);
        assert_eq!(save(&db, &edit).unwrap().stock, 42.0);
        let (delta, reason): (f64, String) = db
            .conn()
            .query_row(
                "SELECT delta, reason FROM stock_moves ORDER BY id DESC LIMIT 1",
                [],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .unwrap();
        assert_eq!((delta, reason.as_str()), (-8.0, "count"));

        // Same number again: nothing logged.
        save(&db, &edit).unwrap();
        let moves: i64 = db
            .conn()
            .query_row("SELECT COUNT(*) FROM stock_moves", [], |r| r.get(0))
            .unwrap();
        assert_eq!(moves, 2); // initial + one count
    }

    #[test]
    fn a_bad_stock_count_saves_nothing_from_the_edit() {
        let db = Db::in_memory().unwrap();
        let p = save(&db, &cement()).unwrap();
        let mut edit = cement();
        edit.id = Some(p.id);
        edit.price_cents = 99_900;
        edit.stock_count = Some(2.5); // sacks are whole
        let err = save(&db, &edit).unwrap_err();
        assert!(err.to_string().contains("Stock on hand"));
        let after = get(&db, p.id).unwrap();
        assert_eq!((after.price_cents, after.stock), (26_500, 50.0));
    }

    #[test]
    fn a_warn_level_never_set_is_nan_and_never_low_until_typed() {
        let db = Db::in_memory().unwrap();
        let mut nan = cement();
        nan.reorder_level = None;
        nan.initial_stock = 1.0;
        let p = save(&db, &nan).unwrap();
        assert!(!p.reorder_set, "a blank box keeps the warn level NaN");
        assert!(!p.low_stock);
        assert_eq!(low_stock(&db).unwrap().total, 0);
        let typed = save(
            &db,
            &ProductInput {
                id: Some(p.id),
                reorder_level: Some(5.0),
                ..nan.clone()
            },
        )
        .unwrap();
        assert!(typed.reorder_set && typed.low_stock);
        assert_eq!(low_stock(&db).unwrap().total, 1);
        let blank_again = save(
            &db,
            &ProductInput {
                id: Some(p.id),
                ..nan
            },
        )
        .unwrap();
        assert!(
            !blank_again.reorder_set,
            "emptying the box makes it NaN again"
        );
    }

    #[test]
    fn low_stock_and_hidden_products() {
        let db = Db::in_memory().unwrap();
        let p = save(&db, &cement()).unwrap();
        change_stock(&db, p.id, StockReason::Count, 5.0, "").unwrap();
        let low = low_stock(&db).unwrap();
        assert_eq!((low.items.len(), low.total), (1, 1));
        // A warn level of 0 is "no warning", even with nothing left.
        let mut none = cement();
        none.sku = "CMT-0".into();
        none.name = "TEST NO WARNING".into();
        none.reorder_level = Some(0.0);
        none.initial_stock = 0.0;
        let n = save(&db, &none).unwrap();
        assert!(!n.low_stock);
        assert_eq!(low_stock(&db).unwrap().total, 1);
        set_active(&db, p.id, false).unwrap();
        assert_eq!(list(&db, "", false).unwrap().len(), 1);
        assert_eq!(list(&db, "", true).unwrap().len(), 2);
        assert_eq!(low_stock(&db).unwrap().total, 0);
    }

    #[test]
    fn a_nan_item_is_never_low_and_its_first_count_makes_it_known() {
        let db = Db::in_memory().unwrap();
        let p = save(&db, &cement()).unwrap();
        // NaN: what the import does with a blank or minus Stock on Hand.
        db.conn()
            .execute(
                "UPDATE products SET stock = 0, stock_counted = 0 WHERE id = ?1",
                [p.id],
            )
            .unwrap();
        let nan = get(&db, p.id).unwrap();
        assert!(!nan.stock_counted);
        assert!(
            !nan.low_stock,
            "0 is below the warn level, but nobody knows the stock"
        );
        assert_eq!(low_stock(&db).unwrap().total, 0);
        assert_eq!(not_counted(&db).unwrap(), 1);

        // Counted at 0 (the same number the screens hid): known now, and the count is logged.
        let moves_before: i64 = db
            .conn()
            .query_row("SELECT COUNT(*) FROM stock_moves", [], |r| r.get(0))
            .unwrap();
        let counted = change_stock(&db, p.id, StockReason::Count, 0.0, "shelf count").unwrap();
        assert!(counted.stock_counted);
        assert!(counted.low_stock);
        assert_eq!(not_counted(&db).unwrap(), 0);
        let (moves, reason): (i64, String) = db
            .conn()
            .query_row(
                "SELECT (SELECT COUNT(*) FROM stock_moves), (SELECT reason FROM stock_moves ORDER BY id DESC LIMIT 1)",
                [],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .unwrap();
        assert_eq!((moves - moves_before, reason.as_str()), (1, "count"));
    }

    /// A NaN item whose hidden number is minus, like most of the old data.
    pub fn make_nan(db: &Db, id: i64, hidden: f64) {
        db.conn()
            .execute(
                "INSERT INTO stock_moves (product_id, delta, reason, note, created_at)
                 SELECT id, ?2 - stock, 'import', 'old', 0 FROM products WHERE id = ?1",
                params![id, hidden],
            )
            .unwrap();
        db.conn()
            .execute(
                "UPDATE products SET stock = ?2, stock_counted = 0 WHERE id = ?1",
                params![id, hidden],
            )
            .unwrap();
    }

    #[test]
    fn stock_added_to_a_nan_item_starts_from_zero() {
        let db = Db::in_memory().unwrap();
        let p = save(&db, &cement()).unwrap();
        make_nan(&db, p.id, -3.0);
        let after = change_stock(&db, p.id, StockReason::Receive, 5.0, "").unwrap();
        assert_eq!((after.stock, after.stock_counted), (5.0, true));
        // The next one just adds: it is known now.
        let again = change_stock(&db, p.id, StockReason::Receive, 2.0, "").unwrap();
        assert_eq!(again.stock, 7.0);
        let sum: f64 = db
            .conn()
            .query_row(
                "SELECT SUM(delta) FROM stock_moves WHERE product_id = ?1",
                [p.id],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(sum, 7.0, "Stock Movement adds up to Stock on Hand");
    }
}
