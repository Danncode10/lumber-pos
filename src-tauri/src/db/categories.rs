//! Product categories. The owner picks one per product and can add new ones.
//! Names are unique in any case ("paint" and "Paint" are the same category).

use super::{Db, now_ms};
use crate::domain::catalog::{check_category_change, clean_category};
use crate::error::{AppError, AppResult};
use rusqlite::{Connection, OptionalExtension, params};
use serde::Serialize;

pub fn list(db: &Db) -> AppResult<Vec<String>> {
    let conn = db.conn();
    let mut stmt = conn.prepare("SELECT name FROM categories ORDER BY name COLLATE NOCASE")?;
    let rows = stmt.query_map([], |r| r.get(0))?;
    Ok(rows.collect::<Result<_, _>>()?)
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CategoryCount {
    pub name: String,
    /// Products on sale (not hidden) in it.
    pub count: i64,
}

/// Categories that have products on sale, by name: the Sell screen's category buttons.
pub fn in_use(db: &Db) -> AppResult<Vec<CategoryCount>> {
    let conn = db.conn();
    let mut stmt = conn.prepare(
        "SELECT category, COUNT(*) FROM products WHERE active = 1
         GROUP BY category COLLATE NOCASE ORDER BY category COLLATE NOCASE",
    )?;
    let rows = stmt.query_map([], |r| {
        Ok(CategoryCount {
            name: r.get(0)?,
            count: r.get(1)?,
        })
    })?;
    Ok(rows.collect::<Result<_, _>>()?)
}

/// Add a category and return its name. If it already exists in another case, returns the
/// existing spelling instead of making a near-duplicate.
pub fn add(db: &Db, raw: &str) -> AppResult<String> {
    ensure(&db.conn(), raw)
}

/// The stored spelling of `raw`, adding it first if it is new. Used when a product is saved,
/// so every category on a product is also in the list.
pub(crate) fn ensure(conn: &Connection, raw: &str) -> AppResult<String> {
    let name = clean_category(raw)?;
    conn.execute(
        "INSERT OR IGNORE INTO categories (name, created_at) VALUES (?1, ?2)",
        params![name, now_ms()],
    )?;
    let stored: Option<String> = conn
        .query_row(
            "SELECT name FROM categories WHERE name = ?1",
            [&name],
            |r| r.get(0),
        )
        .optional()?;
    Ok(stored.unwrap_or(name))
}

/// A renamed category and how many items (hidden ones too) moved to the new name with it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Renamed {
    pub name: String,
    pub items: i64,
}

/// Change a category's name; its items follow in the same transaction. A name another category has is refused.
pub fn rename(db: &Db, old: &str, new: &str) -> AppResult<Renamed> {
    let name = clean_category(new)?;
    check_category_change(old, Some(&name))?;
    let mut conn = db.conn();
    let tx = conn.transaction()?;
    let taken: Option<String> = tx
        .query_row(
            "SELECT name FROM categories WHERE name = ?1 AND name <> ?2 COLLATE NOCASE",
            [&name, old],
            |r| r.get(0),
        )
        .optional()?;
    if let Some(other) = taken {
        return Err(AppError::invalid(format!(
            "Category {other} is already in the list."
        )));
    }
    if tx.execute(
        "UPDATE categories SET name = ?1 WHERE name = ?2",
        [&name, old],
    )? == 0
    {
        return Err(gone());
    }
    let items = tx.execute(
        "UPDATE products SET category = ?1, updated_at = ?3 WHERE category = ?2 COLLATE NOCASE AND category <> ?1",
        params![name, old, now_ms()],
    )?;
    tx.commit()?;
    Ok(Renamed {
        name,
        items: i64::try_from(items).unwrap_or(i64::MAX),
    })
}

/// Delete a category no item is in (hidden items count too: they can be brought back).
pub fn remove(db: &Db, name: &str) -> AppResult<()> {
    check_category_change(name, None)?;
    let mut conn = db.conn();
    let tx = conn.transaction()?;
    let items: i64 = tx.query_row(
        "SELECT COUNT(*) FROM products WHERE category = ?1 COLLATE NOCASE",
        [name],
        |r| r.get(0),
    )?;
    if items > 0 {
        return Err(AppError::invalid(format!(
            "{items} {} in {name} (hidden ones count too). Change their Category in Product Entry first.",
            if items == 1 { "item is" } else { "items are" }
        )));
    }
    if tx.execute("DELETE FROM categories WHERE name = ?1", [name])? == 0 {
        return Err(gone());
    }
    tx.commit()?;
    Ok(())
}

