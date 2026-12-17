//! Transaction → Edit/Delete Cust. Sales Entry: find a saved invoice by its INV REF NO, change a
//! line's Qty or S-Price, delete a line (Delete Item) or the whole invoice (Delete All), or change its
//! Date, Customer, Inv. Type and Terms. Each change is one transaction; stock follows with a
//! `stock_moves` row (`sale_edit` / `sale_delete`), and the totals (so the customer's balance) are
//! worked out again.

use super::{Db, now_ms};
use crate::domain::invoice::{self, InvType, InvoiceInput};
use crate::domain::money::{Cents, pesos};
use crate::domain::parties::Party;
use crate::domain::sale::PaymentMethod;
use crate::domain::sale_edit::{line_amount, retotal};
use crate::error::{AppError, AppResult};
use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};

/// One item line, in the old grid's columns (Stock Code, Description, Um, Qty, Unit Price) plus Amount.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EditLine {
    pub id: i64,
    pub product_id: i64,
    pub sku: String,
    pub name: String,
    pub unit: String,
    pub qty: f64,
    /// S-Price charged.
    pub price_cents: Cents,
    /// The line's own discount (kept on an edit).
    pub discount_cents: Cents,
    pub amount_cents: Cents,
}

/// The invoice as the screen shows it: the grid and the Date / Inv No. / Customer / Total Amount /
/// Inv. Type / Terms row.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EditInvoice {
    pub sale_id: i64,
    pub inv_ref: String,
    pub sold_at: i64,
    pub customer: String,
    pub address: String,
    pub inv_type: String,
    pub terms: String,
    pub encoded_by: String,
    /// SALES AGENT (8.4): who brought the sale; blank = none.
    pub agent: String,
    pub discount_cents: Cents,
    pub total_cents: Cents,
    pub lines: Vec<EditLine>,
}

/// The header boxes after Edit (Date, Customer, Inv. Type, Terms).
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HeaderInput {
    pub sale_id: i64,
    pub sold_at: i64,
    pub customer: String,
    pub inv_type: InvType,
    #[serde(default)]
    pub terms: String,
}

fn load(conn: &Connection, sale_id: i64) -> AppResult<EditInvoice> {
    let mut inv = conn
        .query_row(
            "SELECT id, inv_ref, created_at, customer, address, inv_type, terms, encoded_by, discount_cents, total_cents,
                    agent
               FROM sales WHERE id = ?1 AND inv_ref <> ''",
            [sale_id],
            |r| {
                Ok(EditInvoice {
                    sale_id: r.get(0)?,
                    inv_ref: r.get(1)?,
                    sold_at: r.get(2)?,
                    customer: r.get(3)?,
                    address: r.get(4)?,
                    inv_type: r.get(5)?,
                    terms: r.get(6)?,
                    encoded_by: r.get(7)?,
                    discount_cents: r.get(8)?,
                    total_cents: r.get(9)?,
                    agent: r.get(10)?,
                    lines: Vec::new(),
                })
            },
        )
        .optional()?
        .ok_or_else(|| AppError::not_found("That invoice is no longer saved."))?;
    let mut stmt = conn.prepare(
        "SELECT id, product_id, sku, name, unit, qty, price_cents, discount_cents, line_total_cents
           FROM sale_items WHERE sale_id = ?1 ORDER BY name COLLATE NOCASE, id",
    )?;
    inv.lines = stmt
        .query_map([sale_id], |r| {
            Ok(EditLine {
                id: r.get(0)?,
                product_id: r.get(1)?,
                sku: r.get(2)?,
                name: r.get(3)?,
                unit: r.get(4)?,
                qty: r.get(5)?,
                price_cents: r.get(6)?,
                discount_cents: r.get(7)?,
                amount_cents: r.get(8)?,
            })
        })?
        .collect::<Result<_, _>>()?;
    Ok(inv)
}

