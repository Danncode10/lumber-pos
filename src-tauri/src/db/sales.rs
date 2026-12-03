//! Sales: cart quotes, checkout (one transaction), history and daily summary.
//! Prices always come from the products table, never from the screen.

use super::products::{Product, get_with as get_product, record_move};
use super::{Db, now_ms};
use crate::domain::money::Cents;
use crate::domain::products::check_qty;
use crate::domain::sale::{Discount, PaymentInput, Totals, settle, totals, unit_price};
use crate::error::{AppError, AppResult};
use rusqlite::{Connection, OptionalExtension, Row, params};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;

pub const MAX_LINES: usize = 200;

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CartLine {
    pub product_id: i64,
    pub qty: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct QuoteLine {
    pub product_id: i64,
    pub sku: String,
    pub name: String,
    pub unit: String,
    pub qty: f64,
    pub price_cents: Cents,
    pub line_total_cents: Cents,
    pub stock: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Quote {
    pub lines: Vec<QuoteLine>,
    pub totals: Totals,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CheckoutInput {
    pub lines: Vec<CartLine>,
    #[serde(default)]
    pub discount: Discount,
    pub payment: PaymentInput,
    #[serde(default)]
    pub customer: String,
    /// False = rung up without VAT (the 12% is taken out of each price).
    #[serde(default = "yes")]
    pub with_vat: bool,
}

fn yes() -> bool {
    true
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SaleItem {
    pub sku: String,
    pub name: String,
    pub unit: String,
    pub qty: f64,
    pub price_cents: Cents,
    pub line_total_cents: Cents,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Sale {
    pub id: i64,
    pub receipt_no: String,
    pub created_at: i64,
    pub customer: String,
    pub totals: Totals,
    pub payment_method: String,
    pub tendered_cents: Cents,
    pub change_cents: Cents,
    pub reference: String,
    pub item_count: i64,
    /// Empty in lists; filled by `get` and `checkout`.
    pub items: Vec<SaleItem>,
}

fn quote_with(
    conn: &Connection,
    lines: &[CartLine],
    discount: Discount,
    with_vat: bool,
) -> AppResult<(Quote, Vec<Product>)> {
    if lines.len() > MAX_LINES {
        return Err(AppError::invalid(
            "Too many items in one sale. Split it into smaller sales.",
        ));
    }
    let mut out = Vec::with_capacity(lines.len());
    let mut products = Vec::with_capacity(lines.len());
    for line in lines {
        let p = get_product(conn, line.product_id)?;
        if !p.active {
            return Err(AppError::invalid(format!(
                "{} is no longer for sale.",
                p.name
            )));
        }
        let qty = check_qty(line.qty, &p.unit)?;
        let price = unit_price(p.price_cents, with_vat);
        out.push(QuoteLine {
            product_id: p.id,
            sku: p.sku.clone(),
            name: p.name.clone(),
            unit: p.unit.clone(),
            qty,
            price_cents: price,
            line_total_cents: crate::domain::money::line_total(price, qty),
            stock: p.stock,
        });
        products.push(p);
    }
    let priced: Vec<(Cents, f64)> = out.iter().map(|l| (l.price_cents, l.qty)).collect();
    let totals = totals(&priced, discount, with_vat)?;
    Ok((Quote { lines: out, totals }, products))
}

/// Current prices and totals for a cart (shown live while the cashier builds the sale).
pub fn quote(db: &Db, lines: &[CartLine], discount: Discount, with_vat: bool) -> AppResult<Quote> {
    Ok(quote_with(&db.conn(), lines, discount, with_vat)?.0)
}

/// Whether a new sale starts with VAT: the same as the last completed sale (VAT for a new store).
pub fn last_with_vat(db: &Db) -> AppResult<bool> {
    Ok(db
        .conn()
        .query_row(
            "SELECT with_vat FROM sales ORDER BY id DESC LIMIT 1",
            [],
            |r| r.get::<_, bool>(0),
        )
        .optional()?
        .unwrap_or(true))
}

/// Complete a sale: re-price from the database, check stock and payment, save the sale and
/// its items, take the stock out, all in one transaction (all or nothing).
pub fn checkout(db: &Db, input: &CheckoutInput) -> AppResult<Sale> {
    if input.lines.is_empty() {
        return Err(AppError::invalid("Add at least one item first."));
    }
    let customer: String = input
        .customer
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .chars()
        .take(80)
        .collect();

    let mut conn = db.conn();
    let tx = conn.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
    let (quote, products) = quote_with(&tx, &input.lines, input.discount, input.with_vat)?;

    // Same product on two lines: check the combined quantity.
    let mut needed: HashMap<i64, f64> = HashMap::new();
    for l in &quote.lines {
        *needed.entry(l.product_id).or_default() += l.qty;
    }
    for p in &products {
        let want = needed.get(&p.id).copied().unwrap_or(0.0);
        if want > p.stock + 1e-9 {
            return Err(AppError::invalid(format!(
                "Only {} {} of {} left. Receive the delivery in Products first.",
                p.stock, p.unit, p.name
            )));
        }
    }

    let s = settle(quote.totals.total_cents, &input.payment)?;
    let next: i64 = tx.query_row("SELECT COALESCE(MAX(id), 0) + 1 FROM sales", [], |r| {
        r.get(0)
    })?;
    let receipt_no = format!("{next:08}");
    let t = quote.totals;
    tx.execute(
        "INSERT INTO sales (receipt_no, created_at, customer, subtotal_cents, discount_cents, total_cents,
           vatable_cents, vat_cents, payment_method, tendered_cents, change_cents, reference, with_vat)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)",
        params![
            receipt_no, now_ms(), customer, t.subtotal_cents, t.discount_cents, t.total_cents,
            t.vatable_cents, t.vat_cents, input.payment.method.as_str(), s.tendered_cents, s.change_cents, s.reference,
            t.with_vat
        ],
    )?;
    let sale_id = tx.last_insert_rowid();
    for l in &quote.lines {
        tx.execute(
            "INSERT INTO sale_items (sale_id, product_id, sku, name, unit, qty, price_cents, line_total_cents)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
            params![sale_id, l.product_id, l.sku, l.name, l.unit, l.qty, l.price_cents, l.line_total_cents],
        )?;
        tx.execute(
            "UPDATE products SET stock = ROUND(stock - ?1, 3), updated_at = ?2 WHERE id = ?3",
            params![l.qty, now_ms(), l.product_id],
        )?;
        record_move(&tx, l.product_id, -l.qty, "sale", &receipt_no)?;
    }
    let sale = get_with(&tx, sale_id)?;
    tx.commit()?;
    log::info!("sale {receipt_no} completed");
    Ok(sale)
}

const SALE_COLS: &str = "s.id, s.receipt_no, s.created_at, s.customer, s.subtotal_cents, s.discount_cents, \
     s.total_cents, s.vatable_cents, s.vat_cents, s.payment_method, s.tendered_cents, s.change_cents, s.reference, \
     (SELECT COUNT(*) FROM sale_items i WHERE i.sale_id = s.id), s.with_vat";

fn row_to_sale(r: &Row) -> rusqlite::Result<Sale> {
    Ok(Sale {
        id: r.get(0)?,
        receipt_no: r.get(1)?,
        created_at: r.get(2)?,
        customer: r.get(3)?,
        totals: Totals {
            subtotal_cents: r.get(4)?,
            discount_cents: r.get(5)?,
            total_cents: r.get(6)?,
            vatable_cents: r.get(7)?,
            vat_cents: r.get(8)?,
            with_vat: r.get(14)?,
        },
        payment_method: r.get(9)?,
        tendered_cents: r.get(10)?,
        change_cents: r.get(11)?,
        reference: r.get(12)?,
        item_count: r.get(13)?,
        items: Vec::new(),
    })
}

fn get_with(conn: &Connection, id: i64) -> AppResult<Sale> {
    let mut sale = conn
        .query_row(
            &format!("SELECT {SALE_COLS} FROM sales s WHERE s.id = ?1"),
            [id],
            row_to_sale,
        )
        .optional()?
        .ok_or_else(|| AppError::not_found("That sale doesn't exist."))?;
    let mut stmt = conn.prepare(
        "SELECT sku, name, unit, qty, price_cents, line_total_cents FROM sale_items WHERE sale_id = ?1 ORDER BY id",
    )?;
    let items = stmt.query_map([id], |r| {
        Ok(SaleItem {
            sku: r.get(0)?,
            name: r.get(1)?,
            unit: r.get(2)?,
            qty: r.get(3)?,
            price_cents: r.get(4)?,
            line_total_cents: r.get(5)?,
        })
    })?;
    sale.items = items.collect::<Result<_, _>>()?;
    Ok(sale)
}

pub fn get(db: &Db, id: i64) -> AppResult<Sale> {
    get_with(&db.conn(), id)
}

/// One page of sales and how many there are in the period (for the pager).
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SalePage {
    pub items: Vec<Sale>,
    pub total: i64,
}

/// Sales between two moments (ms since 1970), newest first, one page at a time.
/// The screen sends the local day, month or year.
pub fn page(db: &Db, from_ms: i64, to_ms: i64, offset: i64, limit: i64) -> AppResult<SalePage> {
    let conn = db.conn();
    let total = conn.query_row(
        "SELECT COUNT(*) FROM sales WHERE created_at >= ?1 AND created_at < ?2",
        [from_ms, to_ms],
        |r| r.get(0),
    )?;
    let limit = if limit <= 0 {
        50
    } else {
        limit.min(crate::domain::products::MAX_PAGE)
    };
    let mut stmt = conn.prepare(&format!(
        "SELECT {SALE_COLS} FROM sales s WHERE s.created_at >= ?1 AND s.created_at < ?2
         ORDER BY s.created_at DESC, s.id DESC LIMIT ?3 OFFSET ?4"
    ))?;
    let rows = stmt.query_map(
        rusqlite::params![from_ms, to_ms, limit, offset.max(0)],
        row_to_sale,
    )?;
    Ok(SalePage {
        items: rows.collect::<Result<_, _>>()?,
        total,
    })
}

/// Every sale of a period on one page (tests).
#[cfg(test)]
pub fn list(db: &Db, from_ms: i64, to_ms: i64) -> AppResult<Vec<Sale>> {
    Ok(page(db, from_ms, to_ms, 0, crate::domain::products::MAX_PAGE)?.items)
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MethodTotal {
    pub method: String,
    pub count: i64,
    pub total_cents: Cents,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Summary {
    pub count: i64,
    pub total_cents: Cents,
    pub vat_cents: Cents,
    pub discount_cents: Cents,
    pub by_method: Vec<MethodTotal>,
}

pub fn summary(db: &Db, from_ms: i64, to_ms: i64) -> AppResult<Summary> {
    summary_with(&db.conn(), from_ms, to_ms)
}

pub(crate) fn summary_with(conn: &Connection, from_ms: i64, to_ms: i64) -> AppResult<Summary> {
    let (count, total_cents, vat_cents, discount_cents) = conn.query_row(
        "SELECT COUNT(*), COALESCE(SUM(total_cents),0), COALESCE(SUM(vat_cents),0), COALESCE(SUM(discount_cents),0)
         FROM sales WHERE created_at >= ?1 AND created_at < ?2",
        [from_ms, to_ms],
        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
    )?;
    let mut stmt = conn.prepare(
        "SELECT payment_method, COUNT(*), SUM(total_cents) FROM sales
         WHERE created_at >= ?1 AND created_at < ?2 GROUP BY payment_method ORDER BY SUM(total_cents) DESC",
    )?;
    let by_method = stmt
        .query_map([from_ms, to_ms], |r| {
            Ok(MethodTotal {
                method: r.get(0)?,
                count: r.get(1)?,
                total_cents: r.get(2)?,
            })
        })?
        .collect::<Result<_, _>>()?;
    Ok(Summary {
        count,
        total_cents,
        vat_cents,
        discount_cents,
        by_method,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::products::{self, tests::cement};
    use crate::domain::sale::{DiscountKind, PaymentMethod};

    fn cash(cents: Cents) -> PaymentInput {
        PaymentInput {
            method: PaymentMethod::Cash,
            tendered_cents: cents,
            reference: String::new(),
        }
    }

    fn sell(db: &Db, id: i64, qty: f64, tendered: Cents) -> AppResult<Sale> {
        checkout(
            db,
            &CheckoutInput {
                lines: vec![CartLine {
                    product_id: id,
                    qty,
                }],
                discount: Discount::default(),
                payment: cash(tendered),
                customer: String::new(),
                with_vat: true,
            },
        )
    }

    #[test]
    fn checkout_takes_stock_and_saves_receipt() {
        let db = Db::in_memory().unwrap();
        let p = products::save(&db, &cement()).unwrap();
        let sale = sell(&db, p.id, 2.0, 100_000).unwrap();
        assert_eq!(sale.receipt_no, "00000001");
        assert_eq!(sale.totals.total_cents, 53_000);
        assert_eq!(sale.change_cents, 47_000);
        assert_eq!(sale.items.len(), 1);
        assert_eq!(products::get(&db, p.id).unwrap().stock, 48.0);
        assert_eq!(sell(&db, p.id, 1.0, 26_500).unwrap().receipt_no, "00000002");
    }

    #[test]
    fn cannot_sell_more_than_stock() {
        let db = Db::in_memory().unwrap();
        let p = products::save(&db, &cement()).unwrap();
        let err = sell(&db, p.id, 51.0, 10_000_000).unwrap_err();
        assert!(err.to_string().contains("Only 50"));
        assert_eq!(products::get(&db, p.id).unwrap().stock, 50.0);
    }

    #[test]
    fn same_product_on_two_lines_counts_together() {
        let db = Db::in_memory().unwrap();
        let p = products::save(&db, &cement()).unwrap();
        let input = CheckoutInput {
            lines: vec![
                CartLine {
                    product_id: p.id,
                    qty: 30.0,
                },
                CartLine {
                    product_id: p.id,
                    qty: 30.0,
                },
            ],
            discount: Discount::default(),
            payment: cash(100_000_000),
            customer: String::new(),
            with_vat: true,
        };
        assert!(checkout(&db, &input).is_err());
    }

    #[test]
    fn failed_payment_changes_nothing() {
        let db = Db::in_memory().unwrap();
        let p = products::save(&db, &cement()).unwrap();
        assert!(sell(&db, p.id, 2.0, 100).is_err());
        assert_eq!(products::get(&db, p.id).unwrap().stock, 50.0);
        assert!(list(&db, 0, i64::MAX).unwrap().is_empty());
    }

    #[test]
    fn price_comes_from_database_not_screen() {
        let db = Db::in_memory().unwrap();
        let p = products::save(&db, &cement()).unwrap();
        let q = quote(
            &db,
            &[CartLine {
                product_id: p.id,
                qty: 1.0,
            }],
            Discount {
                kind: DiscountKind::Percent,
                value: 10,
            },
            true,
        )
        .unwrap();
        assert_eq!(q.lines[0].price_cents, 26_500);
        assert_eq!(q.totals.total_cents, 23_850);
    }

    #[test]
    fn sale_without_vat_charges_less_and_is_remembered_for_the_next_sale() {
        let db = Db::in_memory().unwrap();
        assert!(last_with_vat(&db).unwrap(), "a new store starts with VAT");
        let p = products::save(&db, &cement()).unwrap();
        let sale = checkout(
            &db,
            &CheckoutInput {
                lines: vec![CartLine {
                    product_id: p.id,
                    qty: 2.0,
                }],
                discount: Discount::default(),
                payment: cash(50_000),
                customer: String::new(),
                with_vat: false,
            },
        )
        .unwrap();
        // ₱265.00 shelf price → ₱236.61 without VAT, × 2.
        assert_eq!(sale.items[0].price_cents, 23_661);
        assert_eq!(sale.totals.total_cents, 47_322);
        assert_eq!((sale.totals.vatable_cents, sale.totals.vat_cents), (0, 0));
        assert!(!get(&db, sale.id).unwrap().totals.with_vat);
        assert!(!last_with_vat(&db).unwrap());

        sell(&db, p.id, 1.0, 26_500).unwrap();
        assert!(last_with_vat(&db).unwrap());
        assert_eq!(summary(&db, 0, i64::MAX).unwrap().vat_cents, 2_839);
    }

    #[test]
    fn hidden_products_cannot_be_sold() {
        let db = Db::in_memory().unwrap();
        let p = products::save(&db, &cement()).unwrap();
        products::set_active(&db, p.id, false).unwrap();
        assert!(sell(&db, p.id, 1.0, 100_000).is_err());
    }

    #[test]
    fn summary_by_payment_method() {
        let db = Db::in_memory().unwrap();
        let p = products::save(&db, &cement()).unwrap();
        sell(&db, p.id, 1.0, 26_500).unwrap();
        checkout(
            &db,
            &CheckoutInput {
                lines: vec![CartLine {
                    product_id: p.id,
                    qty: 2.0,
                }],
                discount: Discount::default(),
                payment: PaymentInput {
                    method: PaymentMethod::GCash,
                    tendered_cents: 0,
                    reference: "ABC123".into(),
                },
                customer: "Juan Dela Cruz".into(),
                with_vat: true,
            },
        )
        .unwrap();
        let s = summary(&db, 0, i64::MAX).unwrap();
        assert_eq!((s.count, s.total_cents), (2, 79_500));
        assert_eq!(s.by_method[0].method, "GCash");
        let full = get(&db, list(&db, 0, i64::MAX).unwrap()[0].id).unwrap();
        assert_eq!(full.customer, "Juan Dela Cruz");
    }
}
