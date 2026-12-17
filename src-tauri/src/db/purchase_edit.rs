//! Transaction → Edit/Delete Purchase (the old Edit Delete Purchase Entry, `edcntry3`): find a saved
//! delivery by its INV REF NO, change a line's Qty, U-Price (cost) or Freight, delete a line or the
//! whole delivery, or change its Date, Supplier, Inv. Type and Terms. Stock follows each change
//! (`delivery_edit` / `delivery_delete` moves); taking back more than is left in stock is refused
//! (it was already sold). The items' saved prices are not changed by an edit.

use super::purchases::{Purchase, get_with};
use super::{Db, now_ms};
use crate::domain::invoice::InvType;
use crate::domain::money::{Cents, pesos};
use crate::domain::parties::Party;
use crate::domain::purchase::{DAY_MS, MAX_TERMS_DAYS, PurchaseLineInput, line, totals};
use crate::error::{AppError, AppResult};
use rusqlite::{Connection, OptionalExtension, params};
use serde::Deserialize;

/// The header boxes after Edit (Date, Supplier, Inv. Type, Terms in days).
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PurchaseHeader {
    pub purchase_id: i64,
    pub purchased_at: i64,
    pub supplier: String,
    pub inv_type: InvType,
    #[serde(default)]
    pub terms_days: i64,
}

/// Ref. Invoice Number: the delivery with this INV REF NO.
pub fn find(db: &Db, inv_ref: &str) -> AppResult<Purchase> {
    let no = inv_ref.split_whitespace().collect::<Vec<_>>().join(" ");
    if no.is_empty() {
        return Err(AppError::invalid("Type the Ref. Invoice Number."));
    }
    let conn = db.conn();
    let id: i64 = conn
        .query_row(
            "SELECT id FROM purchases WHERE inv_ref = ?1 COLLATE NOCASE",
            [&no],
            |r| r.get(0),
        )
        .optional()?
        .ok_or_else(|| {
            AppError::not_found(format!("There is no delivery with INV REF NO {no}."))
        })?;
    get_with(&conn, id)
}

/// Add `delta` to the item's stock with a move; refuse taking out more than a counted item has.
fn move_stock(
    conn: &Connection,
    product_id: i64,
    delta: f64,
    reason: &str,
    note: &str,
    party: &str,
    price: Cents,
) -> AppResult<()> {
    let (name, unit, stock, counted): (String, String, f64, bool) = conn.query_row(
        "SELECT name, unit, stock, stock_counted FROM products WHERE id = ?1",
        [product_id],
        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
    )?;
    if delta < 0.0 && counted && stock + delta < -1e-9 {
        return Err(AppError::invalid(format!(
            "Only {} {unit} of {name} is left: the rest of this delivery was already sold.",
            crate::domain::stock::round_qty(stock)
        )));
    }
    let now = now_ms();
    conn.execute(
        "UPDATE products SET stock = ROUND(stock + ?1, 3), updated_at = ?2 WHERE id = ?3",
        params![delta, now, product_id],
    )?;
    conn.execute(
        "INSERT INTO stock_moves (product_id, delta, reason, note, created_at, party, price_cents)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
        params![product_id, delta, reason, note, now, party, price],
    )?;
    Ok(())
}

/// TOTAL DUE and TOTAL FR again from the lines.
fn retotal(conn: &Connection, purchase_id: i64) -> AppResult<()> {
    let figures: Vec<(Cents, Cents)> = conn
        .prepare("SELECT amount_cents, CAST(ROUND(freight_cents * qty) AS INTEGER) FROM purchase_items WHERE purchase_id = ?1")?
        .query_map([purchase_id], |r| Ok((r.get(0)?, r.get(1)?)))?
        .collect::<Result<_, _>>()?;
    let (due, fr) = totals(&figures)?;
    let paid = super::payments::paid_on(conn, Party::Supplier, purchase_id)?
        + super::purchase_returns::returned_on(conn, purchase_id)?;
    if due < paid {
        return Err(AppError::invalid(format!(
            "This delivery has ₱{} in payments and returns, so its total can't go below that. Delete the payment or return first (Edit/Delete Payment ▸ Supplier, Edit Delete Purchase Return).",
            pesos(paid)
        )));
    }
    conn.execute(
        "UPDATE purchases SET total_cents = ?2, freight_cents = ?3 WHERE id = ?1",
        params![purchase_id, due, fr],
    )?;
    Ok(())
}