fn gone() -> AppError {
    AppError::not_found("That Category is no longer in the list.")
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::products::{self, tests::cement};
    use crate::domain::catalog::DEFAULT_CATEGORIES;

    #[test]
    fn new_store_has_the_default_categories() {
        let db = Db::in_memory().unwrap();
        let mut expected: Vec<String> = DEFAULT_CATEGORIES.iter().map(|c| c.to_string()).collect();
        expected.sort_by_key(|c| c.to_lowercase());
        assert_eq!(list(&db).unwrap(), expected);
    }

    #[test]
    fn added_category_is_listed_once_in_any_case() {
        let db = Db::in_memory().unwrap();
        assert_eq!(add(&db, "  Paint   Sundries ").unwrap(), "Paint Sundries");
        assert_eq!(add(&db, "paint sundries").unwrap(), "Paint Sundries");
        assert_eq!(add(&db, "LUMBER").unwrap(), "Lumber");
        let all = list(&db).unwrap();
        assert_eq!(
            all.iter()
                .filter(|c| c.as_str() == "Paint Sundries")
                .count(),
            1
        );
        assert_eq!(all.len(), DEFAULT_CATEGORIES.len() + 1);
    }

    #[test]
    fn blank_or_too_long_is_refused() {
        let db = Db::in_memory().unwrap();
        assert!(add(&db, "   ").is_err());
        assert!(add(&db, &"x".repeat(41)).is_err());
    }

    #[test]
    fn quotes_are_stored_as_text() {
        let db = Db::in_memory().unwrap();
        assert_eq!(
            add(&db, "O'Brien's'); DROP TABLE products;--").unwrap(),
            "O'Brien's'); DROP TABLE products;--"
        );
        assert_eq!(products::count(&db).unwrap(), 0);
    }

    #[test]
    fn saving_a_product_uses_the_stored_spelling_and_adds_new_ones() {
        let db = Db::in_memory().unwrap();
        let mut p = cement();
        p.category = "cement & aggregates".into();
        assert_eq!(
            products::save(&db, &p).unwrap().category,
            "Cement & Aggregates"
        );
        let mut q = cement();
        q.sku = "GI-WIRE".into();
        q.category = "Wire".into();
        products::save(&db, &q).unwrap();
        assert!(list(&db).unwrap().contains(&"Wire".to_string()));
    }

    #[test]
    fn renaming_takes_the_items_along_and_never_makes_two_of_a_name() {
        let db = Db::in_memory().unwrap();
        let p = products::save(&db, &cement()).unwrap();
        products::set_active(&db, p.id, false).unwrap(); // hidden items follow too
        let out = rename(&db, "Cement & Aggregates", " Cement  & Sand ").unwrap();
        assert_eq!((out.name.as_str(), out.items), ("Cement & Sand", 1));
        assert_eq!(
            products::set_active(&db, p.id, true).unwrap().category,
            "Cement & Sand"
        );
        assert!(
            !list(&db)
                .unwrap()
                .contains(&"Cement & Aggregates".to_string())
        );
        assert_eq!(
            rename(&db, "Cement & Sand", "tools")
                .unwrap_err()
                .user_message(),
            "Category Tools is already in the list."
        );
        // Only the capitals change: the same category.
        assert_eq!(
            rename(&db, "Cement & Sand", "CEMENT & SAND").unwrap().items,
            1
        );
        assert!(rename(&db, "Not There", "X").is_err());
    }

    #[test]
    fn only_an_empty_category_can_be_deleted_and_lumber_stays() {
        let db = Db::in_memory().unwrap();
        products::save(&db, &cement()).unwrap();
        assert_eq!(
            remove(&db, "Cement & Aggregates")
                .unwrap_err()
                .user_message(),
            "1 item is in Cement & Aggregates (hidden ones count too). Change their Category in Product Entry first."
        );
        remove(&db, "Tools").unwrap();
        assert!(!list(&db).unwrap().contains(&"Tools".to_string()));
        assert!(remove(&db, "Tools").is_err());
        assert!(remove(&db, "Lumber").is_err());
        assert!(rename(&db, "Lumber", "Wood").is_err());
        assert_eq!(rename(&db, "Lumber", "LUMBER").unwrap().name, "LUMBER");
    }

    #[test]
    fn only_categories_with_products_on_sale_are_in_use() {
        let db = Db::in_memory().unwrap();
        let first = products::save(&db, &cement()).unwrap();
        let mut q = cement();
        q.sku = "CEM-2".into();
        products::save(&db, &q).unwrap();
        assert_eq!(
            in_use(&db).unwrap(),
            vec![CategoryCount {
                name: "Cement & Aggregates".into(),
                count: 2
            }]
        );
        products::set_active(&db, first.id, false).unwrap();
        assert_eq!(in_use(&db).unwrap()[0].count, 1);
    }
}