/// Ref. Invoice Number: the invoice with this INV REF NO.
pub fn find(db: &Db, inv_ref: &str) -> AppResult<EditInvoice> {
    let no = inv_ref.split_whitespace().collect::<Vec<_>>().join(" ");
    if no.is_empty() {
        return Err(AppError::invalid("Type the Ref. Invoice Number."));
    }
    let conn = db.conn();
    let id: i64 = conn
        .query_row(
            "SELECT id FROM sales WHERE inv_ref = ?1 COLLATE NOCASE",
            [&no],
            |r| r.get(0),
        )
        .optional()?
        .ok_or_else(|| AppError::not_found(format!("There is no INV REF NO {no}.")))?;
    load(&conn, id)
}

/// Stock back (+) or out (−) because of an edit, with the customer and price for Stock Movement.
fn move_stock(
    conn: &Connection,
    product_id: i64,
    delta: f64,
    reason: &str,
    note: &str,
    party: &str,
    price_cents: Cents,
) -> AppResult<()> {
    let now = now_ms();
    conn.execute(
        "UPDATE products SET stock = ROUND(stock + ?1, 3), updated_at = ?2 WHERE id = ?3",
        params![delta, now, product_id],
    )?;
    conn.execute(
        "INSERT INTO stock_moves (product_id, delta, reason, note, created_at, party, price_cents)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
        params![product_id, delta, reason, note, now, party, price_cents],
    )?;
    Ok(())
}

/// Work the invoice's totals out again from its lines (the discount amount stays).
fn retotal_sale(conn: &Connection, sale_id: i64) -> AppResult<()> {
    let (discount, with_vat, method): (Cents, bool, String) = conn.query_row(
        "SELECT discount_cents, with_vat, payment_method FROM sales WHERE id = ?1",
        [sale_id],
        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
    )?;
    let lines: Vec<(i64, Cents)> = conn
        .prepare("SELECT id, line_total_cents FROM sale_items WHERE sale_id = ?1 ORDER BY id")?
        .query_map([sale_id], |r| Ok((r.get(0)?, r.get(1)?)))?
        .collect::<Result<_, _>>()?;
    let amounts: Vec<Cents> = lines.iter().map(|l| l.1).collect();
    let (t, shares) = retotal(&amounts, discount, with_vat)?;
    let paid = super::payments::paid_on(conn, Party::Customer, sale_id)?
        + super::sales_returns::returned_on(conn, sale_id)?;
    if t.total_cents < paid {
        return Err(AppError::invalid(format!(
            "This invoice has ₱{} in payments and returns, so its total can't go below that. Delete the payment or return first (Edit/Delete Payment ▸ Customer, Edit Delete Sales Return).",
            pesos(paid)
        )));
    }
    for ((id, _), share) in lines.iter().zip(shares) {
        conn.execute(
            "UPDATE sale_items SET sale_discount_cents = ?2 WHERE id = ?1",
            params![id, share],
        )?;
    }
    // A CASH invoice is paid in full: what was paid follows the total. CHARGE is owed.
    let tendered = if method == PaymentMethod::Charge.as_str() {
        0
    } else {
        t.total_cents
    };
    conn.execute(
        "UPDATE sales SET subtotal_cents = ?2, total_cents = ?3, vatable_cents = ?4, vat_cents = ?5,
                tendered_cents = ?6, change_cents = 0
          WHERE id = ?1",
        params![sale_id, t.subtotal_cents, t.total_cents, t.vatable_cents, t.vat_cents, tendered],
    )?;
    Ok(())
}

struct LineOf {
    sale_id: i64,
    product_id: i64,
    name: String,
    qty: f64,
    price_cents: Cents,
    discount_cents: Cents,
    inv_ref: String,
    customer: String,
}

fn line_of(conn: &Connection, line_id: i64) -> AppResult<LineOf> {
    conn.query_row(
        "SELECT i.sale_id, i.product_id, i.name, i.qty, i.price_cents, i.discount_cents, s.inv_ref, s.customer
           FROM sale_items i JOIN sales s ON s.id = i.sale_id
          WHERE i.id = ?1 AND s.inv_ref <> ''",
        [line_id],
        |r| {
            Ok(LineOf {
                sale_id: r.get(0)?,
                product_id: r.get(1)?,
                name: r.get(2)?,
                qty: r.get(3)?,
                price_cents: r.get(4)?,
                discount_cents: r.get(5)?,
                inv_ref: r.get(6)?,
                customer: r.get(7)?,
            })
        },
    )
    .optional()?
    .ok_or_else(|| AppError::not_found("That item is no longer on the invoice."))
}