struct LineOf {
    purchase_id: i64,
    product_id: i64,
    name: String,
    qty: f64,
    retail_cents: Cents,
    inv_ref: String,
    supplier: String,
}

fn line_of(conn: &Connection, line_id: i64) -> AppResult<LineOf> {
    conn.query_row(
        "SELECT i.purchase_id, i.product_id, i.name, i.qty, i.retail_cents, p.inv_ref, p.supplier
           FROM purchase_items i JOIN purchases p ON p.id = i.purchase_id WHERE i.id = ?1",
        [line_id],
        |r| {
            Ok(LineOf {
                purchase_id: r.get(0)?,
                product_id: r.get(1)?,
                name: r.get(2)?,
                qty: r.get(3)?,
                retail_cents: r.get(4)?,
                inv_ref: r.get(5)?,
                supplier: r.get(6)?,
            })
        },
    )
    .optional()?
    .ok_or_else(|| AppError::not_found("That item is no longer on the delivery."))
}

/// Update (an item): new Qty, U-Price and Freight. More Qty adds stock, less takes it back out.
pub fn update_line(
    db: &Db,
    line_id: i64,
    qty: f64,
    cost_cents: Cents,
    freight_cents: Cents,
) -> AppResult<Purchase> {
    let mut conn = db.conn();
    let tx = conn.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
    let l = line_of(&tx, line_id)?;
    let input = PurchaseLineInput {
        product_id: l.product_id,
        qty,
        cost_cents,
        retail_cents: l.retail_cents,
        freight_cents,
    };
    let (amount, _) = line(&input, &l.name)?;
    let qty = crate::domain::stock::round_qty(qty);
    let went_back = super::purchase_returns::returned_qty(&tx, line_id)?;
    if qty < went_back {
        return Err(AppError::invalid(format!(
            "{went_back} of {} went back (Purchase Return): the Qty can't go below that. Delete the return first (Edit Delete Purchase Return).",
            l.name
        )));
    }
    let more = crate::domain::stock::round_qty(qty - l.qty);
    if more != 0.0 {
        move_stock(
            &tx,
            l.product_id,
            more,
            "delivery_edit",
            &format!("{} edited", l.inv_ref),
            &l.supplier,
            cost_cents,
        )?;
    }
    tx.execute(
        "UPDATE purchase_items SET qty = ?2, unit_cost_cents = ?3, freight_cents = ?4, amount_cents = ?5 WHERE id = ?1",
        params![line_id, qty, cost_cents, freight_cents, amount],
    )?;
    retotal(&tx, l.purchase_id)?;
    let p = get_with(&tx, l.purchase_id)?;
    tx.commit()?;
    log::info!("delivery {} line edited", p.inv_ref);
    Ok(p)
}

/// Delete Item: the line's Qty comes back out of stock. Not the only item (Delete All).
pub fn delete_line(db: &Db, line_id: i64) -> AppResult<Purchase> {
    let mut conn = db.conn();
    let tx = conn.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
    let l = line_of(&tx, line_id)?;
    let count: i64 = tx.query_row(
        "SELECT COUNT(*) FROM purchase_items WHERE purchase_id = ?1",
        [l.purchase_id],
        |r| r.get(0),
    )?;
    if count <= 1 {
        return Err(AppError::invalid(
            "This is the delivery's only item: use Delete All to delete the delivery.",
        ));
    }
    if super::purchase_returns::returned_qty(&tx, line_id)? > 0.0 {
        return Err(AppError::invalid(format!(
            "Some {} went back (Purchase Return): delete the return first (Edit Delete Purchase Return).",
            l.name
        )));
    }
    move_stock(
        &tx,
        l.product_id,
        -l.qty,
        "delivery_edit",
        &format!("{}: item deleted", l.inv_ref),
        &l.supplier,
        0,
    )?;
    tx.execute("DELETE FROM purchase_items WHERE id = ?1", [line_id])?;
    retotal(&tx, l.purchase_id)?;
    let p = get_with(&tx, l.purchase_id)?;
    tx.commit()?;
    log::info!("delivery {} item deleted", p.inv_ref);
    Ok(p)
}

