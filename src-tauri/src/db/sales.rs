//! Sales: cart quotes, checkout (one transaction), history and daily summary.
//! Prices always come from the products table, never from the screen.

use super::products::{Product, get_with as get_product, record_move};
use super::{Db, now_ms};
use crate::domain::invoice::{
    self, EntryFigures, InvType, InvoiceInput, PriceLevel, entry_figures,
};
use crate::domain::money::Cents;
use crate::domain::money::line_total;
use crate::domain::prices::{Change, PriceField, Prices};
use crate::domain::products::check_qty;
use crate::domain::sale::{
    Discount, DiscountKind, LineAdjust, PaymentInput, PaymentMethod, Totals, check_sale_discount,
    line_price, new_cost, new_retail_price, settle, spread_discount, totals_of, unit_price,
};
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
    /// Which price (Customer Sales Entry's "Select Price"). The counter screen always uses Retail.
    #[serde(default)]
    pub level: PriceLevel,
    /// Override and discount typed in Customer Query Details (checked against the database).
    #[serde(default)]
    pub adjust: LineAdjust,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct QuoteLine {
    pub product_id: i64,
    pub sku: String,
    pub name: String,
    pub unit: String,
    pub qty: f64,
    /// Unit price charged (the override, else the list price).
    pub price_cents: Cents,
    /// Price from the database for the chosen level.
    pub list_price_cents: Cents,
    pub discount_cents: Cents,
    /// Amount of the line: price × qty − discount.
    pub line_total_cents: Cents,
    pub stock: f64,
    pub level: PriceLevel,
    pub override_reason: String,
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
    /// The encoder confirmed a discount that sells the invoice below cost.
    #[serde(default)]
    pub discount_below_cost_ok: bool,
    pub payment: PaymentInput,
    #[serde(default)]
    pub customer: String,
    /// False = rung up without VAT (the 12% is taken out of each price).
    #[serde(default = "yes")]
    pub with_vat: bool,
    /// Customer Sales Entry (the old billing window): the paper invoice's details. Like the old
    /// program, such a sale may take stock below zero (back-office encoding of what was already sold).
    #[serde(default)]
    pub invoice: Option<InvoiceInput>,
    /// A cashier's override or discount (8.1): the encoder or admin who approved it at the counter.
    #[serde(default)]
    pub supervisor: Option<Approval>,
}

/// The supervisor's Username and Password, typed at SAVE.
#[derive(Debug, Clone, Deserialize)]
pub struct Approval {
    pub username: String,
    pub password: String,
}

impl CheckoutInput {
    /// An override or a discount on any line, or a discount on the whole invoice: a cashier needs a supervisor.
    pub fn needs_supervisor(&self) -> bool {
        self.discount.kind != DiscountKind::None
            || self.lines.iter().any(|l| {
                l.adjust.override_cents.is_some() || l.adjust.discount.kind != DiscountKind::None
            })
    }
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
    /// retail, terms30, terms60 or wholesale.
    pub price_level: String,
    /// Price from the database when sold (differs from `price_cents` after an override).
    pub list_price_cents: Cents,
    pub discount_cents: Cents,
    pub override_reason: String,
    /// This line's share of the discount on the whole sale (Cash / Credit / profit take it off).
    pub sale_discount_cents: Cents,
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
    /// Customer Sales Entry details; empty for counter sales.
    pub inv_ref: String,
    pub inv_type: String,
    pub terms: String,
    pub po_number: String,
    pub address: String,
    pub encoded_by: String,
}

fn quote_with(
    conn: &Connection,
    lines: &[CartLine],
    discount: Discount,
    discount_below_cost_ok: bool,
    with_vat: bool,
    prices_at: Option<i64>,
) -> AppResult<(Quote, Vec<Product>)> {
    if lines.len() > MAX_LINES {
        return Err(AppError::invalid(
            "Too many items in one sale. Split it into smaller sales.",
        ));
    }
    let mut out = Vec::with_capacity(lines.len());
    let mut products = Vec::with_capacity(lines.len());
    for line in lines {
        let mut p = get_product(conn, line.product_id)?;
        // An invoice encoded with an earlier Date is priced as the item was on that day.
        if let Some(at) = prices_at {
            if line.adjust.new_retail_price {
                return Err(AppError::invalid(
                    "A new Retail Price is set on today's invoices. The Date is not today.",
                ));
            }
            let now = Prices {
                cash: p.price_cents,
                cost: p.cost_cents,
                credit: p.levels.credit_cents,
                price_a: p.levels.price_a_cents,
                price_b: p.levels.price_b_cents,
            };
            let then = super::prices::prices_at(conn, p.id, at, now)?;
            p.price_cents = then.cash;
            p.cost_cents = then.cost;
            p.levels.credit_cents = then.credit;
            p.levels.price_a_cents = then.price_a;
            p.levels.price_b_cents = then.price_b;
        }
        if !p.active {
            return Err(AppError::invalid(format!(
                "{} is no longer for sale.",
                p.name
            )));
        }
        let qty = check_qty(line.qty, &p.unit)?;
        // A new Unit Price (cost) with the New Retail Price: the line is costed at it.
        if let Some(cost) = new_cost(&line.adjust, &p.name)? {
            p.cost_cents = cost;
        }
        let shelf = line.level.price(p.price_cents, p.levels, &p.name)?;
        // "New Retail Price": priced at the new price like an ordinary sale; checkout saves it.
        let (shelf, adjust) =
            new_retail_price(line.level, shelf, p.cost_cents, &line.adjust, &p.name)?;
        let list = unit_price(shelf, with_vat);
        let charged = line_price(
            list,
            unit_price(p.cost_cents, with_vat),
            qty,
            &adjust,
            &p.name,
        )?;
        out.push(QuoteLine {
            product_id: p.id,
            sku: p.sku.clone(),
            name: p.name.clone(),
            unit: p.unit.clone(),
            qty,
            price_cents: charged.unit_cents,
            list_price_cents: list,
            discount_cents: charged.discount_cents,
            line_total_cents: charged.amount_cents,
            stock: p.stock,
            level: line.level,
            override_reason: if charged.unit_cents == list {
                String::new()
            } else {
                adjust.reason.trim().to_string()
            },
        });
        products.push(p);
    }
    let amounts: Vec<Cents> = out.iter().map(|l| l.line_total_cents).collect();
    let totals = totals_of(&amounts, discount, with_vat)?;
    let cost: Cents = out
        .iter()
        .zip(&products)
        .map(|(l, p)| line_total(unit_price(p.cost_cents, with_vat), l.qty))
        .sum();
    check_sale_discount(&totals, cost, discount_below_cost_ok)?;
    Ok((Quote { lines: out, totals }, products))
}