/// Update (an item): the new Qty and S-Price of one line. A smaller Qty gives the difference back to
/// stock, a bigger one takes it out.
pub fn update_line(db: &Db, line_id: i64, qty: f64, price_cents: Cents) -> AppResult<EditInvoice> {
    let mut conn = db.conn();
    let tx = conn.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
    let l = line_of(&tx, line_id)?;
    let amount = line_amount(qty, price_cents, l.discount_cents, &l.name)?;
    let qty = crate::domain::stock::round_qty(qty);
    let came_back = super::sales_returns::returned_qty(&tx, line_id)?;
    if qty < came_back {
        return Err(AppError::invalid(format!(
            "{came_back} of {} came back (Sales Return): the Qty can't go below that. Delete the return first (Edit Delete Sales Return).",
            l.name
        )));
    }
    let back = crate::domain::stock::round_qty(l.qty - qty);
    if back != 0.0 {
        move_stock(
            &tx,
            l.product_id,
            back,
            "sale_edit",
            &format!("INV REF NO {} edited", l.inv_ref),
            &l.customer,
            price_cents,
        )?;
    }
    let override_note = if price_cents == l.price_cents {
        None
    } else {
        Some("Edited after saving")
    };
    tx.execute(
        "UPDATE sale_items SET qty = ?2, price_cents = ?3, line_total_cents = ?4,
                override_reason = COALESCE(?5, override_reason)
          WHERE id = ?1",
        params![line_id, qty, price_cents, amount, override_note],
    )?;
    retotal_sale(&tx, l.sale_id)?;
    let inv = load(&tx, l.sale_id)?;
    tx.commit()?;
    log::info!("invoice {} line edited", inv.inv_ref);
    Ok(inv)
}

/// Delete Item: the line leaves the invoice and its Qty goes back to stock. The last item can't be
/// deleted this way (Delete All deletes the invoice).
pub fn delete_line(db: &Db, line_id: i64) -> AppResult<EditInvoice> {
    let mut conn = db.conn();
    let tx = conn.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
    let l = line_of(&tx, line_id)?;
    let count: i64 = tx.query_row(
        "SELECT COUNT(*) FROM sale_items WHERE sale_id = ?1",
        [l.sale_id],
        |r| r.get(0),
    )?;
    if count <= 1 {
        return Err(AppError::invalid(
            "This is the invoice's only item: use Delete All to delete the invoice.",
        ));
    }
    if super::sales_returns::returned_qty(&tx, line_id)? > 0.0 {
        return Err(AppError::invalid(format!(
            "Some {} came back (Sales Return): delete the return first (Edit Delete Sales Return).",
            l.name
        )));
    }
    move_stock(
        &tx,
        l.product_id,
        l.qty,
        "sale_edit",
        &format!("INV REF NO {}: item deleted", l.inv_ref),
        &l.customer,
        l.price_cents,
    )?;
    tx.execute("DELETE FROM sale_items WHERE id = ?1", [line_id])?;
    retotal_sale(&tx, l.sale_id)?;
    let inv = load(&tx, l.sale_id)?;
    tx.commit()?;
    log::info!("invoice {} item deleted", inv.inv_ref);
    Ok(inv)
}

/// Delete All: the whole invoice is deleted and every item goes back to stock. Returns its INV REF NO.
pub fn delete_invoice(db: &Db, sale_id: i64) -> AppResult<String> {
    let mut conn = db.conn();
    let tx = conn.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
    let inv_ref = delete_in(&tx, sale_id)?;
    tx.commit()?;
    Ok(inv_ref)
}