/// Delete All: the delivery is deleted and its items come back out of stock. Returns its INV REF NO.
pub fn delete_all(db: &Db, purchase_id: i64) -> AppResult<String> {
    let mut conn = db.conn();
    let tx = conn.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
    let inv_ref = delete_in(&tx, purchase_id)?;
    tx.commit()?;
    Ok(inv_ref)
}

/// [`delete_all`] as a part of something bigger (many selected ones, `db::papers`).
pub(super) fn delete_in(tx: &Connection, purchase_id: i64) -> AppResult<String> {
    let p = get_with(tx, purchase_id)?;
    if tx.query_row(
        "SELECT EXISTS(SELECT 1 FROM purchase_returns WHERE purchase_id = ?1)",
        [purchase_id],
        |r| r.get::<_, bool>(0),
    )? {
        return Err(AppError::invalid(format!(
            "INV REF NO {} has a Purchase Return: delete it first (Edit Delete Purchase Return).",
            p.inv_ref
        )));
    }
    if super::payments::paid_on(tx, Party::Supplier, purchase_id)? > 0 {
        return Err(AppError::invalid(format!(
            "INV REF NO {} has payments: delete them first (Edit/Delete Payment ▸ Supplier).",
            p.inv_ref
        )));
    }
    let note = format!("{} deleted", p.inv_ref);
    for i in &p.items {
        move_stock(
            tx,
            i.product_id,
            -i.qty,
            "delivery_delete",
            &note,
            &p.supplier,
            i.unit_cost_cents,
        )?;
    }
    tx.execute(
        "DELETE FROM purchase_items WHERE purchase_id = ?1",
        [purchase_id],
    )?;
    tx.execute("DELETE FROM purchases WHERE id = ?1", [purchase_id])?;
    log::info!("delivery {} deleted", p.inv_ref);
    Ok(p.inv_ref)
}

