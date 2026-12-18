//! Customers list: filled automatically when a sale names a customer, and searched as the user
//! types in Customer Sales Entry. Names compare case-insensitively with spaces squeezed.

use super::Db;
use crate::domain::customers::{clean_name, is_walk_in};
use crate::error::AppResult;
use rusqlite::{Connection, OptionalExtension, params};
use serde::Serialize;

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Customer {
    pub name: String,
    pub address: String,
}

const DEFAULT_LIMIT: i64 = 20;
const MAX_LIMIT: i64 = 100;

/// Add `raw_name` (with `address`) inside a sale's transaction when it is not walk-in/blank and
/// not yet in the list. Returns the customer's id and stored spelling (existing or newly added), or
/// no id and the cleaned walk-in/blank name without adding a row.
pub(crate) fn ensure(
    conn: &Connection,
    raw_name: &str,
    address: &str,
    now_ms: i64,
) -> AppResult<(Option<i64>, String)> {
    let name = clean_name(raw_name)?;
    if is_walk_in(&name) {
        return Ok((None, name));
    }
    let known: Option<i64> = conn
        .query_row(
            "SELECT id FROM customers WHERE name = ?1 COLLATE NOCASE",
            [&name],
            |r| r.get(0),
        )
        .optional()?;
    if known.is_none() {
        // A new customer gets the next Cust. no, as in Customer's Entry.
        let code = super::parties::next_code(conn, crate::domain::parties::Party::Customer)?;
        conn.execute(
            "INSERT INTO customers (code, name, address, created_at) VALUES (?1, ?2, ?3, ?4)",
            params![code, name, address, now_ms],
        )?;
    }
    let stored: Option<(i64, String)> = conn
        .query_row(
            "SELECT id, name FROM customers WHERE name = ?1 COLLATE NOCASE",
            [&name],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()?;
    Ok(match stored {
        Some((id, stored)) => (Some(id), stored),
        None => (None, name),
    })
}

/// Customers whose name contains `query` (any case, spaces squeezed in the query), A–Z.
pub fn search(db: &Db, query: &str, limit: i64) -> AppResult<Vec<Customer>> {
    let conn = db.conn();
    let q = query.split_whitespace().collect::<Vec<_>>().join(" ");
    let pattern = format!(
        "%{}%",
        q.replace('\\', "\\\\")
            .replace('%', "\\%")
            .replace('_', "\\_")
    );
    let limit = if limit <= 0 {
        DEFAULT_LIMIT
    } else {
        limit.min(MAX_LIMIT)
    };
    let mut stmt = conn.prepare(
        "SELECT name, address FROM customers
         WHERE name LIKE ?1 ESCAPE '\\' AND active = 1
         ORDER BY name COLLATE NOCASE, id
         LIMIT ?2",
    )?;
    let rows = stmt.query_map(params![pattern, limit], |r| {
        Ok(Customer {
            name: r.get(0)?,
            address: r.get(1)?,
        })
    })?;
    Ok(rows.collect::<Result<_, _>>()?)
}

/// A customer in the tablet's **Past customers** list: their name, address and when they last bought.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PastCustomer {
    pub name: String,
    pub address: String,
    /// Their newest invoice (ms); `None` = in the list but never on an invoice yet.
    pub last_sale_ms: Option<i64>,
}