/// [`delete_invoice`] as a part of something bigger (many selected ones, `db::papers`).
pub(super) fn delete_in(tx: &Connection, sale_id: i64) -> AppResult<String> {
    let inv = load(tx, sale_id)?;
    if super::payments::paid_on(tx, Party::Customer, sale_id)? > 0 {
        return Err(AppError::invalid(format!(
            "INV REF NO {} has payments: delete them first (Edit/Delete Payment ▸ Customer).",
            inv.inv_ref
        )));
    }
    if tx.query_row(
        "SELECT EXISTS(SELECT 1 FROM sales_returns WHERE sale_id = ?1)",
        [sale_id],
        |r| r.get::<_, bool>(0),
    )? {
        return Err(AppError::invalid(format!(
            "INV REF NO {} has a Sales Return: delete it first (Edit Delete Sales Return).",
            inv.inv_ref
        )));
    }
    let note = format!("INV REF NO {} deleted", inv.inv_ref);
    for l in &inv.lines {
        move_stock(
            tx,
            l.product_id,
            l.qty,
            "sale_delete",
            &note,
            &inv.customer,
            l.price_cents,
        )?;
    }
    tx.execute("DELETE FROM sale_items WHERE sale_id = ?1", [sale_id])?;
    tx.execute("DELETE FROM sales WHERE id = ?1", [sale_id])?;
    log::info!("invoice {} deleted", inv.inv_ref);
    Ok(inv.inv_ref)
}

/// The longest SALES AGENT name (theirs: 10 letters).
const MAX_AGENT: usize = 40;

/// SALES AGENT (8.4): set or clear (blank) who brought the sale, for the whole invoice like theirs.
pub fn set_agent(db: &Db, sale_id: i64, agent: &str) -> AppResult<EditInvoice> {
    let agent = agent.trim();
    if agent.chars().count() > MAX_AGENT {
        return Err(AppError::invalid(format!(
            "SALES AGENT is too long (at most {MAX_AGENT} letters)."
        )));
    }
    let conn = db.conn();
    load(&conn, sale_id)?;
    conn.execute(
        "UPDATE sales SET agent = ?2 WHERE id = ?1",
        params![sale_id, agent],
    )?;
    load(&conn, sale_id)
}