/// Update (the delivery): Date, Supplier, Inv. Type and Terms; the Due date follows.
pub fn update_header(db: &Db, h: &PurchaseHeader) -> AppResult<Purchase> {
    let now = now_ms();
    if h.purchased_at < 946_684_800_000 || h.purchased_at > now + 60 * 60 * 1000 {
        return Err(AppError::invalid(
            "The delivery date can't be in the future.",
        ));
    }
    let days = match h.inv_type {
        InvType::Cash => 0,
        InvType::Charge if (1..=MAX_TERMS_DAYS).contains(&h.terms_days) => h.terms_days,
        InvType::Charge => {
            return Err(AppError::invalid(format!(
                "Type the TERMS of this CHARGE delivery: 1 to {MAX_TERMS_DAYS} Day(s)."
            )));
        }
    };
    let name = h.supplier.split_whitespace().collect::<Vec<_>>().join(" ");
    let mut conn = db.conn();
    let tx = conn.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
    let before = get_with(&tx, h.purchase_id)?;
    let (supplier_id, supplier, address): (i64, String, String) = tx
        .query_row(
            "SELECT id, name, address FROM suppliers WHERE name = ?1 COLLATE NOCASE AND active = 1",
            [&name],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )
        .optional()?
        .ok_or_else(|| {
            AppError::invalid(format!(
                "{name} is not in the supplier list: pick one from the list."
            ))
        })?;
    if super::payments::paid_on(&tx, Party::Supplier, h.purchase_id)? > 0
        && (h.inv_type == InvType::Cash || supplier_id != before.supplier_id)
    {
        return Err(AppError::invalid(
            "This delivery has payments: its supplier and CHARGE stay. Delete the payment first (Edit/Delete Payment ▸ Supplier).",
        ));
    }
    tx.execute(
        "UPDATE purchases SET purchased_at = ?2, supplier_id = ?3, supplier = ?4, address = ?5, inv_type = ?6,
                terms_days = ?7, due_at = ?2 + ?7 * ?8
          WHERE id = ?1",
        params![h.purchase_id, h.purchased_at, supplier_id, supplier, address, h.inv_type.as_str(), days, DAY_MS],
    )?;
    super::papers::date_stock_lines(&tx, h.purchase_id)?;
    let p = get_with(&tx, h.purchase_id)?;
    tx.commit()?;
    log::info!("delivery {} details edited", p.inv_ref);
    Ok(p)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::products::{self, tests::cement};
    use crate::db::purchases::{
        self,
        tests::{delivery, supplier},
    };
    use crate::db::sales::{CartLine, CheckoutInput, checkout};
    use crate::domain::sale::{Discount, PaymentInput, PaymentMethod};

    fn setup() -> (Db, i64, i64) {
        let db = Db::in_memory().unwrap();
        supplier(&db, "Test Steel");
        supplier(&db, "Other Supply");
        let c = products::save(&db, &cement()).unwrap(); // 50 BAG
        let mut d = delivery(c.id, 20.0, 25_000, 26_500);
        d.lines.push(PurchaseLineInput {
            product_id: c.id,
            qty: 5.0,
            cost_cents: 25_000,
            retail_cents: 26_500,
            freight_cents: 200,
        });
        let p = purchases::save(&db, &d).unwrap(); // 75 BAG
        (db, c.id, p.id)
    }

    fn stock(db: &Db, id: i64) -> f64 {
        products::get(db, id).unwrap().stock
    }

    #[test]
    fn find_edit_and_delete_lines_move_stock() {
        let (db, c, _) = setup();
        let p = find(&db, "dr-1001").unwrap();
        assert_eq!((p.total_cents, p.freight_cents), (625_000, 1_000));
        // 20 → 18 at 240: two bags come back out; totals follow.
        let p = update_line(&db, p.items[0].id, 18.0, 24_000, 0).unwrap();
        assert_eq!(
            (stock(&db, c), p.total_cents),
            (73.0, 18.0 as i64 * 24_000 + 125_000)
        );
        let last = p.items[1].id;
        let p = delete_line(&db, p.items[0].id).unwrap();
        assert_eq!(
            (stock(&db, c), p.items.len(), p.total_cents, p.freight_cents),
            (55.0, 1, 125_000, 1_000)
        );
        assert!(
            delete_line(&db, last)
                .unwrap_err()
                .user_message()
                .contains("Delete All")
        );
        assert!(
            find(&db, "X")
                .unwrap_err()
                .user_message()
                .contains("There is no delivery")
        );
        // Prices saved on the item are not changed by an edit.
        assert_eq!(products::get(&db, c).unwrap().cost_cents, 25_000);
    }

    #[test]
    fn delete_all_takes_the_stock_back_unless_it_was_sold() {
        let (db, c, id) = setup();
        checkout(
            &db,
            &CheckoutInput {
                discount_below_cost_ok: false,
                lines: vec![CartLine {
                    adjust: Default::default(),
                    level: Default::default(),
                    product_id: c,
                    qty: 60.0,
                }],
                discount: Discount::default(),
                payment: PaymentInput {
                    method: PaymentMethod::Cash,
                    tendered_cents: 2_000_000,
                    reference: String::new(),
                },
                customer: String::new(),
                with_vat: true,
                invoice: None,
                supervisor: None,
            },
        )
        .unwrap(); // 15 left, the delivery brought 25
        let err = delete_all(&db, id).unwrap_err().user_message();
        assert!(
            err.contains("Only 15 sack of Portland cement 40kg is left"),
            "{err}"
        );
        assert_eq!(stock(&db, c), 15.0);
        let (db, c, id) = setup();
        assert_eq!(delete_all(&db, id).unwrap(), "DR-1001");
        assert_eq!(stock(&db, c), 50.0);
        assert!(find(&db, "DR-1001").is_err());
    }

    #[test]
    fn header_changes_supplier_type_and_due_date() {
        let (db, _, id) = setup();
        let at = find(&db, "DR-1001").unwrap().purchased_at;
        let mut h = PurchaseHeader {
            purchase_id: id,
            purchased_at: at,
            supplier: "other supply".into(),
            inv_type: InvType::Charge,
            terms_days: 60,
        };
        let p = update_header(&db, &h).unwrap();
        assert_eq!(
            (p.supplier.as_str(), p.terms_days, p.due_at - at),
            ("Other Supply", 60, 60 * DAY_MS)
        );
        h.inv_type = InvType::Cash;
        let p = update_header(&db, &h).unwrap();
        assert_eq!(
            (p.inv_type.as_str(), p.terms_days, p.due_at),
            ("CASH", 0, at)
        );
        h.supplier = "Nobody".into();
        assert!(update_header(&db, &h).is_err());
        h.supplier = "Test Steel".into();
        h.inv_type = InvType::Charge;
        h.terms_days = 0;
        assert!(
            update_header(&db, &h)
                .unwrap_err()
                .user_message()
                .contains("TERMS")
        );
    }
}
