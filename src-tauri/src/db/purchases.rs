//! Transaction → Purchase Entry (the old Product Delivery Entry): save a supplier's delivery in one
//! transaction. Every line adds its Qty to stock (`stock_moves` reason `delivery`), and sets the item's
//! Cost Price and Retail Price when they changed (price history). A CHARGE delivery is owed to the
//! supplier until its Due date (Payment ▸ Supplier pays it).

use super::Db;
use super::now_ms;
use super::products::{get_with as get_product, last_move, sign_moves, start_at_zero};
use crate::domain::money::Cents;
use crate::domain::prices::{Change, PriceField};
use crate::domain::purchase::{PurchaseInput, clean, line, totals};
use crate::error::{AppError, AppResult};
use rusqlite::{Connection, OptionalExtension, params};
use serde::Serialize;
use std::collections::HashMap;

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PurchaseItem {
    pub id: i64,
    pub product_id: i64,
    pub sku: String,
    pub name: String,
    pub unit: String,
    pub qty: f64,
    pub unit_cost_cents: Cents,
    pub retail_cents: Cents,
    pub freight_cents: Cents,
    pub amount_cents: Cents,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Purchase {
    pub id: i64,
    pub inv_ref: String,
    pub inv_type: String,
    pub po_number: String,
    pub supplier_id: i64,
    pub supplier: String,
    pub address: String,
    pub purchased_at: i64,
    pub terms_days: i64,
    pub due_at: i64,
    pub total_cents: Cents,
    pub freight_cents: Cents,
    pub encoded_by: String,
    /// Empty in lists.
    pub items: Vec<PurchaseItem>,
}

const COLS: &str = "id, inv_ref, inv_type, po_number, supplier_id, supplier, address, purchased_at, terms_days, due_at, \
     total_cents, freight_cents, encoded_by";

fn row(r: &rusqlite::Row<'_>) -> rusqlite::Result<Purchase> {
    Ok(Purchase {
        id: r.get(0)?,
        inv_ref: r.get(1)?,
        inv_type: r.get(2)?,
        po_number: r.get(3)?,
        supplier_id: r.get(4)?,
        supplier: r.get(5)?,
        address: r.get(6)?,
        purchased_at: r.get(7)?,
        terms_days: r.get(8)?,
        due_at: r.get(9)?,
        total_cents: r.get(10)?,
        freight_cents: r.get(11)?,
        encoded_by: r.get(12)?,
        items: Vec::new(),
    })
}

pub(crate) fn get_with(conn: &Connection, id: i64) -> AppResult<Purchase> {
    let mut p = conn
        .query_row(
            &format!("SELECT {COLS} FROM purchases WHERE id = ?1"),
            [id],
            row,
        )
        .optional()?
        .ok_or_else(|| AppError::not_found("That delivery is no longer saved."))?;
    p.items = conn
        .prepare(
            "SELECT id, product_id, sku, name, unit, qty, unit_cost_cents, retail_cents, freight_cents, amount_cents
               FROM purchase_items WHERE purchase_id = ?1 ORDER BY id",
        )?
        .query_map([id], |r| {
            Ok(PurchaseItem {
                id: r.get(0)?,
                product_id: r.get(1)?,
                sku: r.get(2)?,
                name: r.get(3)?,
                unit: r.get(4)?,
                qty: r.get(5)?,
                unit_cost_cents: r.get(6)?,
                retail_cents: r.get(7)?,
                freight_cents: r.get(8)?,
                amount_cents: r.get(9)?,
            })
        })?
        .collect::<Result<_, _>>()?;
    Ok(p)
}

/// The supplier picked in SUPPLIER: one of Setup → Supplier's list. Returns (id, name, address).
fn supplier_of(conn: &Connection, name: &str) -> AppResult<(i64, String, String)> {
    conn.query_row(
        "SELECT id, name, address FROM suppliers WHERE name = ?1 COLLATE NOCASE AND active = 1",
        [name],
        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
    )
    .optional()?
    .ok_or_else(|| {
        AppError::invalid(format!(
            "{name} is not in the supplier list: pick one from the list (or add it there with + Add supplier)."
        ))
    })
}

/// Change one of the item's prices and log it in its price history.
pub(crate) fn set_price(
    conn: &Connection,
    product_id: i64,
    field: PriceField,
    old: Cents,
    new: Cents,
    note: &str,
) -> AppResult<()> {
    if old == new {
        return Ok(());
    }
    let sql = match field {
        PriceField::Cost => "UPDATE products SET cost_cents = ?1, updated_at = ?2 WHERE id = ?3",
        _ => {
            "UPDATE products SET price_cents = ?1, price_has_vat = 1, updated_at = ?2 WHERE id = ?3"
        }
    };
    conn.execute(sql, params![new, now_ms(), product_id])?;
    super::prices::record(
        conn,
        product_id,
        &[Change {
            field,
            old: Some(old),
            new,
        }],
        note,
    )
}

/// SAVE: the whole delivery or nothing.
pub fn save(db: &Db, input: &PurchaseInput) -> AppResult<Purchase> {
    let now = now_ms();
    let head = clean(input, now)?;
    let mut conn = db.conn();
    let tx = conn.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
    let used: Option<i64> = tx
        .query_row(
            "SELECT id FROM purchases WHERE inv_ref = ?1 COLLATE NOCASE",
            [&head.inv_ref],
            |r| r.get(0),
        )
        .optional()?;
    if used.is_some() {
        return Err(AppError::invalid(format!(
            "INV REF NO {} Already Exist.",
            head.inv_ref
        )));
    }
    let (supplier_id, supplier, address) = supplier_of(&tx, &head.supplier)?;

    // Check every line first (the item exists and is not hidden; one Selling Price per item).
    let mut products = Vec::with_capacity(input.lines.len());
    let mut figures = Vec::with_capacity(input.lines.len());
    let mut retail: HashMap<i64, Cents> = HashMap::new();
    for l in &input.lines {
        let p = get_product(&tx, l.product_id)?;
        if !p.active {
            return Err(AppError::invalid(format!(
                "{} is hidden: show it in Product Entry first.",
                p.name
            )));
        }
        if retail
            .insert(p.id, l.retail_cents)
            .is_some_and(|other| other != l.retail_cents)
        {
            return Err(AppError::invalid(format!(
                "{} has two different Selling Prices on this delivery.",
                p.name
            )));
        }
        figures.push(line(l, &p.name)?);
        products.push(p);
    }
    let (total, freight) = totals(&figures)?;

    let since = last_move(&tx)?;
    tx.execute(
        "INSERT INTO purchases (inv_ref, inv_type, po_number, supplier_id, supplier, address, purchased_at, terms_days,
           due_at, total_cents, freight_cents, encoded_by, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)",
        params![
            head.inv_ref,
            head.inv_type.as_str(),
            head.po_number,
            supplier_id,
            supplier,
            address,
            head.purchased_at,
            head.terms_days,
            head.due_at,
            total,
            freight,
            head.encoded_by,
            now
        ],
    )?;
    let id = tx.last_insert_rowid();
    let note = format!("Product Delivery Entry, INV REF NO {}", head.inv_ref);
    for ((l, p), (amount, _)) in input.lines.iter().zip(&products).zip(&figures) {
        tx.execute(
            "INSERT INTO purchase_items (purchase_id, product_id, sku, name, unit, qty, unit_cost_cents, retail_cents,
               freight_cents, amount_cents)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
            params![id, p.id, p.sku, p.name, p.unit, l.qty, l.cost_cents, l.retail_cents, l.freight_cents, amount],
        )?;
        start_at_zero(&tx, p.id, head.purchased_at)?;
        tx.execute(
            "UPDATE products SET stock = ROUND(stock + ?1, 3), updated_at = ?2 WHERE id = ?3",
            params![l.qty, now, p.id],
        )?;
        tx.execute(
            "INSERT INTO stock_moves (product_id, delta, reason, note, created_at, party, price_cents)
             VALUES (?1, ?2, 'delivery', ?3, ?4, ?5, ?6)",
            params![p.id, l.qty, head.inv_ref, head.purchased_at, supplier, l.cost_cents],
        )?;
        // The prices saved now (an item on two lines: the later line's cost wins).
        let saved = get_product(&tx, p.id)?;
        set_price(
            &tx,
            p.id,
            PriceField::Cost,
            saved.cost_cents,
            l.cost_cents,
            &note,
        )?;
        set_price(
            &tx,
            p.id,
            PriceField::Cash,
            saved.price_cents,
            l.retail_cents,
            &note,
        )?;
    }
    sign_moves(&tx, since, &head.encoded_by)?;
    let saved = get_with(&tx, id)?;
    tx.commit()?;
    log::info!("delivery {} saved", saved.inv_ref);
    Ok(saved)
}