/// Update (the invoice): Date, Customer, Inv. Type and Terms, checked like Customer Sales Entry.
pub fn update_header(db: &Db, input: &HeaderInput) -> AppResult<EditInvoice> {
    let customer = crate::domain::customers::clean_name(&input.customer)?;
    let mut conn = db.conn();
    let tx = conn.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
    let before = load(&tx, input.sale_id)?;
    let now = now_ms();
    let clean = invoice::clean(
        &InvoiceInput {
            inv_ref: before.inv_ref.clone(),
            inv_type: input.inv_type,
            terms: input.terms.clone(),
            po_number: String::new(),
            address: before.address.clone(),
            encoded_by: before.encoded_by.clone(),
            sold_at: Some(input.sold_at),
        },
        &customer,
        now,
    )?;
    let (customer_id, customer) = super::customers::ensure(&tx, &customer, &before.address, now)?;
    let paid = super::payments::paid_on(&tx, Party::Customer, input.sale_id)?;
    if paid > 0
        && (clean.inv_type == InvType::Cash || !customer.eq_ignore_ascii_case(&before.customer))
    {
        return Err(AppError::invalid(
            "This invoice has payments: its customer and CHARGE stay. Delete the payment first (Edit/Delete Payment ▸ Customer).",
        ));
    }
    // CASH ↔ CHARGE: a CASH invoice keeps its Mode of Payment, one made CASH here was paid in cash.
    let method: String = tx.query_row(
        "SELECT payment_method FROM sales WHERE id = ?1",
        [input.sale_id],
        |r| r.get(0),
    )?;
    let method = match clean.inv_type {
        InvType::Charge => PaymentMethod::Charge.as_str().to_string(),
        InvType::Cash if method == PaymentMethod::Charge.as_str() => {
            PaymentMethod::Cash.as_str().to_string()
        }
        InvType::Cash => method,
    };
    tx.execute(
        "UPDATE sales SET created_at = ?2, customer = ?3, customer_id = ?4, inv_type = ?5, terms = ?6,
                payment_method = ?7,
                reference = CASE WHEN ?7 IN ('Cash', 'Charge') THEN '' ELSE reference END
          WHERE id = ?1",
        params![
            input.sale_id,
            clean.sold_at,
            customer,
            customer_id,
            clean.inv_type.as_str(),
            clean.terms,
            method
        ],
    )?;
    retotal_sale(&tx, input.sale_id)?;
    let inv = load(&tx, input.sale_id)?;
    tx.commit()?;
    log::info!("invoice {} details edited", inv.inv_ref);
    Ok(inv)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::products::{self, tests::cement};
    use crate::db::sales::{CartLine, CheckoutInput, checkout};
    use crate::domain::invoice::PriceLevel;
    use crate::domain::sale::{Discount, DiscountKind, PaymentInput};

    /// Made-up store: cement (₱265, 50 sacks) and nails (₱85/kg, 20 kg).
    fn store() -> (Db, i64, i64) {
        let db = Db::in_memory().unwrap();
        let c = products::save(&db, &cement()).unwrap();
        let mut n = cement();
        n.sku = "NAI-3".into();
        n.name = "Common nail 3\"".into();
        n.unit = "kg".into();
        n.price_cents = 8_500;
        n.cost_cents = 6_000;
        n.initial_stock = 20.0;
        let n = products::save(&db, &n).unwrap();
        (db, c.id, n.id)
    }

    fn encode(
        db: &Db,
        no: &str,
        inv_type: InvType,
        customer: &str,
        lines: &[(i64, f64)],
        discount: Cents,
    ) -> i64 {
        checkout(
            db,
            &CheckoutInput {
                discount_below_cost_ok: true,
                lines: lines
                    .iter()
                    .map(|&(product_id, qty)| CartLine {
                        adjust: Default::default(),
                        level: PriceLevel::Retail,
                        product_id,
                        qty,
                    })
                    .collect(),
                discount: Discount {
                    kind: if discount > 0 {
                        DiscountKind::Amount
                    } else {
                        DiscountKind::None
                    },
                    value: discount,
                },
                payment: PaymentInput {
                    method: PaymentMethod::Cash,
                    tendered_cents: 0,
                    reference: String::new(),
                },
                customer: customer.into(),
                with_vat: true,
                invoice: Some(InvoiceInput {
                    inv_ref: no.into(),
                    inv_type,
                    terms: if inv_type == InvType::Charge {
                        "30 DAYS".into()
                    } else {
                        String::new()
                    },
                    ..InvoiceInput::default()
                }),
                supervisor: None,
            },
        )
        .unwrap()
        .id
    }

    fn stock(db: &Db, id: i64) -> f64 {
        products::get(db, id).unwrap().stock
    }

    #[test]
    fn the_sales_agent_is_set_for_the_whole_invoice_or_cleared() {
        let (db, c, _) = store();
        let id = encode(&db, "T0009", InvType::Cash, "", &[(c, 1.0)], 0);
        assert_eq!(set_agent(&db, id, "  ROMY ").unwrap().agent, "ROMY");
        assert_eq!(set_agent(&db, id, "").unwrap().agent, "");
        assert!(set_agent(&db, id, &"X".repeat(41)).is_err());
        assert!(set_agent(&db, id + 99, "ROMY").is_err());
    }

    #[test]
    fn find_by_inv_ref_and_unknown_numbers_say_so() {
        let (db, c, n) = store();
        encode(&db, "T0001dr", InvType::Cash, "", &[(c, 2.0), (n, 2.5)], 0);
        let inv = find(&db, " t0001DR ").unwrap();
        assert_eq!(
            (inv.inv_ref.as_str(), inv.total_cents, inv.lines.len()),
            ("T0001dr", 74_250, 2)
        );
        assert_eq!(
            find(&db, "X9").unwrap_err().user_message(),
            "There is no INV REF NO X9."
        );
        assert!(find(&db, "  ").is_err());
    }

    #[test]
    fn editing_a_line_moves_the_difference_and_retotals() {
        let (db, c, n) = store();
        let id = encode(
            &db,
            "T0002dr",
            InvType::Charge,
            "Sample Builders",
            &[(c, 4.0), (n, 2.0)],
            1_000,
        );
        assert_eq!(stock(&db, c), 46.0);
        let inv = find(&db, "T0002dr").unwrap();
        let cement_line = inv.lines.iter().find(|l| l.product_id == c).unwrap().id;
        // 4 sacks at 265 → 3 sacks at 250: one sack back, total 750 + 170 − 10 discount.
        let after = update_line(&db, cement_line, 3.0, 25_000).unwrap();
        assert_eq!(stock(&db, c), 47.0);
        assert_eq!(after.total_cents, 75_000 + 17_000 - 1_000);
        let (vatable, vat, tendered, shares): (Cents, Cents, Cents, Cents) = db
            .conn()
            .query_row(
                "SELECT vatable_cents, vat_cents, tendered_cents, (SELECT SUM(sale_discount_cents) FROM sale_items WHERE sale_id = ?1)
                   FROM sales WHERE id = ?1",
                [id],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
            )
            .unwrap();
        assert_eq!((vatable + vat, tendered, shares), (91_000, 0, 1_000));
        // More than before takes stock out; the move says why.
        update_line(&db, cement_line, 5.0, 25_000).unwrap();
        assert_eq!(stock(&db, c), 45.0);
        let notes: Vec<(f64, String, String)> = db
            .conn()
            .prepare(
                "SELECT delta, note, party FROM stock_moves WHERE reason = 'sale_edit' ORDER BY id",
            )
            .unwrap()
            .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))
            .unwrap()
            .collect::<Result<_, _>>()
            .unwrap();
        assert_eq!(
            notes[0],
            (
                1.0,
                "INV REF NO T0002dr edited".into(),
                "Sample Builders".into()
            )
        );
        assert_eq!(notes[1].0, -2.0);
        assert!(update_line(&db, cement_line, 0.0, 25_000).is_err());
    }

    #[test]
    fn delete_item_gives_it_back_but_not_the_last_one() {
        let (db, c, n) = store();
        encode(&db, "T0003dr", InvType::Cash, "", &[(c, 2.0), (n, 3.0)], 0);
        let inv = find(&db, "T0003dr").unwrap();
        let nails = inv.lines.iter().find(|l| l.product_id == n).unwrap().id;
        let after = delete_line(&db, nails).unwrap();
        assert_eq!(
            (stock(&db, n), after.lines.len(), after.total_cents),
            (20.0, 1, 53_000)
        );
        let err = delete_line(&db, after.lines[0].id)
            .unwrap_err()
            .user_message();
        assert!(err.contains("Delete All"), "{err}");
        assert_eq!(stock(&db, c), 48.0);
    }

    #[test]
    fn delete_all_gives_every_item_back_and_frees_the_number() {
        let (db, c, n) = store();
        let id = encode(&db, "T0004dr", InvType::Cash, "", &[(c, 2.0), (n, 3.0)], 0);
        assert_eq!(delete_invoice(&db, id).unwrap(), "T0004dr");
        assert_eq!((stock(&db, c), stock(&db, n)), (50.0, 20.0));
        assert!(find(&db, "T0004dr").is_err());
        let moves: i64 = db
            .conn()
            .query_row("SELECT COUNT(*) FROM stock_moves WHERE reason = 'sale_delete' AND note = 'INV REF NO T0004dr deleted'", [], |r| r.get(0))
            .unwrap();
        assert_eq!(moves, 2);
        // The number can be encoded again; the slip number of the deleted one is never given again.
        let again = encode(&db, "T0004dr", InvType::Cash, "", &[(c, 1.0)], 0);
        assert_ne!(again, id);
    }

    #[test]
    fn a_returned_item_keeps_its_return() {
        let (db, c, _) = store();
        let id = encode(
            &db,
            "T0007dr",
            InvType::Charge,
            "Sample Builders",
            &[(c, 4.0)],
            0,
        );
        let line = find(&db, "T0007dr").unwrap().lines[0].id;
        let ret = crate::domain::returns::ReturnInput {
            invoice_id: id,
            at: None,
            reason: String::new(),
            lines: vec![crate::domain::returns::ReturnLine {
                item_id: line,
                qty: 2.0,
                price_cents: 26_500,
            }],
        };
        crate::db::sales_returns::save(&db, &ret).unwrap();
        assert!(
            update_line(&db, line, 1.0, 26_500)
                .unwrap_err()
                .user_message()
                .contains("can't go below that")
        );
        assert!(
            delete_invoice(&db, id)
                .unwrap_err()
                .user_message()
                .contains("has a Sales Return")
        );
        update_line(&db, line, 3.0, 26_500).unwrap();
    }

    #[test]
    fn a_paid_invoice_keeps_its_payments() {
        let (db, c, _) = store();
        let id = encode(
            &db,
            "T0006dr",
            InvType::Charge,
            "Sample Builders",
            &[(c, 4.0)],
            0,
        ); // 1,060
        let cid: i64 = db
            .conn()
            .query_row("SELECT customer_id FROM sales WHERE id = ?1", [id], |r| {
                r.get(0)
            })
            .unwrap();
        crate::db::payments::save(
            &db,
            &crate::db::payments::tests::pay(Party::Customer, cid, 80_000, vec![id], "OR-9"),
        )
        .unwrap();
        let line = find(&db, "T0006dr").unwrap().lines[0].id;
        let err = update_line(&db, line, 2.0, 26_500)
            .unwrap_err()
            .user_message();
        assert!(err.contains("₱800.00 in payments"), "{err}");
        update_line(&db, line, 3.5, 26_500).unwrap(); // 927.50 is still above 800
        assert!(
            delete_invoice(&db, id)
                .unwrap_err()
                .user_message()
                .contains("has payments")
        );
        let at = find(&db, "T0006dr").unwrap().sold_at;
        let h = HeaderInput {
            sale_id: id,
            sold_at: at,
            customer: String::new(),
            inv_type: InvType::Cash,
            terms: String::new(),
        };
        assert!(
            update_header(&db, &h)
                .unwrap_err()
                .user_message()
                .contains("has payments")
        );
    }

    #[test]
    fn header_update_checks_like_customer_sales_entry() {
        let (db, c, _) = store();
        let id = encode(&db, "T0005dr", InvType::Cash, "", &[(c, 1.0)], 0);
        let at = find(&db, "T0005dr").unwrap().sold_at;
        let mut h = HeaderInput {
            sale_id: id,
            sold_at: at,
            customer: String::new(),
            inv_type: InvType::Charge,
            terms: "30 DAYS".into(),
        };
        assert_eq!(
            update_header(&db, &h).unwrap_err().user_message(),
            "A CHARGE invoice needs the CUSTOMER."
        );
        h.customer = "Sample Builders".into();
        let inv = update_header(&db, &h).unwrap();
        assert_eq!(
            (
                inv.inv_type.as_str(),
                inv.terms.as_str(),
                inv.customer.as_str()
            ),
            ("CHARGE", "30 DAYS", "Sample Builders")
        );
        let (method, tendered, cust): (String, Cents, Option<i64>) = db
            .conn()
            .query_row(
                "SELECT payment_method, tendered_cents, customer_id FROM sales WHERE id = ?1",
                [id],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
            )
            .unwrap();
        assert_eq!((method.as_str(), tendered), ("Charge", 0));
        assert!(cust.is_some());
        h.inv_type = InvType::Cash;
        h.customer = String::new();
        let inv = update_header(&db, &h).unwrap();
        assert_eq!(
            (inv.inv_type.as_str(), inv.terms.as_str()),
            ("CASH", "CASH")
        );
        h.sold_at = now_ms() + 86_400_000 * 2;
        assert!(update_header(&db, &h).is_err());
    }
}