/// Current prices and totals for a cart (shown live while the cashier builds the sale).
pub fn quote(
    db: &Db,
    lines: &[CartLine],
    discount: Discount,
    discount_below_cost_ok: bool,
    with_vat: bool,
) -> AppResult<Quote> {
    quote_at(db, lines, discount, discount_below_cost_ok, with_vat, None)
}

/// `quote` with the prices of an earlier day (`prices_at`), like `checkout` does for that Date.
pub fn quote_at(
    db: &Db,
    lines: &[CartLine],
    discount: Discount,
    discount_below_cost_ok: bool,
    with_vat: bool,
    prices_at: Option<i64>,
) -> AppResult<Quote> {
    Ok(quote_with(
        &db.conn(),
        lines,
        discount,
        discount_below_cost_ok,
        with_vat,
        prices_at,
    )?
    .0)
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
/// Lines marked "New Retail Price": the item's Cash Price becomes the typed price, with a row in the
/// price history, in the sale's transaction (a refused sale changes no price). Old sales keep their
/// own price. Two different new prices for one item on one invoice are refused.
fn save_new_retail_prices(
    conn: &Connection,
    lines: &[CartLine],
    products: &[Product],
    inv_ref: Option<&str>,
) -> AppResult<()> {
    let mut set: HashMap<i64, Cents> = HashMap::new();
    let note = match inv_ref {
        Some(no) => format!("Customer Sales Entry, INV REF NO {no}"),
        None => "Customer Sales Entry".to_string(),
    };
    for (line, p) in lines.iter().zip(products) {
        let (true, Some(price)) = (line.adjust.new_retail_price, line.adjust.override_cents) else {
            continue;
        };
        // `products` carry the line's new cost; the item's saved prices are read again here.
        let p = &get_product(conn, p.id)?;
        if let Some(cost) = line.adjust.new_cost_cents.filter(|&c| c != p.cost_cents) {
            conn.execute(
                "UPDATE products SET cost_cents = ?1, updated_at = ?2 WHERE id = ?3",
                params![cost, now_ms(), p.id],
            )?;
            super::prices::record(
                conn,
                p.id,
                &[Change {
                    field: PriceField::Cost,
                    old: Some(p.cost_cents),
                    new: cost,
                }],
                &note,
            )?;
        }
        match set.insert(p.id, price) {
            Some(other) if other != price => {
                return Err(AppError::invalid(format!(
                    "{} has two different new Retail Prices on this invoice.",
                    p.name
                )));
            }
            Some(_) => continue,
            None => {}
        }
        if price == p.price_cents {
            continue;
        }
        conn.execute(
            "UPDATE products SET price_cents = ?1, price_has_vat = 1, updated_at = ?2 WHERE id = ?3",
            params![price, now_ms(), p.id],
        )?;
        super::prices::record(
            conn,
            p.id,
            &[Change {
                field: PriceField::Cash,
                old: Some(p.price_cents),
                new: price,
            }],
            &note,
        )?;
    }
    Ok(())
}

pub fn checkout(db: &Db, input: &CheckoutInput) -> AppResult<Sale> {
    if input.lines.is_empty() {
        return Err(AppError::invalid("Add at least one item first."));
    }
    let customer = crate::domain::customers::clean_name(&input.customer)?;

    let now = now_ms();
    let inv = input
        .invoice
        .as_ref()
        .map(|i| invoice::clean(i, &customer, now))
        .transpose()?;
    // The payment must match the INV TYPE: CASH is paid in full now, CHARGE is owed.
    let mut payment = input.payment.clone();
    match inv.as_ref().map(|i| i.inv_type) {
        Some(t) => payment.method = invoice::payment_method(t, payment.method)?,
        None if payment.method == PaymentMethod::Charge => {
            return Err(AppError::invalid(
                "A charge sale is entered in Customer Sales Entry.",
            ));
        }
        None => {}
    }

    let mut conn = db.conn();
    let tx = conn.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
    let (quote, products) = quote_with(
        &tx,
        &input.lines,
        input.discount,
        input.discount_below_cost_ok,
        input.with_vat,
        input.invoice.as_ref().and_then(|i| i.sold_at),
    )?;

    if let Some(i) = &inv {
        let used: Option<i64> = tx
            .query_row(
                "SELECT id FROM sales WHERE inv_ref = ?1 COLLATE NOCASE",
                [&i.inv_ref],
                |r| r.get(0),
            )
            .optional()?;
        if used.is_some() {
            return Err(AppError::invalid(format!(
                "INV REF NO {} already exists.",
                i.inv_ref
            )));
        }
        if i.inv_type == InvType::Cash {
            payment.tendered_cents = quote.totals.total_cents;
        }
    }

    // Same product on two lines: check the combined quantity (counter sales only; an encoded
    // invoice records what was already sold, so stock may go below zero like in the old program).
    // A NaN item (not counted yet) may be sold: its stock is unknown, so there is nothing to check.
    let mut needed: HashMap<i64, f64> = HashMap::new();
    for l in &quote.lines {
        *needed.entry(l.product_id).or_default() += l.qty;
    }
    for p in products.iter().filter(|p| inv.is_none() && p.stock_counted) {
        let want = needed.get(&p.id).copied().unwrap_or(0.0);
        if want > p.stock + 1e-9 {
            return Err(AppError::invalid(format!(
                "Only {} {} of {} left. Receive the delivery in Products first.",
                p.stock, p.unit, p.name
            )));
        }
    }

    save_new_retail_prices(
        &tx,
        &input.lines,
        &products,
        inv.as_ref().map(|i| i.inv_ref.as_str()),
    )?;

    let s = settle(quote.totals.total_cents, &payment)?;
    let (customer_id, customer) = super::customers::ensure(
        &tx,
        &customer,
        inv.as_ref().map_or("", |i| i.address.as_str()),
        now,
    )?;
    // The next id ever given (a deleted invoice's slip number is never given again).
    let next: i64 = tx.query_row(
        "SELECT MAX(COALESCE((SELECT seq FROM sqlite_sequence WHERE name = 'sales'), 0),
                    COALESCE((SELECT MAX(id) FROM sales), 0)) + 1",
        [],
        |r| r.get(0),
    )?;
    let receipt_no = format!("{next:08}");
    let t = quote.totals;
    tx.execute(
        "INSERT INTO sales (receipt_no, created_at, customer, subtotal_cents, discount_cents, total_cents,
           vatable_cents, vat_cents, payment_method, tendered_cents, change_cents, reference, with_vat,
           inv_ref, inv_type, terms, po_number, address, encoded_by, customer_id, agent)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19, ?20, ?19)", // Sales Agent = whoever is logged on (the user, 2026-12-17)
        params![
            receipt_no, inv.as_ref().map_or(now, |i| i.sold_at), customer, t.subtotal_cents, t.discount_cents, t.total_cents,
            t.vatable_cents, t.vat_cents, payment.method.as_str(), s.tendered_cents, s.change_cents, s.reference,
            t.with_vat,
            inv.as_ref().map_or("", |i| i.inv_ref.as_str()),
            inv.as_ref().map_or("", |i| i.inv_type.as_str()),
            inv.as_ref().map_or("", |i| i.terms.as_str()),
            inv.as_ref().map_or("", |i| i.po_number.as_str()),
            inv.as_ref().map_or("", |i| i.address.as_str()),
            inv.as_ref().map_or("", |i| i.encoded_by.as_str()),
            customer_id,
        ],
    )?;
    let sale_id = tx.last_insert_rowid();
    let amounts: Vec<Cents> = quote.lines.iter().map(|l| l.line_total_cents).collect();
    let shares = spread_discount(&amounts, t.discount_cents);
    for ((l, p), share) in quote.lines.iter().zip(&products).zip(shares) {
        tx.execute(
            "INSERT INTO sale_items (sale_id, product_id, sku, name, unit, qty, price_cents, line_total_cents, price_level, cost_cents,
               list_price_cents, discount_cents, override_reason, sale_discount_cents)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14)",
            params![sale_id, l.product_id, l.sku, l.name, l.unit, l.qty, l.price_cents, l.line_total_cents, l.level.as_str(), p.cost_cents,
                l.list_price_cents, l.discount_cents, l.override_reason, share],
        )?;
        tx.execute(
            "UPDATE products SET stock = ROUND(stock - ?1, 3), updated_at = ?2 WHERE id = ?3",
            params![l.qty, now, l.product_id],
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
     (SELECT COUNT(*) FROM sale_items i WHERE i.sale_id = s.id), s.with_vat, \
     s.inv_ref, s.inv_type, s.terms, s.po_number, s.address, s.encoded_by";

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
        inv_ref: r.get(15)?,
        inv_type: r.get(16)?,
        terms: r.get(17)?,
        po_number: r.get(18)?,
        address: r.get(19)?,
        encoded_by: r.get(20)?,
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
        "SELECT sku, name, unit, qty, price_cents, line_total_cents, price_level, list_price_cents, discount_cents, override_reason,
                sale_discount_cents
           FROM sale_items WHERE sale_id = ?1 ORDER BY id",
    )?;
    let items = stmt.query_map([id], |r| {
        Ok(SaleItem {
            sku: r.get(0)?,
            name: r.get(1)?,
            unit: r.get(2)?,
            qty: r.get(3)?,
            price_cents: r.get(4)?,
            line_total_cents: r.get(5)?,
            price_level: r.get(6)?,
            list_price_cents: r.get(7)?,
            discount_cents: r.get(8)?,
            override_reason: r.get(9)?,
            sale_discount_cents: r.get(10)?,
        })
    })?;
    sale.items = items.collect::<Result<_, _>>()?;
    Ok(sale)
}

