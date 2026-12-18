//! Saving an import from the old system (`domain::legacy` decides what to save).

use super::{Db, categories, now_ms, products::record_move};
use crate::domain::legacy::ImportPlan;
use crate::domain::prices::{self, Prices};
use crate::error::{AppError, AppResult};
use rusqlite::params;
use serde::Serialize;

/// What was saved.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportSummary {
    pub products: i64,
    pub hidden: i64,
    pub categories: i64,
    pub customers: i64,
    pub suppliers: i64,
}

/// Note on the `stock_moves` row of every imported quantity.
pub const STOCK_NOTE: &str = "Stock on Hand from the old system";

/// (products, sales) the store has now.
pub fn store_counts(db: &Db) -> AppResult<(i64, i64)> {
    Ok(db.conn().query_row(
        "SELECT (SELECT COUNT(*) FROM products), (SELECT COUNT(*) FROM sales)",
        [],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )?)
}

/// Save every product of the plan in one transaction: all of it or nothing.
/// Only into an empty store (no products, no sales), so two histories never mix.
pub fn import(db: &Db, plan: &ImportPlan) -> AppResult<ImportSummary> {
    if plan.products.is_empty() {
        return Err(AppError::invalid("There is nothing to import."));
    }
    let mut conn = db.conn();
    let tx = conn.transaction()?;
    let (products, sales): (i64, i64) = tx.query_row(
        "SELECT (SELECT COUNT(*) FROM products), (SELECT COUNT(*) FROM sales)",
        [],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )?;
    if products > 0 || sales > 0 {
        return Err(AppError::invalid(format!(
            "The import only goes into an empty store, and this one already has {products} products and {sales} sales."
        )));
    }

    let before: i64 = tx.query_row("SELECT COUNT(*) FROM categories", [], |r| r.get(0))?;
    let mut hidden = 0;
    let now = now_ms();
    {
        let mut insert = tx.prepare(
            "INSERT INTO products (sku, name, category, unit, price_cents, cost_cents, stock, active,
               created_at, updated_at, price_has_vat, location, credit_cents, price_a_cents, price_b_cents,
               stock_counted, reorder_set)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?9, 1, ?10, ?11, ?12, ?13, ?14, 0)",
        )?;
        for p in &plan.products {
            let category = categories::ensure(&tx, &p.category)?;
            insert.execute(params![
                p.sku,
                p.name,
                category,
                p.unit,
                p.price_cents,
                p.cost_cents,
                p.stock,
                p.active,
                now,
                p.location,
                p.levels.credit_cents,
                p.levels.price_a_cents,
                p.levels.price_b_cents,
                p.stock_counted
            ])?;
            let id = tx.last_insert_rowid();
            let start = Prices {
                cash: p.price_cents,
                cost: p.cost_cents,
                credit: p.levels.credit_cents,
                price_a: p.levels.price_a_cents,
                price_b: p.levels.price_b_cents,
            };
            super::prices::record(
                &tx,
                id,
                &prices::starting(&start),
                "Price from the old system",
            )?;
            if p.stock != 0.0 {
                record_move(&tx, id, p.stock, "import", STOCK_NOTE)?;
            }
            if !p.active {
                hidden += 1;
            }
        }
    }
    let after: i64 = tx.query_row("SELECT COUNT(*) FROM categories", [], |r| r.get(0))?;
    let mut customers = 0;
    {
        let mut insert = tx.prepare(
            "INSERT OR IGNORE INTO customers (code, name, address, contact, credit_limit_cents, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        )?;
        for c in &plan.customers {
            customers += i64::try_from(insert.execute(params![
                c.code,
                c.name,
                c.address,
                c.contact,
                c.credit_limit_cents,
                now
            ])?)
            .unwrap_or(0);
        }
    }
    let mut suppliers = 0;
    {
        let mut insert = tx.prepare(
            "INSERT OR IGNORE INTO suppliers (code, name, address, contact, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5)",
        )?;
        for s in &plan.suppliers {
            suppliers +=
                i64::try_from(insert.execute(params![s.code, s.name, s.address, s.contact, now])?)
                    .unwrap_or(0);
        }
    }
    tx.commit()?;
    log::info!(
        "imported {} products from the old system",
        plan.products.len()
    );
    Ok(ImportSummary {
        products: i64::try_from(plan.products.len()).unwrap_or(i64::MAX),
        hidden,
        categories: after - before,
        customers,
        suppliers,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::domain::legacy::{add_customers, plan};

    const EXPORT: &str = "TOO1|CLAW HAMMER|TOO|PCS|12|180|250.50|0|0|0|0|FRONT001|Y\n\
                          PAI1|PAINT 1LTR|PAI|LTR|-2|90|120|0|0|0|0|FRONT002|Y\n\
                          OLD9|OLD THING|TOO|PCS|0|10|0|0|0|0|0||N\n";
    const CATS: &str = "TOO|TOOLS\nPAI|PAINTS\n";

    #[test]
    fn imports_customers_with_the_products_for_the_customer_box() {
        let db = Db::in_memory().unwrap();
        let mut p = plan(EXPORT, Some(CATS)).unwrap();
        add_customers(
            &mut p,
            "C1|~|SAMPLE BUILDERS|~|0|~||~|12 Test St.|~|0917|~|2500|~|0|~||~|Y|~~|\r\n",
        )
        .unwrap();
        assert_eq!(import(&db, &p).unwrap().customers, 1);
        let (code, contact, limit): (String, String, i64) = db
            .conn()
            .query_row(
                "SELECT code, contact, credit_limit_cents FROM customers",
                [],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
            )
            .unwrap();
        assert_eq!(
            (code.as_str(), contact.as_str(), limit),
            ("C1", "0917", 250_000)
        );
        let found = crate::db::customers::search(&db, "sample", 10).unwrap();
        assert_eq!(
            (found[0].name.as_str(), found[0].address.as_str()),
            ("SAMPLE BUILDERS", "12 Test St.")
        );
    }

    #[test]
    fn imports_products_stock_and_categories_in_one_go() {
        let db = Db::in_memory().unwrap();
        let s = import(&db, &plan(EXPORT, Some(CATS)).unwrap()).unwrap();
        assert_eq!(
            s,
            ImportSummary {
                products: 3,
                hidden: 1,
                categories: 1,
                customers: 0,
                suppliers: 0,
            }
        );

        let conn = db.conn();
        let (sku, category, unit, price, cost, stock, active, counted): (String, String, String, i64, i64, f64, bool, bool) = conn
            .query_row(
                "SELECT sku, category, unit, price_cents, cost_cents, stock, active, stock_counted FROM products WHERE sku = 'PAI1'",
                [],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?, r.get(6)?, r.get(7)?)),
            )
            .unwrap();
        assert_eq!(
            (sku.as_str(), category.as_str(), unit.as_str()),
            ("PAI1", "PAINTS", "L")
        );
        // Their minus stock comes in as NaN (not counted yet).
        assert_eq!(
            (price, cost, stock, active, counted),
            (12_000, 9_000, 0.0, true, false)
        );

        // Price history starts with each item's Cash Price and Unit Price from the old system.
        let starts: Vec<(String, i64)> = conn
            .prepare(
                "SELECT field, new_cents FROM price_changes c JOIN products p ON p.id = c.product_id
                  WHERE p.sku = 'PAI1' AND c.old_cents IS NULL ORDER BY c.id",
            )
            .unwrap()
            .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))
            .unwrap()
            .collect::<Result<_, _>>()
            .unwrap();
        assert_eq!(
            &starts[..2],
            &[("cash".to_string(), 12_000), ("cost".to_string(), 9_000)]
        );
        let items_with_start: i64 = conn
            .query_row(
                "SELECT COUNT(DISTINCT product_id) FROM price_changes",
                [],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(items_with_start, 3);

        // Every quantity is explained by a stock move; zero stock and NaN stock need none.
        let moves: Vec<(String, f64, String)> = conn
            .prepare("SELECT p.sku, m.delta, m.reason FROM stock_moves m JOIN products p ON p.id = m.product_id ORDER BY m.id")
            .unwrap()
            .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))
            .unwrap()
            .collect::<Result<_, _>>()
            .unwrap();
        assert_eq!(moves, vec![("TOO1".into(), 12.0, "import".into())]);
        let hidden: bool = conn
            .query_row("SELECT active FROM products WHERE sku = 'OLD9'", [], |r| {
                r.get(0)
            })
            .unwrap();
        assert!(!hidden);
    }

    #[test]
    fn categories_matching_an_existing_one_reuse_it() {
        let db = Db::in_memory().unwrap();
        let text = "T1|SAW|x|PCS|1|1|1|0|0|0|0||Y\n";
        let s = import(&db, &plan(text, Some("X|tools\n")).unwrap()).unwrap();
        assert_eq!(s.categories, 0, "\"tools\" is the default Tools category");
        let category: String = db
            .conn()
            .query_row("SELECT category FROM products", [], |r| r.get(0))
            .unwrap();
        assert_eq!(category, "Tools");
    }

    #[test]
    fn refused_when_the_store_is_not_empty_and_nothing_is_saved() {
        let db = Db::in_memory().unwrap();
        let p = plan(EXPORT, Some(CATS)).unwrap();
        import(&db, &p).unwrap();
        let err = import(&db, &p).unwrap_err();
        assert!(
            err.user_message().contains("already has 3 products"),
            "{}",
            err.user_message()
        );
        let count: i64 = db
            .conn()
            .query_row("SELECT COUNT(*) FROM products", [], |r| r.get(0))
            .unwrap();
        assert_eq!(count, 3);
    }

    #[test]
    fn a_failure_halfway_leaves_the_store_untouched() {
        let db = Db::in_memory().unwrap();
        let mut p = plan(EXPORT, Some(CATS)).unwrap();
        p.products[2].sku = p.products[0].sku.clone(); // duplicate code: the insert fails
        assert!(import(&db, &p).is_err());
        let (products, moves, cats): (i64, i64, i64) = db
            .conn()
            .query_row(
                "SELECT (SELECT COUNT(*) FROM products), (SELECT COUNT(*) FROM stock_moves),
                        (SELECT COUNT(*) FROM categories WHERE name = 'PAINTS')",
                [],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
            )
            .unwrap();
        assert_eq!((products, moves, cats), (0, 0, 0));
    }
}