/// Is this INV REF NO already a saved delivery? (checked as soon as it is typed, like their "Already Exist").
pub fn ref_used(db: &Db, inv_ref: &str) -> AppResult<bool> {
    let no = inv_ref.split_whitespace().collect::<Vec<_>>().join(" ");
    Ok(db
        .conn()
        .query_row(
            "SELECT 1 FROM purchases WHERE inv_ref = ?1 COLLATE NOCASE",
            [&no],
            |_| Ok(()),
        )
        .optional()?
        .is_some())
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;
    use crate::db::parties;
    use crate::db::products::{self, tests::cement};
    use crate::domain::invoice::InvType;
    use crate::domain::parties::{Party, PartyInput};
    use crate::domain::purchase::PurchaseLineInput;

    pub fn supplier(db: &Db, name: &str) -> i64 {
        parties::save(
            db,
            Party::Supplier,
            &PartyInput {
                id: None,
                code: String::new(),
                name: name.into(),
                address: "Test Ave.".into(),
                contact: String::new(),
                credit_limit_cents: 0,
            },
        )
        .unwrap()
        .id
    }

    pub fn delivery(product_id: i64, qty: f64, cost: Cents, retail: Cents) -> PurchaseInput {
        PurchaseInput {
            lines: vec![PurchaseLineInput {
                product_id,
                qty,
                cost_cents: cost,
                retail_cents: retail,
                freight_cents: 0,
            }],
            inv_ref: "DR-1001".into(),
            inv_type: InvType::Charge,
            po_number: String::new(),
            terms_days: 30,
            supplier: "Test Steel".into(),
            purchased_at: None,
            encoded_by: String::new(),
        }
    }

    #[test]
    fn a_delivery_adds_stock_sets_prices_and_logs_them() {
        let db = Db::in_memory().unwrap();
        supplier(&db, "Test Steel");
        let c = products::save(&db, &cement()).unwrap(); // 50 sacks, cost 240, retail 265
        let mut d = delivery(c.id, 20.0, 25_000, 27_500);
        d.lines[0].freight_cents = 500;
        let p = save(&db, &d).unwrap();
        assert_eq!(
            (
                p.total_cents,
                p.freight_cents,
                p.supplier.as_str(),
                p.address.as_str()
            ),
            (500_000, 10_000, "Test Steel", "Test Ave.")
        );
        assert_eq!(
            p.due_at - p.purchased_at,
            30 * crate::domain::purchase::DAY_MS
        );
        let after = products::get(&db, c.id).unwrap();
        assert_eq!(
            (after.stock, after.cost_cents, after.price_cents),
            (70.0, 25_000, 27_500)
        );
        let (reason, note, party, price): (String, String, String, Cents) = db
            .conn()
            .query_row(
                "SELECT reason, note, party, price_cents FROM stock_moves ORDER BY id DESC LIMIT 1",
                [],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
            )
            .unwrap();
        assert_eq!(
            (reason.as_str(), note.as_str(), party.as_str(), price),
            ("delivery", "DR-1001", "Test Steel", 25_000)
        );
        let notes: i64 = db
            .conn()
            .query_row("SELECT COUNT(*) FROM price_changes WHERE note = 'Product Delivery Entry, INV REF NO DR-1001'", [], |r| r.get(0))
            .unwrap();
        assert_eq!(notes, 2);
    }

    #[test]
    fn a_delivery_makes_a_nan_item_known_starting_from_zero() {
        let db = Db::in_memory().unwrap();
        supplier(&db, "Test Steel");
        let c = products::save(&db, &cement()).unwrap();
        products::tests::make_nan(&db, c.id, -1.0);
        let mut d = delivery(c.id, 2.0, 24_000, 26_500);
        d.lines.push(d.lines[0].clone()); // the same item on two lines
        save(&db, &d).unwrap();
        let after = products::get(&db, c.id).unwrap();
        assert_eq!((after.stock, after.stock_counted), (4.0, true));
        let l = crate::db::stock::item_ledger(&db, c.id, 0, i64::MAX).unwrap();
        assert_eq!(l.difference, None);
        let last: Vec<(f64, &str)> = l
            .rows
            .iter()
            .rev()
            .take(3)
            .map(|r| (r.balance, r.kind.as_ref()))
            .collect();
        assert_eq!(last, [(4.0, "Dlvry"), (2.0, "Dlvry"), (0.0, "Count")]);
    }

    #[test]
    fn stock_movement_says_who_saved_each_change() {
        use crate::db::{beg_inventory, stock, users};
        let db = Db::in_memory().unwrap();
        let admin = users::tests::admin(&db);
        supplier(&db, "Test Steel");
        let c = products::save_by(&db, &cement(), &admin.username).unwrap();
        let count = products::StockReason::Count;
        products::change_stock_by(&db, c.id, count, 40.0, "", &admin.username).unwrap();
        beg_inventory::post_by(
            &db,
            "12/16/2026",
            &[beg_inventory::CountEntry {
                product_id: c.id,
                qty: 30.0,
            }],
            "gone",
        )
        .unwrap();
        products::change_stock(&db, c.id, count, 20.0, "").unwrap();
        let mut d = delivery(c.id, 5.0, 24_000, 26_500);
        d.encoded_by = "ben".into();
        save(&db, &d).unwrap();
        let rows = stock::item_ledger(&db, c.id, 0, i64::MAX).unwrap().rows;
        let said: Vec<(&str, &str)> = rows[1..]
            .iter()
            .map(|r| (r.party.as_str(), r.encoder.as_str()))
            .collect();
        let (name, user) = (&admin.staff_name, admin.username.as_str());
        assert_eq!(
            said,
            [
                (format!("Opening stock by {name}").as_str(), user),
                (format!("Stock counted by {name}").as_str(), user),
                ("Stock counted by gone", "gone"), // not a staff any more: the username
                ("Stock counted", ""),             // older lines kept no name
                ("Test Steel", "ben"),
            ]
        );
        // A delivery saved before names were kept still shows who encoded it.
        db.conn()
            .execute("UPDATE stock_moves SET encoder = ''", [])
            .unwrap();
        let rows = stock::item_ledger(&db, c.id, 0, i64::MAX).unwrap().rows;
        assert_eq!(rows.last().unwrap().encoder, "ben");
    }

    #[test]
    fn same_prices_log_nothing_and_the_number_is_used_once() {
        let db = Db::in_memory().unwrap();
        supplier(&db, "Test Steel");
        let c = products::save(&db, &cement()).unwrap();
        save(&db, &delivery(c.id, 5.0, 24_000, 26_500)).unwrap();
        let logged: i64 = db
            .conn()
            .query_row(
                "SELECT COUNT(*) FROM price_changes WHERE note LIKE 'Product Delivery%'",
                [],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(logged, 0);
        assert!(ref_used(&db, " dr-1001").unwrap());
        let err = save(&db, &delivery(c.id, 5.0, 24_000, 26_500))
            .unwrap_err()
            .user_message();
        assert_eq!(err, "INV REF NO DR-1001 Already Exist.");
        assert_eq!(products::get(&db, c.id).unwrap().stock, 55.0);
    }

    #[test]
    fn unknown_supplier_hidden_item_and_two_selling_prices_are_refused_and_nothing_is_saved() {
        let db = Db::in_memory().unwrap();
        let c = products::save(&db, &cement()).unwrap();
        assert!(
            save(&db, &delivery(c.id, 5.0, 24_000, 26_500))
                .unwrap_err()
                .user_message()
                .contains("not in the supplier list")
        );
        supplier(&db, "Test Steel");
        let mut two = delivery(c.id, 5.0, 24_000, 26_500);
        two.lines.push(PurchaseLineInput {
            product_id: c.id,
            qty: 1.0,
            cost_cents: 24_000,
            retail_cents: 27_000,
            freight_cents: 0,
        });
        assert!(
            save(&db, &two)
                .unwrap_err()
                .user_message()
                .contains("two different Selling Prices")
        );
        products::set_active(&db, c.id, false).unwrap();
        assert!(
            save(&db, &delivery(c.id, 5.0, 24_000, 26_500))
                .unwrap_err()
                .user_message()
                .contains("hidden")
        );
        let (n, stock): (i64, f64) = db
            .conn()
            .query_row(
                "SELECT (SELECT COUNT(*) FROM purchases), (SELECT stock FROM products)",
                [],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .unwrap();
        assert_eq!((n, stock), (0, 50.0));
    }
}