/// One row of View Customer Sales Entry: one item line of a sale, in the old screen's columns.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EntryRow {
    pub sale_id: i64,
    /// Trandate.
    pub sold_at: i64,
    /// Inv. no: the INV REF NO, or the slip number for a counter sale.
    pub inv_no: String,
    pub customer: String,
    pub description: String,
    pub qty: f64,
    pub unit_cost_cents: Cents,
    /// S-Price.
    pub price_cents: Cents,
    pub freight_cents: Cents,
    #[serde(flatten)]
    pub figures: EntryFigures,
    /// Mode of Payment (`sales.payment_method`: Cash, GCash, MariBank, BankTransfer, Cheque, Charge…).
    pub payment_method: String,
    /// Its Ref No. (GCash / bank reference, cheque number); empty for cash.
    pub reference: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EntryTotals {
    pub cash_cents: Cents,
    pub cost_cents: Cents,
    pub credit_cents: Cents,
    pub profit_cents: Cents,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EntryPage {
    /// One page of lines (`offset`, at most `limit`); the totals and `total_rows` always cover every line.
    pub rows: Vec<EntryRow>,
    pub total_rows: i64,
    pub totals: EntryTotals,
}

/// Lines sent per page: the screen shows the newest first and asks for more while scrolling, so a year
/// never crosses to the screen (or is drawn) at once.
pub const ENTRY_PAGE: usize = 200;
/// Most lines one request may ask for.
pub const MAX_ENTRY_PAGE: usize = 1_000;
const DAY_MS: i64 = 86_400_000;

/// View Customer Sales-Agent (8.4): only one SALES AGENT's or one ENCODER's lines (blank = everyone).
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Who {
    pub agent: String,
    pub encoder: String,
}

/// The names to pick from: SALES AGENT and ENCODER. Their lists came from their staff table; ours are the staff
/// (Setup → Employee) and every name already on a sale (their old agents and encoders aren't staff here).
/// `staff` = only who works here now: the names an invoice's Sales Agent can be changed to.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct People {
    pub staff: Vec<String>,
    pub agents: Vec<String>,
    pub encoders: Vec<String>,
}

pub fn people(db: &Db) -> AppResult<People> {
    let conn = db.conn();
    let names = |column: &str| -> AppResult<Vec<String>> {
        let mut stmt = conn.prepare(&format!(
            "SELECT name FROM (SELECT DISTINCT {column} AS name FROM sales WHERE {column} <> ''
               UNION SELECT username FROM users WHERE active = 1)
             ORDER BY name COLLATE NOCASE"
        ))?;
        let mut out: Vec<String> = Vec::new();
        for n in stmt.query_map([], |r| r.get::<_, String>(0))? {
            let n = n?;
            if !out.iter().any(|o| o.eq_ignore_ascii_case(&n)) {
                out.push(n);
            }
        }
        Ok(out)
    };
    let staff = conn
        .prepare("SELECT username FROM users WHERE active = 1 ORDER BY username COLLATE NOCASE")?
        .query_map([], |r| r.get(0))?
        .collect::<Result<_, _>>()?;
    Ok(People {
        staff,
        agents: names("agent")?,
        encoders: names("encoded_by")?,
    })
}