/// The customers who bought most recently first (then the ones never on an invoice, A to Z), matching
/// `query` in the name when it isn't blank; one page of `limit` from `offset`.
pub fn past(db: &Db, query: &str, limit: i64, offset: i64) -> AppResult<Vec<PastCustomer>> {
    let conn = db.conn();
    let q = query.split_whitespace().collect::<Vec<_>>().join(" ");
    let pattern = format!(
        "%{}%",
        q.replace('\\', "\\\\")
            .replace('%', "\\%")
            .replace('_', "\\_")
    );
    let limit = if limit <= 0 {
        DEFAULT_LIMIT
    } else {
        limit.min(MAX_LIMIT)
    };
    let mut stmt = conn.prepare(
        "SELECT c.name, c.address,
                (SELECT MAX(s.created_at) FROM sales s WHERE s.customer_id = c.id) AS last
         FROM customers c
         WHERE c.active = 1 AND c.name LIKE ?1 ESCAPE '\\'
         ORDER BY last IS NULL, last DESC, c.name COLLATE NOCASE, c.id
         LIMIT ?2 OFFSET ?3",
    )?;
    let rows = stmt.query_map(params![pattern, limit, offset.max(0)], |r| {
        Ok(PastCustomer {
            name: r.get(0)?,
            address: r.get(1)?,
            last_sale_ms: r.get(2)?,
        })
    })?;
    Ok(rows.collect::<Result<_, _>>()?)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::products::{self, tests::cement};
    use crate::db::sales::{self, CartLine, CheckoutInput};
    use crate::domain::invoice::{InvType, InvoiceInput, PriceLevel};
    use crate::domain::sale::{Discount, PaymentInput, PaymentMethod};

    fn save_invoice(
        db: &Db,
        product_id: i64,
        inv_ref: &str,
        inv_type: InvType,
        customer: &str,
        address: &str,
    ) -> AppResult<sales::Sale> {
        sales::checkout(
            db,
            &CheckoutInput {
                discount_below_cost_ok: false,
                lines: vec![CartLine {
                    adjust: Default::default(),
                    product_id,
                    qty: 1.0,
                    level: PriceLevel::Retail,
                }],
                discount: Discount::default(),
                payment: PaymentInput {
                    method: PaymentMethod::Cash,
                    tendered_cents: 0,
                    reference: String::new(),
                },
                customer: customer.into(),
                with_vat: true,
                invoice: Some(InvoiceInput {
                    inv_ref: inv_ref.into(),
                    inv_type,
                    terms: if inv_type == InvType::Charge {
                        "30 DAYS".into()
                    } else {
                        "CASH".into()
                    },
                    address: address.into(),
                    ..InvoiceInput::default()
                }),
                supervisor: None,
            },
        )
    }

    #[test]
    fn added_on_save_and_searchable_without_duplicates() {
        let db = Db::in_memory().unwrap();
        let p = products::save(&db, &cement()).unwrap();

        save_invoice(
            &db,
            p.id,
            "T-1",
            InvType::Cash,
            "Juan Dela Cruz",
            "123 Rizal St",
        )
        .unwrap();
        // Same customer in another case with extra spaces: no duplicate, keeps original spelling.
        let second = save_invoice(
            &db,
            p.id,
            "T-2",
            InvType::Charge,
            "  juan   dela  cruz ",
            "456 Mabini St",
        )
        .unwrap();
        assert_eq!(second.customer, "Juan Dela Cruz");

        save_invoice(&db, p.id, "T-3", InvType::Cash, "Ana Santos", "").unwrap();

        let all = search(&db, "", 20).unwrap();
        assert_eq!(
            all,
            vec![
                Customer {
                    name: "Ana Santos".into(),
                    address: "".into(),
                },
                Customer {
                    name: "Juan Dela Cruz".into(),
                    address: "123 Rizal St".into(),
                },
            ]
        );

        assert_eq!(search(&db, "  dela   cruz ", 20).unwrap().len(), 1);
        assert_eq!(search(&db, "", 1).unwrap().len(), 1);
        // LIKE wildcards are escaped.
        assert!(search(&db, "%", 20).unwrap().is_empty());
    }

    #[test]
    fn a_new_customer_gets_the_next_cust_no_and_a_hidden_one_is_not_suggested() {
        let db = Db::in_memory().unwrap();
        db.conn()
            .execute(
                "INSERT INTO customers (code, name, created_at) VALUES ('41', 'Old Customer', 0)",
                [],
            )
            .unwrap();
        let (id, name) = ensure(&db.conn(), "New  Customer", "", 0).unwrap();
        assert_eq!(name, "New Customer");
        let code: String = db
            .conn()
            .query_row(
                "SELECT code FROM customers WHERE id = ?1",
                [id.unwrap()],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(code, "42");
        crate::db::parties::hide(&db, crate::domain::parties::Party::Customer, id.unwrap())
            .unwrap();
        assert!(search(&db, "new", 10).unwrap().is_empty());
        // Selling to them again keeps the same record.
        assert_eq!(ensure(&db.conn(), "new customer", "", 0).unwrap().0, id);
    }

    #[test]
    fn past_customers_newest_buyer_first_then_the_rest_a_to_z() {
        let db = Db::in_memory().unwrap();
        let p = products::save(&db, &cement()).unwrap();
        db.conn()
            .execute_batch(
                "INSERT INTO customers (code, name, address, active, created_at) VALUES ('90', 'ZENY NEVER', '', 1, 0), ('91', 'ABE NEVER', '', 1, 0), ('92', 'HIDDEN ONE', '', 0, 0);",
            )
            .unwrap();
        save_invoice(&db, p.id, "1", InvType::Charge, "MARIA OLD", "").unwrap();
        save_invoice(&db, p.id, "2", InvType::Charge, "JUAN NEW", "").unwrap();
        db.conn()
            .execute(
                "UPDATE sales SET created_at = created_at - 86400000 WHERE inv_ref = '1'",
                [],
            )
            .unwrap();
        let names = |q: &str| -> Vec<String> {
            past(&db, q, 20, 0)
                .unwrap()
                .into_iter()
                .map(|c| c.name)
                .collect()
        };
        assert_eq!(
            names(""),
            ["JUAN NEW", "MARIA OLD", "ABE NEVER", "ZENY NEVER"]
        );
        assert_eq!(names("ne"), ["JUAN NEW", "ABE NEVER", "ZENY NEVER"]);
        assert!(past(&db, "", 20, 0).unwrap()[0].last_sale_ms.is_some());
        assert_eq!(past(&db, "", 2, 2).unwrap()[0].name, "ABE NEVER");
    }

    #[test]
    fn walk_in_and_blank_are_not_added() {
        let db = Db::in_memory().unwrap();
        let p = products::save(&db, &cement()).unwrap();

        save_invoice(
            &db,
            p.id,
            "T-1",
            InvType::Cash,
            "Cash / Walk-in",
            "Somewhere",
        )
        .unwrap();
        save_invoice(&db, p.id, "T-2", InvType::Cash, "  cash  /  walk-in ", "").unwrap();
        save_invoice(&db, p.id, "T-3", InvType::Cash, "   ", "").unwrap();

        assert!(search(&db, "", 20).unwrap().is_empty());
    }

    #[test]
    fn failed_sale_adds_nothing() {
        let db = Db::in_memory().unwrap();
        let p = products::save(&db, &cement()).unwrap();

        // Missing INV REF NO fails validation.
        assert!(
            save_invoice(
                &db,
                p.id,
                "  ",
                InvType::Cash,
                "Sample Builders",
                "1 Main St"
            )
            .is_err()
        );
        assert!(search(&db, "", 20).unwrap().is_empty());

        // Valid sale adds the first customer, then duplicate INV REF NO fails and adds nothing.
        save_invoice(&db, p.id, "T-1", InvType::Cash, "First Buyer", "1 First St").unwrap();
        assert!(
            save_invoice(
                &db,
                p.id,
                "T-1",
                InvType::Cash,
                "Second Buyer",
                "2 Second St"
            )
            .is_err()
        );
        assert_eq!(
            search(&db, "", 20).unwrap(),
            vec![Customer {
                name: "First Buyer".into(),
                address: "1 First St".into(),
            }]
        );
    }
}