/// Every sale line from `from_ms` up to `to_ms`, ordered like the old screen: by day, then Inv. no
/// and Description (Display), or by day, Description and Inv. no (Display by Description).
/// `each` gets every row; the totals are returned.
pub(crate) fn entries_with(
    conn: &Connection,
    from_ms: i64,
    to_ms: i64,
    tz_offset_min: i32,
    by_description: bool,
    who: &Who,
    mut each: impl FnMut(EntryRow),
) -> AppResult<EntryTotals> {
    if !(-14 * 60..=14 * 60).contains(&tz_offset_min) {
        return Err(AppError::invalid("The computer's time zone looks wrong."));
    }
    if from_ms < 0 || to_ms <= from_ms || to_ms - from_ms > 367 * DAY_MS {
        return Err(AppError::invalid(
            "Pick the Trandate range again (at most one year).",
        ));
    }
    // Newest day first (owner, 2026-12-06); in a day the latest invoice first, or by Description.
    let order = if by_description {
        "day DESC, i.name COLLATE NOCASE, s.created_at DESC, s.id DESC, i.id"
    } else {
        "day DESC, s.created_at DESC, s.id DESC, i.id"
    };
    let mut stmt = conn.prepare(&format!(
        "SELECT s.id, s.created_at, CASE WHEN s.inv_ref <> '' THEN s.inv_ref ELSE s.receipt_no END AS inv,
                s.customer, i.name, i.qty, i.cost_cents, i.price_cents, i.line_total_cents - i.sale_discount_cents,
                s.payment_method = 'Charge', (s.created_at + ?3) / {DAY_MS} AS day, s.payment_method, s.reference
         FROM sale_items i JOIN sales s ON s.id = i.sale_id
         WHERE s.created_at >= ?1 AND s.created_at < ?2
           AND (?4 = '' OR s.agent = ?4 COLLATE NOCASE) AND (?5 = '' OR s.encoded_by = ?5 COLLATE NOCASE)
         ORDER BY {order}"
    ))?;
    let mut rows = stmt.query(params![
        from_ms,
        to_ms,
        i64::from(tz_offset_min) * 60_000,
        who.agent.trim(),
        who.encoder.trim()
    ])?;
    let mut totals = EntryTotals::default();
    while let Some(r) = rows.next()? {
        let (qty, cost, price, amount): (f64, Cents, Cents, Cents) =
            (r.get(5)?, r.get(6)?, r.get(7)?, r.get(8)?);
        // `amount` is net of the line's discount and its share of the sale's discount, so both
        // come off Cash / Credit and the profit.
        let figures = entry_figures(r.get(9)?, price, cost, qty, amount, 0);
        totals.cash_cents += figures.cash_cents;
        totals.credit_cents += figures.credit_cents;
        totals.cost_cents += figures.cost_cents;
        totals.profit_cents += figures.net_cents;
        each(EntryRow {
            sale_id: r.get(0)?,
            sold_at: r.get(1)?,
            inv_no: r.get(2)?,
            customer: r.get(3)?,
            description: r.get(4)?,
            qty,
            unit_cost_cents: cost,
            price_cents: price,
            freight_cents: 0,
            figures,
            payment_method: r.get(11)?,
            reference: r.get(12)?,
        });
    }
    Ok(totals)
}

/// View Customer Sales Entry for a Trandate range: the lines from `offset` (at most `limit`, 0 = [`ENTRY_PAGE`]),
/// with the totals of every line.
#[allow(clippy::too_many_arguments)]
pub fn entries(
    db: &Db,
    from_ms: i64,
    to_ms: i64,
    tz_offset_min: i32,
    by_description: bool,
    who: &Who,
    offset: usize,
    limit: usize,
) -> AppResult<EntryPage> {
    let limit = if limit == 0 {
        ENTRY_PAGE
    } else {
        limit.min(MAX_ENTRY_PAGE)
    };
    let mut rows = Vec::new();
    let mut total_rows: usize = 0;
    let totals = entries_with(
        &db.conn(),
        from_ms,
        to_ms,
        tz_offset_min,
        by_description,
        who,
        |row| {
            if total_rows >= offset && rows.len() < limit {
                rows.push(row);
            }
            total_rows += 1;
        },
    )?;
    Ok(EntryPage {
        rows,
        total_rows: i64::try_from(total_rows).unwrap_or(i64::MAX),
        totals,
    })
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
    // Discounts given = discounts on whole sales + discounts on single lines (Customer Query Details).
    let (count, total_cents, vat_cents, discount_cents) = conn.query_row(
        "SELECT COUNT(*), COALESCE(SUM(total_cents),0), COALESCE(SUM(vat_cents),0),
                COALESCE(SUM(discount_cents),0) + COALESCE((SELECT SUM(i.discount_cents) FROM sale_items i
                    JOIN sales s ON s.id = i.sale_id WHERE s.created_at >= ?1 AND s.created_at < ?2), 0)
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
                discount_below_cost_ok: false,
                invoice: None,
                lines: vec![CartLine {
                    adjust: Default::default(),
                    level: Default::default(),
                    product_id: id,
                    qty,
                }],
                discount: Discount::default(),
                payment: cash(tendered),
                customer: String::new(),
                with_vat: true,
                supervisor: None,
            },
        )
    }

    fn encode(db: &Db, lines: Vec<CartLine>, inv: InvoiceInput, customer: &str) -> AppResult<Sale> {
        checkout(
            db,
            &CheckoutInput {
                discount_below_cost_ok: false,
                lines,
                discount: Discount::default(),
                // The screen sends Cash with 0 tendered: the INV TYPE decides how it is paid.
                payment: cash(0),
                customer: customer.into(),
                with_vat: true,
                invoice: Some(inv),
                supervisor: None,
            },
        )
    }

    fn line(product_id: i64, qty: f64, level: PriceLevel) -> CartLine {
        CartLine {
            adjust: Default::default(),
            product_id,
            qty,
            level,
        }
    }

    fn inv(no: &str) -> InvoiceInput {
        InvoiceInput {
            inv_ref: no.into(),
            ..InvoiceInput::default()
        }
    }

    #[test]
    fn a_cash_invoice_is_paid_in_full_and_its_number_is_kept() {
        let db = Db::in_memory().unwrap();
        let p = products::save(&db, &cement()).unwrap();
        let mut i = inv("T0001dr");
        i.po_number = "PO-7".into();
        i.encoded_by = "ana".into();
        let s = encode(&db, vec![line(p.id, 2.0, PriceLevel::Retail)], i, "").unwrap();
        let agent: String = db
            .conn()
            .query_row("SELECT agent FROM sales WHERE id = ?1", [s.id], |r| {
                r.get(0)
            })
            .unwrap();
        assert_eq!(agent, "ana", "whoever is logged on is the Sales Agent");
        let ledger = crate::db::stock::item_ledger(&db, p.id, 0, now_ms() + DAY_MS).unwrap();
        assert_eq!(ledger.rows.last().unwrap().agent, "ana");
        assert_eq!(
            (
                s.inv_ref.as_str(),
                s.inv_type.as_str(),
                s.terms.as_str(),
                s.po_number.as_str()
            ),
            ("T0001dr", "CASH", "CASH", "PO-7")
        );
        assert_eq!(
            (s.payment_method.as_str(), s.tendered_cents, s.change_cents),
            ("Cash", 53_000, 0)
        );
        assert_eq!(s.items[0].price_level, "retail");
        // The same paper invoice number can't be saved twice (any case).
        let err = encode(
            &db,
            vec![line(p.id, 1.0, PriceLevel::Retail)],
            inv("T0001DR"),
            "",
        )
        .unwrap_err()
        .to_string();
        assert!(err.contains("already exists"), "{err}");
        assert_eq!(products::get(&db, p.id).unwrap().stock, 48.0);
    }

    #[test]
    fn terms_prices_come_from_the_product_and_a_missing_one_is_refused() {
        let db = Db::in_memory().unwrap();
        let mut input = cement();
        input.levels = crate::domain::products::PriceLevels {
            credit_cents: 28_000,
            price_a_cents: 29_000,
            price_b_cents: 0,
        };
        let p = products::save(&db, &input).unwrap();
        let q = quote(
            &db,
            &[
                line(p.id, 1.0, PriceLevel::Terms30),
                line(p.id, 1.0, PriceLevel::Terms60),
            ],
            Discount::default(),
            false,
            true,
        )
        .unwrap();
        assert_eq!(q.totals.total_cents, 57_000);
        assert!(
            encode(
                &db,
                vec![line(p.id, 1.0, PriceLevel::Wholesale)],
                inv("1"),
                ""
            )
            .is_err()
        );
    }

    #[test]
    fn an_override_or_any_discount_needs_a_supervisor_for_a_cashier() {
        let mut input = CheckoutInput {
            discount_below_cost_ok: false,
            lines: vec![line(1, 1.0, PriceLevel::Retail)],
            discount: Discount::default(),
            payment: cash(100_000),
            customer: String::new(),
            with_vat: true,
            invoice: None,
            supervisor: None,
        };
        assert!(!input.needs_supervisor());
        input.lines[0].adjust.override_cents = Some(25_000);
        assert!(input.needs_supervisor());
        input.lines[0].adjust.override_cents = None;
        input.discount = Discount {
            kind: DiscountKind::Percent,
            value: 5,
        };
        assert!(input.needs_supervisor());
    }

    #[test]
    fn the_counter_sells_a_nan_item_without_a_stock_check() {
        let db = Db::in_memory().unwrap();
        let p = products::save(&db, &cement()).unwrap();
        db.conn()
            .execute(
                "UPDATE products SET stock = 0, stock_counted = 0 WHERE id = ?1",
                [p.id],
            )
            .unwrap();
        let mut input = CheckoutInput {
            discount_below_cost_ok: false,
            lines: vec![line(p.id, 3.0, PriceLevel::Retail)],
            discount: Discount::default(),
            payment: cash(100_000),
            customer: String::new(),
            with_vat: true,
            invoice: None,
            supervisor: None,
        };
        checkout(&db, &input).unwrap();
        // Still NaN after the sale: only a count makes it known.
        assert!(!products::get(&db, p.id).unwrap().stock_counted);
        // A counted item at 0 is refused as before.
        db.conn()
            .execute(
                "UPDATE products SET stock_counted = 1, stock = 0 WHERE id = ?1",
                [p.id],
            )
            .unwrap();
        input.lines = vec![line(p.id, 1.0, PriceLevel::Retail)];
        assert!(checkout(&db, &input).is_err());
    }

    #[test]
    fn a_cash_invoice_keeps_its_mode_of_payment_and_ref_no() {
        let db = Db::in_memory().unwrap();
        let p = products::save(&db, &cement()).unwrap();
        let paid = |no: &str, method: PaymentMethod, reference: &str| {
            checkout(
                &db,
                &CheckoutInput {
                    discount_below_cost_ok: false,
                    lines: vec![line(p.id, 1.0, PriceLevel::Retail)],
                    discount: Discount::default(),
                    payment: PaymentInput {
                        method,
                        tendered_cents: 0,
                        reference: reference.into(),
                    },
                    customer: String::new(),
                    with_vat: true,
                    invoice: Some(inv(no)),
                    supervisor: None,
                },
            )
        };
        // A GCash or cheque payment needs its number; nothing is saved without it.
        assert!(paid("G-1", PaymentMethod::GCash, " ").is_err());
        assert!(paid("G-1", PaymentMethod::Cheque, "").is_err());
        let s = paid("G-1", PaymentMethod::MariBank, " MB-7781 ").unwrap();
        assert_eq!(
            (
                s.payment_method.as_str(),
                s.reference.as_str(),
                s.tendered_cents,
                s.change_cents
            ),
            ("MariBank", "MB-7781", s.totals.total_cents, 0)
        );
        let c = paid("G-2", PaymentMethod::Cheque, "004512").unwrap();
        assert_eq!(get(&db, c.id).unwrap().payment_method, "Cheque");
        let cash = paid("G-3", PaymentMethod::Cash, "").unwrap();
        assert_eq!(
            (cash.payment_method.as_str(), cash.tendered_cents),
            ("Cash", cash.totals.total_cents)
        );
    }

    #[test]
    fn a_charge_invoice_is_owed_and_needs_a_customer() {
        let db = Db::in_memory().unwrap();
        let p = products::save(&db, &cement()).unwrap();
        let mut i = inv("C-1");
        i.inv_type = InvType::Charge;
        i.terms = "30 DAYS".into();
        assert!(
            encode(
                &db,
                vec![line(p.id, 1.0, PriceLevel::Retail)],
                i.clone(),
                ""
            )
            .is_err()
        );
        let s = encode(
            &db,
            vec![line(p.id, 1.0, PriceLevel::Retail)],
            i,
            "Sample Builders",
        )
        .unwrap();
        assert_eq!(
            (
                s.payment_method.as_str(),
                s.tendered_cents,
                s.terms.as_str()
            ),
            ("Charge", 0, "30 DAYS")
        );
        // The sale points at its customer (for the AR Ledger and payments).
        let (customer_id, named): (Option<i64>, i64) = db
            .conn()
            .query_row(
                "SELECT s.customer_id, c.id FROM sales s JOIN customers c ON c.name = 'Sample Builders'
                  WHERE s.id = ?1",
                [s.id],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .unwrap();
        assert_eq!(customer_id, Some(named));
        // A charge can't be rung up on the counter screen (no invoice).
        let mut counter = cash(0);
        counter.method = PaymentMethod::Charge;
        let err = checkout(
            &db,
            &CheckoutInput {
                discount_below_cost_ok: false,
                lines: vec![line(p.id, 1.0, PriceLevel::Retail)],
                discount: Discount::default(),
                payment: counter,
                customer: "X".into(),
                with_vat: true,
                invoice: None,
                supervisor: None,
            },
        );
        assert!(err.is_err());
    }

    #[test]
    fn an_encoded_invoice_may_take_stock_below_zero_and_keeps_its_date() {
        let db = Db::in_memory().unwrap();
        let p = products::save(&db, &cement()).unwrap(); // 50 in stock
        let mut i = inv("OLD-DAY");
        let day = now_ms() - 2 * 86_400_000;
        i.sold_at = Some(day);
        let s = encode(&db, vec![line(p.id, 60.0, PriceLevel::Retail)], i, "").unwrap();
        assert_eq!(s.created_at, day);
        assert_eq!(products::get(&db, p.id).unwrap().stock, -10.0);
        // The counter screen still refuses to sell more than there is.
        assert!(sell(&db, p.id, 1.0, 100_000).is_err());
    }

    #[test]
    fn view_customer_sales_entry_lists_lines_with_cost_and_profit() {
        let db = Db::in_memory().unwrap();
        let mut input = cement(); // ₱265.00
        input.cost_cents = 20_000;
        let p = products::save(&db, &input).unwrap();
        encode(
            &db,
            vec![line(p.id, 2.0, PriceLevel::Retail)],
            inv("B-2"),
            "",
        )
        .unwrap();
        let mut charge = inv("A-1");
        charge.inv_type = InvType::Charge;
        charge.terms = "30 DAYS".into();
        encode(
            &db,
            vec![line(p.id, 1.0, PriceLevel::Retail)],
            charge,
            "Sample Builders",
        )
        .unwrap();
        // The cost is kept as it was when sold.
        input.cost_cents = 99_999;
        input.id = Some(p.id);
        products::save(&db, &input).unwrap();

        let page = entries(
            &db,
            now_ms() - DAY_MS,
            now_ms() + DAY_MS,
            480,
            false,
            &Who::default(),
            0,
            0,
        )
        .unwrap();
        let invs: Vec<&str> = page.rows.iter().map(|r| r.inv_no.as_str()).collect();
        assert_eq!(invs, ["A-1", "B-2"]);
        let b = &page.rows[1];
        assert_eq!(
            (
                b.unit_cost_cents,
                b.price_cents,
                b.figures.cash_cents,
                b.figures.tcm_cents
            ),
            (20_000, 26_500, 53_000, 13_000)
        );
        assert_eq!(page.rows[0].figures.credit_cents, 26_500);
        assert_eq!(
            page.totals,
            EntryTotals {
                cash_cents: 53_000,
                cost_cents: 60_000,
                credit_cents: 26_500,
                profit_cents: 19_500,
            }
        );
        assert!(entries(&db, 10, 5, 480, false, &Who::default(), 0, 0).is_err());

        // Newest day first (owner, 2026-12-06): an invoice from yesterday comes after today's, whatever its number.
        let mut yesterday = inv("0-OLD");
        yesterday.sold_at = Some(now_ms() - DAY_MS);
        encode(
            &db,
            vec![line(p.id, 1.0, PriceLevel::Retail)],
            yesterday,
            "",
        )
        .unwrap();
        let page = entries(
            &db,
            now_ms() - 2 * DAY_MS,
            now_ms() + DAY_MS,
            480,
            false,
            &Who::default(),
            0,
            0,
        )
        .unwrap();
        let order: Vec<&str> = page.rows.iter().map(|r| r.inv_no.as_str()).collect();
        assert_eq!(order, ["A-1", "B-2", "0-OLD"]);
        // Pages: the second page starts where the first ended; the totals always count every line.
        let first = entries(
            &db,
            now_ms() - 2 * DAY_MS,
            now_ms() + DAY_MS,
            480,
            false,
            &Who::default(),
            0,
            2,
        )
        .unwrap();
        let rest = entries(
            &db,
            now_ms() - 2 * DAY_MS,
            now_ms() + DAY_MS,
            480,
            false,
            &Who::default(),
            2,
            2,
        )
        .unwrap();
        assert_eq!(
            (first.rows.len(), rest.rows.len(), first.total_rows),
            (2, 1, 3)
        );
        // View Customer Sales-Agent (8.4): one agent's or one encoder's lines only.
        db.conn()
            .execute(
                "UPDATE sales SET agent = 'ROMY', encoded_by = 'ana' WHERE inv_ref = 'B-2'",
                [],
            )
            .unwrap();
        let span = (now_ms() - 2 * DAY_MS, now_ms() + DAY_MS);
        let only = |agent: &str, encoder: &str| {
            let who = Who {
                agent: agent.into(),
                encoder: encoder.into(),
            };
            let page = entries(&db, span.0, span.1, 480, false, &who, 0, 0).unwrap();
            page.rows
                .iter()
                .map(|r| r.inv_no.clone())
                .collect::<Vec<_>>()
        };
        assert_eq!(only("romy", ""), ["B-2"]);
        assert_eq!(only("", "ANA"), ["B-2"]);
        assert!(only("NOBODY", "").is_empty());
        let names = people(&db).unwrap();
        assert!(names.staff.is_empty(), "a name on an old sale is not staff");
        assert_eq!(
            (names.agents, names.encoders),
            (vec!["ROMY".to_string()], vec!["ana".to_string()])
        );
        assert_eq!(rest.rows[0].inv_no, "0-OLD");
        assert_eq!(first.totals, rest.totals);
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
            discount_below_cost_ok: false,
            invoice: None,
            lines: vec![
                CartLine {
                    adjust: Default::default(),
                    level: Default::default(),
                    product_id: p.id,
                    qty: 30.0,
                },
                CartLine {
                    adjust: Default::default(),
                    level: Default::default(),
                    product_id: p.id,
                    qty: 30.0,
                },
            ],
            discount: Discount::default(),
            payment: cash(100_000_000),
            customer: String::new(),
            with_vat: true,
            supervisor: None,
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
                adjust: Default::default(),
                level: Default::default(),
                product_id: p.id,
                qty: 1.0,
            }],
            Discount {
                kind: DiscountKind::Percent,
                value: 10,
            },
            true, // 238.50 is below the 240.00 cost: confirmed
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
                discount_below_cost_ok: false,
                invoice: None,
                lines: vec![CartLine {
                    adjust: Default::default(),
                    level: Default::default(),
                    product_id: p.id,
                    qty: 2.0,
                }],
                discount: Discount::default(),
                payment: cash(50_000),
                customer: String::new(),
                with_vat: false,
                supervisor: None,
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
                discount_below_cost_ok: false,
                invoice: None,
                lines: vec![CartLine {
                    adjust: Default::default(),
                    level: Default::default(),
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
                supervisor: None,
            },
        )
        .unwrap();
        let s = summary(&db, 0, i64::MAX).unwrap();
        assert_eq!((s.count, s.total_cents), (2, 79_500));
        assert_eq!(s.by_method[0].method, "GCash");
        let full = get(&db, list(&db, 0, i64::MAX).unwrap()[0].id).unwrap();
        assert_eq!(full.customer, "Juan Dela Cruz");
    }

    #[test]
    fn an_override_and_a_line_discount_save_the_right_totals_vat_and_profit() {
        use crate::domain::sale::{DiscountKind, LineAdjust};
        let db = Db::in_memory().unwrap();
        let p = products::save(&db, &cement()).unwrap(); // list 265.00, cost 240.00
        let mut over = line(p.id, 2.0, PriceLevel::Retail);
        over.adjust = LineAdjust {
            override_cents: Some(25_000),
            reason: "suki".into(),
            ..LineAdjust::default()
        };
        let mut disc = line(p.id, 1.0, PriceLevel::Retail);
        disc.adjust = LineAdjust {
            discount: Discount {
                kind: DiscountKind::Amount,
                value: 1_500,
            },
            ..LineAdjust::default()
        };
        let s = encode(&db, vec![over, disc], inv("T0100"), "").unwrap();
        // 2 × 250.00 + (265.00 − 15.00) = 750.00, VAT on what was charged.
        assert_eq!(s.totals.total_cents, 75_000);
        assert_eq!(s.totals.vatable_cents + s.totals.vat_cents, 75_000);
        let (a, b) = (&s.items[0], &s.items[1]);
        assert_eq!(
            (
                a.price_cents,
                a.list_price_cents,
                a.discount_cents,
                a.override_reason.as_str()
            ),
            (25_000, 26_500, 0, "suki")
        );
        assert_eq!(
            (
                b.price_cents,
                b.list_price_cents,
                b.discount_cents,
                b.line_total_cents
            ),
            (26_500, 26_500, 1_500, 25_000)
        );
        // View Customer Sales Entry: profit uses what was charged.
        let e = entries(
            &db,
            s.created_at - 1,
            s.created_at + 1,
            0,
            false,
            &Who::default(),
            0,
            0,
        )
        .unwrap();
        assert_eq!(e.totals.cash_cents, 75_000);
        assert_eq!(e.totals.profit_cents, 75_000 - 3 * 24_000);
        // Reports → Discounts given counts the line discount too.
        assert_eq!(summary(&db, 0, i64::MAX).unwrap().discount_cents, 1_500);
    }

    #[test]
    fn an_invoice_discount_is_shared_by_its_lines() {
        use crate::domain::sale::DiscountKind;
        let db = Db::in_memory().unwrap();
        let p = products::save(&db, &cement()).unwrap(); // 265.00
        let s = checkout(
            &db,
            &CheckoutInput {
                discount_below_cost_ok: false,
                lines: vec![
                    line(p.id, 1.0, PriceLevel::Retail),
                    line(p.id, 2.0, PriceLevel::Retail),
                ],
                discount: Discount {
                    kind: DiscountKind::Amount,
                    value: 1_000,
                },
                payment: cash(0),
                customer: String::new(),
                with_vat: true,
                invoice: Some(inv("T0300")),
                supervisor: None,
            },
        )
        .unwrap();
        // ₱795.00 less ₱10.00: one third and two thirds of the ₱10.00.
        assert_eq!(s.totals.total_cents, 78_500);
        let shares: Vec<Cents> = s.items.iter().map(|i| i.sale_discount_cents).collect();
        assert_eq!(shares, vec![333, 667]);
        // View Customer Sales Entry: Cash is what was paid, the profit is ₱10.00 less, cost unchanged.
        let e = entries(
            &db,
            s.created_at - 1,
            s.created_at + 1,
            0,
            false,
            &Who::default(),
            0,
            0,
        )
        .unwrap();
        assert_eq!(e.totals.cash_cents, 78_500);
        assert_eq!(e.totals.profit_cents, 78_500 - 3 * 24_000);
        assert_eq!(e.totals.cost_cents, 3 * 24_000);
        let cash: Vec<Cents> = e.rows.iter().map(|r| r.figures.cash_cents).collect();
        assert_eq!(cash, vec![26_500 - 333, 53_000 - 667]);
    }

    #[test]
    fn an_invoice_discount_below_cost_needs_the_ok() {
        use crate::domain::sale::DiscountKind;
        let db = Db::in_memory().unwrap();
        let p = products::save(&db, &cement()).unwrap(); // 265.00, cost 240.00
        let mut input = CheckoutInput {
            discount_below_cost_ok: false,
            lines: vec![line(p.id, 1.0, PriceLevel::Retail)],
            discount: Discount {
                kind: DiscountKind::Amount,
                value: 3_000,
            },
            payment: cash(0),
            customer: String::new(),
            with_vat: true,
            invoice: Some(inv("T0400")),
            supervisor: None,
        };
        let err = checkout(&db, &input).unwrap_err().to_string();
        assert!(err.contains("below"), "{err}");
        assert_eq!(products::get(&db, p.id).unwrap().stock, 50.0);
        input.discount_below_cost_ok = true;
        assert_eq!(checkout(&db, &input).unwrap().totals.total_cents, 23_500);
    }

    #[test]
    fn a_changed_price_without_a_reason_or_below_cost_unconfirmed_is_refused() {
        use crate::domain::sale::LineAdjust;
        let db = Db::in_memory().unwrap();
        let p = products::save(&db, &cement()).unwrap();
        let mut l = line(p.id, 1.0, PriceLevel::Retail);
        l.adjust.override_cents = Some(1);
        assert!(
            encode(&db, vec![l.clone()], inv("T0200"), "").is_err(),
            "no reason"
        );
        l.adjust.reason = "typo".into();
        assert!(
            encode(&db, vec![l.clone()], inv("T0200"), "").is_err(),
            "below cost, not confirmed"
        );
        l.adjust = LineAdjust {
            override_cents: Some(20_000),
            reason: "damaged sack".into(),
            below_cost_ok: true,
            ..LineAdjust::default()
        };
        let s = encode(&db, vec![l], inv("T0200"), "").unwrap();
        assert_eq!(s.totals.total_cents, 20_000);
        assert_eq!(
            products::get(&db, p.id).unwrap().stock,
            49.0,
            "nothing saved by the refused tries"
        );
    }

    #[test]
    fn a_new_retail_price_is_saved_with_the_invoice_and_old_sales_keep_theirs() {
        use crate::domain::sale::LineAdjust;
        let db = Db::in_memory().unwrap();
        let p = products::save(&db, &cement()).unwrap(); // 265.00, cost 240.00
        let before = encode(
            &db,
            vec![line(p.id, 1.0, PriceLevel::Retail)],
            inv("T0500"),
            "",
        )
        .unwrap();

        let mut l = line(p.id, 2.0, PriceLevel::Retail);
        l.adjust = LineAdjust {
            override_cents: Some(28_000),
            new_retail_price: true,
            ..LineAdjust::default()
        };
        let s = encode(&db, vec![l.clone()], inv("T0501"), "").unwrap();
        // Charged at the new price as an ordinary sale: no override, no reason needed.
        let a = &s.items[0];
        assert_eq!(
            (
                a.price_cents,
                a.list_price_cents,
                a.override_reason.as_str()
            ),
            (28_000, 28_000, "")
        );
        assert_eq!(s.totals.total_cents, 56_000);
        // Product Entry has the new Cash Price, and the history says where it came from.
        assert_eq!(products::get(&db, p.id).unwrap().price_cents, 28_000);
        let h = crate::db::prices::history(&db, p.id).unwrap();
        let last = h.changes.last().unwrap();
        assert_eq!((last.old_cents, last.new_cents), (Some(26_500), 28_000));
        assert_eq!(last.note, "Customer Sales Entry, INV REF NO T0501");
        // The earlier invoice keeps the price it was sold at.
        assert_eq!(get(&db, before.id).unwrap().items[0].price_cents, 26_500);
    }

    #[test]
    fn a_refused_invoice_changes_no_price_and_two_new_prices_for_one_item_are_refused() {
        use crate::domain::sale::LineAdjust;
        let db = Db::in_memory().unwrap();
        let p = products::save(&db, &cement()).unwrap(); // 265.00
        encode(
            &db,
            vec![line(p.id, 1.0, PriceLevel::Retail)],
            inv("T0600"),
            "",
        )
        .unwrap();
        let new_price = |cents| {
            let mut l = line(p.id, 1.0, PriceLevel::Retail);
            l.adjust = LineAdjust {
                override_cents: Some(cents),
                new_retail_price: true,
                ..LineAdjust::default()
            };
            l
        };
        // INV REF NO already used: nothing saved, the price stays.
        assert!(encode(&db, vec![new_price(30_000)], inv("T0600"), "").is_err());
        assert_eq!(products::get(&db, p.id).unwrap().price_cents, 26_500);
        let err = encode(
            &db,
            vec![new_price(30_000), new_price(31_000)],
            inv("T0601"),
            "",
        )
        .unwrap_err()
        .to_string();
        assert!(err.contains("two different new Retail Prices"), "{err}");
        assert_eq!(products::get(&db, p.id).unwrap().price_cents, 26_500);
    }

    #[test]
    fn an_invoice_with_an_earlier_date_uses_that_days_prices() {
        use crate::domain::sale::LineAdjust;
        let db = Db::in_memory().unwrap();
        let p = products::save(&db, &cement()).unwrap(); // now: 265.00, cost 240.00
        let day = 86_400_000;
        let t0 = now_ms() - 10 * day;
        {
            // History: added at 250.00 / cost 230.00 ten days ago, raised to 265.00 / 240.00 five days ago.
            let conn = db.conn();
            conn.execute("DELETE FROM price_changes WHERE product_id = ?1", [p.id])
                .unwrap();
            for (field, at, old, new) in [
                ("cash", t0, None, 25_000),
                ("cost", t0, None, 23_000),
                ("cash", t0 + 5 * day, Some(25_000), 26_500),
                ("cost", t0 + 5 * day, Some(23_000), 24_000),
            ] {
                conn.execute(
                    "INSERT INTO price_changes (product_id, field, old_cents, new_cents, changed_at, note)
                     VALUES (?1, ?2, ?3, ?4, ?5, '')",
                    params![p.id, field, old, new, at],
                )
                .unwrap();
            }
        }
        let mut old_day = inv("T0700");
        old_day.sold_at = Some(t0 + 2 * day);
        let s = encode(&db, vec![line(p.id, 2.0, PriceLevel::Retail)], old_day, "").unwrap();
        assert_eq!(
            (s.items[0].price_cents, s.totals.total_cents),
            (25_000, 50_000)
        );
        // Profit uses that day's cost too: 2 × (250.00 − 230.00).
        let e = entries(
            &db,
            s.created_at - 1,
            s.created_at + 1,
            0,
            false,
            &Who::default(),
            0,
            0,
        )
        .unwrap();
        assert_eq!(e.totals.profit_cents, 4_000);
        // The quote shows the same; the screen's grid gets that day's prices.
        let q = quote_at(
            &db,
            &[line(p.id, 1.0, PriceLevel::Retail)],
            Discount::default(),
            false,
            true,
            Some(t0 + 2 * day),
        )
        .unwrap();
        assert_eq!(q.lines[0].price_cents, 25_000);
        let d = crate::db::prices::dated(&db, &[p.id], t0 + 2 * day).unwrap();
        assert_eq!((d[0].cash_cents, d[0].cost_cents), (25_000, 23_000));
        // Today: today's price. A new Retail Price only on today's invoices.
        let s = encode(
            &db,
            vec![line(p.id, 1.0, PriceLevel::Retail)],
            inv("T0701"),
            "",
        )
        .unwrap();
        assert_eq!(s.items[0].price_cents, 26_500);
        let mut l = line(p.id, 1.0, PriceLevel::Retail);
        l.adjust = LineAdjust {
            override_cents: Some(30_000),
            new_retail_price: true,
            ..LineAdjust::default()
        };
        let mut past = inv("T0702");
        past.sold_at = Some(t0 + 2 * day);
        let err = encode(&db, vec![l], past, "").unwrap_err().to_string();
        assert!(err.contains("today's invoices"), "{err}");
    }

    #[test]
    fn a_new_cost_with_the_new_retail_price_is_saved_and_costs_the_line() {
        use crate::domain::sale::LineAdjust;
        let db = Db::in_memory().unwrap();
        let p = products::save(&db, &cement()).unwrap(); // 265.00, cost 240.00
        let mut l = line(p.id, 1.0, PriceLevel::Retail);
        l.adjust = LineAdjust {
            override_cents: Some(30_000),
            new_retail_price: true,
            new_cost_cents: Some(26_000),
            ..LineAdjust::default()
        };
        let s = encode(&db, vec![l], inv("T0800"), "").unwrap();
        let now = products::get(&db, p.id).unwrap();
        assert_eq!((now.price_cents, now.cost_cents), (30_000, 26_000));
        let e = entries(
            &db,
            s.created_at - 1,
            s.created_at + 1,
            0,
            false,
            &Who::default(),
            0,
            0,
        )
        .unwrap();
        assert_eq!(e.totals.profit_cents, 4_000, "profit at the new cost");
        let h = crate::db::prices::history(&db, p.id).unwrap();
        let cost = h
            .changes
            .iter()
            .rev()
            .find(|c| c.field == PriceField::Cost)
            .unwrap();
        assert_eq!(
            (cost.old_cents, cost.new_cents, cost.note.as_str()),
            (
                Some(24_000),
                26_000,
                "Customer Sales Entry, INV REF NO T0800"
            )
        );
    }
}
