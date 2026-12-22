//! Utility → Activity Log (8.1, admin only): its pages and CSV, and how a thing looked before and after a change
//! ([`look`]), so a line can say "Cash Price ₱10.00 → ₱12.00" instead of only "Item changed".
//! Lines are written by `db::users::record`; they are only ever added.

use super::Db;
use crate::domain::activity::{Look, Sheet, Work, work_of};
use crate::domain::money::pesos;
use crate::domain::parties::Party;
use crate::domain::report::{csv_text, local_date_time};
use crate::domain::stock::kind_label;
use crate::error::{AppError, AppResult};
use rusqlite::types::{Value, ValueRef};
use rusqlite::{OptionalExtension, params, params_from_iter};
use serde::{Deserialize, Serialize};

const MAX_PAGE: i64 = 500;

/// What the screen asks for.
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ActivityQuery {
    /// From (inclusive) and to (exclusive); None = since the start / until now.
    pub from_ms: Option<i64>,
    pub to_ms: Option<i64>,
    /// One staff's lines.
    pub user_id: Option<i64>,
    pub work: Option<Work>,
    /// Find: words in what was done, the details or the Username.
    #[serde(default)]
    pub find: String,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ActivityRow {
    pub id: i64,
    pub at: i64,
    /// Empty: nobody was logged on (a refused log on).
    pub username: String,
    pub staff_name: String,
    pub action: String,
    pub detail: String,
    pub work: Option<Work>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ActivityStaff {
    pub id: i64,
    pub username: String,
    /// False: removed since; their lines stay.
    pub active: bool,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ActivityPage {
    pub items: Vec<ActivityRow>,
    pub total: i64,
    /// For the Staff box.
    pub staff: Vec<ActivityStaff>,
}

/// The WHERE for a question, and its values.
fn filter(q: &ActivityQuery) -> (String, Vec<Value>) {
    let mut sql = String::from("1 = 1");
    let mut values: Vec<Value> = Vec::new();
    let mut add = |part: &str, v: Value| {
        values.push(v);
        sql.push_str(" AND ");
        sql.push_str(&part.replace('?', &format!("?{}", values.len())));
    };
    if let Some(from) = q.from_ms {
        add("a.at >= ?", from.into());
    }
    if let Some(to) = q.to_ms {
        add("a.at < ?", to.into());
    }
    if let Some(id) = q.user_id {
        add("a.user_id = ?", id.into());
    }
    // Every typed word, in any order.
    for word in q.find.split_whitespace().take(8) {
        let word = word
            .replace('\\', "\\\\")
            .replace('%', "\\%")
            .replace('_', "\\_");
        add(
            "(a.action || ' ' || a.detail || ' ' || a.username) LIKE ? ESCAPE '\\'",
            format!("%{word}%").into(),
        );
    }
    if let Some(work) = q.work {
        // Fixed names from the code, never what was typed.
        let names: Vec<String> = work.actions().iter().map(|a| format!("'{a}'")).collect();
        sql.push_str(&format!(" AND a.action IN ({})", names.join(", ")));
    }
    (sql, values)
}

fn rows(db: &Db, q: &ActivityQuery, offset: i64, limit: i64) -> AppResult<Vec<ActivityRow>> {
    let (which, mut values) = filter(q);
    values.push(limit.into());
    values.push(offset.max(0).into());
    let n = values.len();
    let conn = db.conn();
    let mut stmt = conn.prepare(&format!(
        "SELECT a.id, a.at, a.username, COALESCE(u.staff_name, ''), a.action, a.detail
           FROM activity a LEFT JOIN users u ON u.id = a.user_id
          WHERE {which} ORDER BY a.at DESC, a.id DESC LIMIT ?{} OFFSET ?{n}",
        n - 1
    ))?;
    let items = stmt
        .query_map(params_from_iter(values), |r| {
            let action: String = r.get(4)?;
            Ok(ActivityRow {
                id: r.get(0)?,
                at: r.get(1)?,
                username: r.get(2)?,
                staff_name: r.get(3)?,
                work: work_of(&action),
                action,
                detail: r.get(5)?,
            })
        })?
        .collect::<Result<_, _>>()?;
    Ok(items)
}

/// One page, the latest first, and how many lines there are in all.
pub fn page(db: &Db, q: &ActivityQuery, offset: i64, limit: i64) -> AppResult<ActivityPage> {
    let items = rows(db, q, offset, limit.clamp(1, MAX_PAGE))?;
    let (which, values) = filter(q);
    let conn = db.conn();
    let total = conn.query_row(
        &format!("SELECT COUNT(*) FROM activity a WHERE {which}"),
        params_from_iter(values),
        |r| r.get(0),
    )?;
    let staff = conn
        .prepare(
            "SELECT id, username, active FROM users ORDER BY active DESC, username COLLATE NOCASE",
        )?
        .query_map([], |r| {
            Ok(ActivityStaff {
                id: r.get(0)?,
                username: r.get(1)?,
                active: r.get(2)?,
            })
        })?
        .collect::<Result<_, _>>()?;
    Ok(ActivityPage {
        items,
        total,
        staff,
    })
}

/// A line older than its window, or written without one: what changed in stock and prices within this long before it.
const SAME_MOMENT_MS: i64 = 2_000;

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct ActivityMore {
    /// Every box before and after, and the items. None: the line was written without them.
    pub sheet: Option<Sheet>,
    /// Without a sheet: the stock and price changes saved at the same moment by the same staff.
    pub around: Vec<String>,
}

/// What clicking one line shows.
pub fn one(db: &Db, id: i64) -> AppResult<ActivityMore> {
    let conn = db.conn();
    let (at, username, action, sheet): (i64, String, String, String) = conn
        .query_row(
            "SELECT at, username, action, sheet FROM activity WHERE id = ?1",
            [id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
        )
        .optional()?
        .ok_or_else(|| AppError::not_found("That activity is no longer in the log."))?;
    let sheet: Option<Sheet> = serde_json::from_str(&sheet).ok();
    let mut around = Vec::new();
    let moves_things = matches!(
        work_of(&action),
        Some(Work::Selling | Work::Deliveries | Work::Items | Work::Stock)
    );
    if sheet.is_none() && moves_things {
        let mut stmt = conn.prepare(
            "SELECT p.sku || ' ' || p.name, m.delta, m.reason, p.unit FROM stock_moves m JOIN products p ON p.id = m.product_id
              WHERE m.created_at BETWEEN ?1 AND ?2 AND m.encoder IN ('', ?3) ORDER BY m.id LIMIT 100",
        )?;
        let moves = stmt.query_map(params![at - SAME_MOMENT_MS, at, username], |r| {
            let delta: f64 = r.get(1)?;
            Ok(format!(
                "{} · Stock on Hand {}{} {} ({})",
                r.get::<_, String>(0)?,
                if delta > 0.0 { "+" } else { "" },
                cell(r.get_ref(1)?, false),
                r.get::<_, String>(3)?,
                kind_label(&r.get::<_, String>(2)?)
            ))
        })?;
        for m in moves {
            around.push(m?);
        }
        let mut stmt = conn.prepare(
            "SELECT p.sku || ' ' || p.name, CASE c.field WHEN 'cash' THEN 'Cash Price' WHEN 'cost' THEN 'Unit Price'
                    WHEN 'credit' THEN 'Credit' WHEN 'price_a' THEN 'Price A' ELSE 'Price B' END, c.old_cents, c.new_cents
               FROM price_changes c JOIN products p ON p.id = c.product_id
              WHERE c.changed_at BETWEEN ?1 AND ?2 AND c.changed_by IN ('', ?3) ORDER BY c.id LIMIT 100",
        )?;
        let prices = stmt.query_map(params![at - SAME_MOMENT_MS, at, username], |r| {
            let old = cell(r.get_ref(2)?, true);
            Ok(format!(
                "{} · {} {} → {}",
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                if old.is_empty() { "(blank)" } else { &old },
                cell(r.get_ref(3)?, true)
            ))
        })?;
        for p in prices {
            around.push(p?);
        }
    }
    Ok(ActivityMore { sheet, around })
}

/// Every line asked for, as CSV, in the computer's time zone.
pub fn csv(db: &Db, q: &ActivityQuery, tz_offset_min: i32) -> AppResult<String> {
    let mut out = String::from("Date,Time,Username,Staff Name,Activity,Details\n");
    for r in rows(db, q, 0, i64::MAX)? {
        let (date, time) = local_date_time(r.at, tz_offset_min);
        let cells = [&r.username, &r.staff_name, &r.action, &r.detail].map(|c| csv_text(c));
        out.push_str(&format!("{date},{time},{}\n", cells.join(",")));
    }
    Ok(out)
}

pub fn file_name(label: &str) -> AppResult<String> {
    if label.is_empty()
        || label.len() > 17
        || !label
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
    {
        return Err(AppError::invalid("Pick the dates to export."));
    }
    Ok(format!("activity-log-{label}.csv"))
}

/// What a change is about, to look at before and after it.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Thing {
    Item(i64),
    /// An item's own terms price: the item and its days.
    Terms(i64, i64),
    Party(Party, i64),
    Staff(i64),
    /// A Setup list entry (Stante Location, Bank, Expense Description).
    Entry(i64),
    Sale(i64),
    SaleLine(i64),
    Purchase(i64),
    PurchaseLine(i64),
    SalesReturn(i64),
    SalesReturnLine(i64),
    PurchaseReturn(i64),
    PurchaseReturnLine(i64),
    Transfer(i64),
    TransferLine(i64),
    Adjustment(i64),
    Payment(i64),
    /// One invoice paid by a payment.
    PaidLine(i64),
    Expense(i64),
    /// An item's closing line in the Stock on Hand check.
    StockCheck(i64),
}

/// Which way a transfer's item goes: Edit can move it to the other box (Qty In / Qty Out).
const TRANSFER_WAY: &str = "CASE i.direction WHEN '' THEN t.direction ELSE i.direction END";
const TRANSFER_NO: &str = "CASE t.direction WHEN 'in' THEN 'DLR' ELSE 'STK' END || t.id";

impl Thing {
    /// The first column is its title; the others are its boxes, named by the screen's word. `₱` in front = centavos.
    fn sql(self) -> (String, Vec<i64>) {
        match self {
            Self::Item(id) => (
                "SELECT sku || ' ' || name, sku AS 'Stock Code', name AS 'Description', category AS 'Category',
                        unit AS 'Um', price_cents AS '₱Cash Price', cost_cents AS '₱Unit Price',
                        credit_cents AS '₱Credit', price_a_cents AS '₱Price A', price_b_cents AS '₱Price B',
                        CASE WHEN stock_counted = 1 THEN stock ELSE 'NaN' END AS 'Stock on Hand',
                        CASE WHEN reorder_set = 1 THEN reorder_level ELSE 'NaN' END AS 'Warn when stock is at or below', location AS 'Stante Location'
                   FROM products WHERE id = ?1"
                    .into(),
                vec![id],
            ),
            Self::Terms(product, days) => (
                "SELECT p.sku || ' ' || p.name || ' · Terms ' || ?2 || ' Days', t.price_cents AS '₱Price'
                   FROM products p LEFT JOIN item_terms t ON t.product_id = p.id AND t.days = ?2 WHERE p.id = ?1"
                    .into(),
                vec![product, days],
            ),
            Self::Party(party, id) => (
                format!(
                    "SELECT name, name AS 'Company', code AS 'Code', address AS 'Address', contact AS 'Contact no',
                            {} AS '₱Credit Limit' FROM {} WHERE id = ?1",
                    if party == Party::Customer { "credit_limit_cents" } else { "NULL" },
                    party.table()
                ),
                vec![id],
            ),
            Self::Staff(id) => (
                "SELECT username, username AS 'Username', staff_name AS 'Staff Name', level AS 'Level'
                   FROM users WHERE id = ?1"
                    .into(),
                vec![id],
            ),
            Self::Entry(id) => (
                "SELECT name, name AS 'Name', number AS 'Number' FROM setup_lists WHERE id = ?1".into(),
                vec![id],
            ),
            Self::Sale(id) => (
                "SELECT CASE inv_ref WHEN '' THEN 'Slip ' || receipt_no ELSE 'INV REF NO ' || inv_ref END, inv_ref AS 'INV REF NO', customer AS 'Customer',
                        date(created_at / 1000, 'unixepoch', 'localtime') AS 'Date', inv_type AS 'INV TYPE', terms AS 'Terms', po_number AS 'P.O.',
                        address AS 'Address', agent AS 'Sales Agent', payment_method AS 'Mode of Payment',
                        reference AS 'REF NO', discount_cents AS '₱Discount', total_cents AS '₱Total'
                   FROM sales WHERE id = ?1"
                    .into(),
                vec![id],
            ),
            Self::SaleLine(id) => (
                "SELECT 'INV REF NO ' || s.inv_ref || ' · ' || i.name, i.qty AS 'Qty', i.price_cents AS '₱Price',
                        i.discount_cents AS '₱Discount', i.line_total_cents AS '₱Amount',
                        s.customer AS 'Customer', s.total_cents AS '₱Invoice Total'
                   FROM sale_items i JOIN sales s ON s.id = i.sale_id WHERE i.id = ?1"
                    .into(),
                vec![id],
            ),
            Self::Purchase(id) => (
                "SELECT 'INV REF NO ' || inv_ref, supplier AS 'Supplier', date(purchased_at / 1000, 'unixepoch', 'localtime') AS 'Date',
                        inv_type AS 'INV TYPE', terms_days AS 'Terms (days)', total_cents AS '₱Total'
                   FROM purchases WHERE id = ?1"
                    .into(),
                vec![id],
            ),
            Self::PurchaseLine(id) => (
                "SELECT 'INV REF NO ' || p.inv_ref || ' · ' || i.name, i.qty AS 'Qty',
                        i.unit_cost_cents AS '₱Cost Price', i.freight_cents AS '₱Freight', i.amount_cents AS '₱Amount',
                        p.supplier AS 'Supplier', p.total_cents AS '₱Delivery Total'
                   FROM purchase_items i JOIN purchases p ON p.id = i.purchase_id WHERE i.id = ?1"
                    .into(),
                vec![id],
            ),
            Self::SalesReturn(id) => (
                "SELECT 'SRT' || r.id || ' · INV REF NO ' || s.inv_ref || ' · ' || s.customer, date(r.at / 1000, 'unixepoch', 'localtime') AS 'Date',
                        r.reason AS 'Reason', r.total_cents AS '₱Total'
                   FROM sales_returns r JOIN sales s ON s.id = r.sale_id WHERE r.id = ?1"
                    .into(),
                vec![id],
            ),
            Self::PurchaseReturn(id) => (
                "SELECT 'PRT' || r.id || ' · INV REF NO ' || p.inv_ref || ' · ' || p.supplier, date(r.at / 1000, 'unixepoch', 'localtime') AS 'Date',
                        r.reason AS 'Reason', r.total_cents AS '₱Total'
                   FROM purchase_returns r JOIN purchases p ON p.id = r.purchase_id WHERE r.id = ?1"
                    .into(),
                vec![id],
            ),
            Self::SalesReturnLine(id) => (return_line("sales_return_items", "SRT"), vec![id]),
            Self::PurchaseReturnLine(id) => (return_line("purchase_return_items", "PRT"), vec![id]),
            Self::Transfer(id) => (
                format!(
                    "SELECT {TRANSFER_NO}, date(t.at / 1000, 'unixepoch', 'localtime') AS 'Date', t.inv_ref AS 'INV REF NO', t.reason AS 'Reason',
                            t.supplier AS 'Supplier' FROM stock_transfers t WHERE t.id = ?1"
                ),
                vec![id],
            ),
            Self::TransferLine(id) => (
                format!(
                    "SELECT {TRANSFER_NO} || ' · ' || i.name, i.sku AS 'Code', i.name AS 'Description', i.unit AS 'Um',
                            CASE {TRANSFER_WAY} WHEN 'in' THEN i.qty ELSE 0 END AS 'Qty In',
                            CASE {TRANSFER_WAY} WHEN 'out' THEN i.qty ELSE 0 END AS 'Qty Out', i.note AS 'Note'
                       FROM stock_transfer_items i JOIN stock_transfers t ON t.id = i.transfer_id WHERE i.id = ?1"
                ),
                vec![id],
            ),
            Self::Adjustment(id) => (
                "SELECT party_name || ' · ' || ref_no, ref_no AS 'INV NO', date(at / 1000, 'unixepoch', 'localtime') AS 'Date',
                        CASE kind WHEN 'plus' THEN 'Add' ELSE 'Less' END AS 'Kind', amount_cents AS '₱Amount',
                        description AS 'Description' FROM adjustments WHERE id = ?1"
                    .into(),
                vec![id],
            ),
            Self::Payment(id) => (
                "SELECT party_name, date(paid_at / 1000, 'unixepoch', 'localtime') AS 'Date', amount_cents AS '₱Amount', mode AS 'Mode',
                        bank AS 'Bank', check_no AS 'Check No', date(check_date / 1000, 'unixepoch', 'localtime') AS 'Check Date', or_no AS 'O.R. No'
                   FROM payments WHERE id = ?1"
                    .into(),
                vec![id],
            ),
            Self::PaidLine(id) => (
                "SELECT p.party_name || ' · INV REF NO ' || COALESCE(s.inv_ref, d.inv_ref, ''), date(p.paid_at / 1000, 'unixepoch', 'localtime') AS 'Date',
                        l.amount_cents AS '₱Amount', p.mode AS 'Mode', p.bank AS 'Bank', p.check_no AS 'Check No',
                        p.or_no AS 'O.R. No'
                   FROM payment_lines l JOIN payments p ON p.id = l.payment_id
                   LEFT JOIN sales s ON s.id = l.sale_id LEFT JOIN purchases d ON d.id = l.purchase_id
                  WHERE l.id = ?1"
                    .into(),
                vec![id],
            ),
            Self::Expense(id) => (
                "SELECT category, date(spent_at / 1000, 'unixepoch', 'localtime') AS 'Date', amount_cents AS '₱Amount', cash_return_cents AS '₱Cash Return',
                        ref_no AS 'REF NO', received_by AS 'Received by', note AS 'Particulars'
                   FROM expenses WHERE id = ?1"
                    .into(),
                vec![id],
            ),
            Self::StockCheck(id) => (
                "SELECT p.sku || ' ' || p.name, p.stock AS 'Stock on Hand'
                   FROM stock_moves m JOIN products p ON p.id = m.product_id WHERE m.id = ?1"
                    .into(),
                vec![id],
            ),
        }
    }

    /// The items it has, as one text each: (SQL, id).
    fn lines_sql(self) -> Option<(&'static str, i64)> {
        Some(match self {
            Self::Sale(id) => ("SELECT name, qty, unit, price_cents, line_total_cents FROM sale_items WHERE sale_id = ?1 ORDER BY id", id),
            Self::Purchase(id) => ("SELECT name, qty, unit, unit_cost_cents, amount_cents FROM purchase_items WHERE purchase_id = ?1 ORDER BY id", id),
            Self::SalesReturn(id) => ("SELECT name, qty, unit, price_cents, amount_cents FROM sales_return_items WHERE return_id = ?1 ORDER BY id", id),
            Self::PurchaseReturn(id) => ("SELECT name, qty, unit, price_cents, amount_cents FROM purchase_return_items WHERE return_id = ?1 ORDER BY id", id),
            Self::Transfer(id) => (
                "SELECT i.name || CASE WHEN i.direction IN ('', t.direction) THEN '' WHEN i.direction = 'in' THEN ' · Qty In' ELSE ' · Qty Out' END,
                        i.qty, i.unit, NULL, NULL
                   FROM stock_transfer_items i JOIN stock_transfers t ON t.id = i.transfer_id WHERE i.transfer_id = ?1 ORDER BY i.id",
                id,
            ),
            Self::Payment(id) => (
                "SELECT 'INV REF NO ' || COALESCE(s.inv_ref, d.inv_ref, ''), NULL, '', NULL, l.amount_cents
                   FROM payment_lines l LEFT JOIN sales s ON s.id = l.sale_id LEFT JOIN purchases d ON d.id = l.purchase_id
                  WHERE l.payment_id = ?1 ORDER BY l.id",
                id,
            ),
            _ => return None,
        })
    }
}

/// "SAMPLE CEMENT · 2 bag × ₱265.00 = ₱530.00"
fn line_text(r: &rusqlite::Row<'_>) -> rusqlite::Result<String> {
    let name: String = r.get(0)?;
    let qty = cell(r.get_ref(1)?, false);
    let unit: String = r.get(2)?;
    let money = |i: usize| -> rusqlite::Result<Option<String>> {
        Ok(r.get::<_, Option<i64>>(i)?
            .map(|c| format!("₱{}", pesos(c))))
    };
    Ok(match (money(3)?, money(4)?) {
        (Some(price), Some(amount)) => format!("{name} · {qty} {unit} × {price} = {amount}"),
        (None, Some(amount)) => format!("{name} · {amount}"),
        _ => format!("{name} · {qty} {unit}"),
    })
}

fn return_line(table: &str, prefix: &str) -> String {
    format!(
        "SELECT '{prefix}' || return_id || ' · ' || name, qty AS 'Qty', price_cents AS '₱Price',
                amount_cents AS '₱Amount' FROM {table} WHERE id = ?1"
    )
}

fn cell(v: ValueRef<'_>, money: bool) -> String {
    match v {
        ValueRef::Integer(0) if money => String::new(),
        ValueRef::Integer(n) if money => format!("₱{}", pesos(n)),
        ValueRef::Integer(n) => n.to_string(),
        ValueRef::Real(f) => ((f * 1000.0).round() / 1000.0).to_string(),
        ValueRef::Text(t) => String::from_utf8_lossy(t).trim().to_string(),
        ValueRef::Null | ValueRef::Blob(_) => String::new(),
    }
}

fn read(db: &Db, thing: Thing) -> AppResult<Option<Look>> {
    let (sql, ids) = thing.sql();
    let conn = db.conn();
    let lines = match thing.lines_sql() {
        Some((sql, id)) => conn
            .prepare(sql)?
            .query_map([id], line_text)?
            .collect::<Result<_, _>>()?,
        None => Vec::new(),
    };
    let mut stmt = conn.prepare(&sql)?;
    let labels: Vec<String> = stmt.column_names().map(str::to_string).collect();
    Ok(stmt
        .query_row(params_from_iter(ids), |r| {
            let mut look = Look {
                title: cell(r.get_ref(0)?, false),
                fields: Vec::new(),
                lines,
            };
            for (i, label) in labels.iter().enumerate().skip(1) {
                let name = label.trim_start_matches('₱');
                look.fields
                    .push((name.to_string(), cell(r.get_ref(i)?, name != label)));
            }
            Ok(look)
        })
        .optional()?)
}

/// How it looks now. Never stops the work it is for: gone or unreadable = an empty look (the log file says why).
pub fn look(db: &Db, thing: Thing) -> Look {
    read(db, thing)
        .unwrap_or_else(|e| {
            log::warn!("activity: could not read {thing:?}: {e}");
            None
        })
        .unwrap_or_default()
}

/// What is different now in each of these, one text each (a posted count or price list).
pub fn looks_changed(db: &Db, before: &[(Thing, Look)]) -> Vec<String> {
    before
        .iter()
        .filter_map(|(thing, was)| was.changes(&look(db, *thing)))
        .collect()
}

/// The last customer added. A sale can add the customer typed on it: a higher number afterwards says so.
pub fn newest_customer(db: &Db) -> i64 {
    db.conn()
        .query_row("SELECT COALESCE(MAX(id), 0) FROM customers", [], |r| {
            r.get(0)
        })
        .unwrap_or(0)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::products;
    use crate::db::users::{self, record};

    fn find(db: &Db, q: &ActivityQuery) -> Vec<String> {
        page(db, q, 0, 50)
            .unwrap()
            .items
            .into_iter()
            .map(|r| r.action)
            .collect()
    }

    #[test]
    fn pages_newest_first_by_staff_work_words_and_dates() {
        let db = Db::in_memory().unwrap();
        let boss = users::tests::admin(&db);
        record(
            &db.conn(),
            Some(&boss),
            "Item added",
            "N1 SAMPLE 100% NAILS",
        )
        .unwrap();
        record(&db.conn(), None, "Log on refused", "nobody").unwrap();
        record(&db.conn(), Some(&boss), "Customer added", "SAMPLE BUILDERS").unwrap();
        let all = ActivityQuery::default();
        assert_eq!(find(&db, &all)[0], "Customer added");
        let one = page(&db, &all, 1, 1).unwrap();
        assert_eq!(
            (one.items.len(), one.items[0].action.as_str()),
            (1, "Log on refused")
        );
        assert!(one.total >= 3);
        assert_eq!(one.staff[0].username, "boss");

        let by = |f: &dyn Fn(&mut ActivityQuery)| {
            let mut q = ActivityQuery::default();
            f(&mut q);
            find(&db, &q)
        };
        assert_eq!(by(&|q| q.work = Some(Work::Items)), ["Item added"]);
        assert_eq!(by(&|q| q.find = "nails 100%".into()), ["Item added"]);
        assert!(!by(&|q| q.user_id = Some(boss.id)).contains(&"Log on refused".to_string()));
        assert!(by(&|q| q.to_ms = Some(1)).is_empty());
        let text = csv(&db, &all, 480).unwrap();
        assert!(text.starts_with("Date,Time,Username,Staff Name,Activity,Details\n"));
        assert!(text.contains("boss,Sample boss,Customer added,SAMPLE BUILDERS"));
    }

    #[test]
    fn an_items_change_says_old_and_new() {
        let db = Db::in_memory().unwrap();
        let item = products::save(&db, &products::tests::cement()).unwrap();
        let before = look(&db, Thing::Item(item.id));
        assert!(before.title.contains(&item.name));
        db.conn()
            .execute(
                "UPDATE products SET price_cents = 30000, location = 'B2' WHERE id = ?1",
                [item.id],
            )
            .unwrap();
        let said = before.changes(&look(&db, Thing::Item(item.id))).unwrap();
        assert!(said.contains("→ ₱300.00"), "{said}");
        assert!(said.contains("Stante Location"), "{said}");
        assert!(!said.contains("Description"), "{said}");
    }

    #[test]
    fn a_line_opens_every_box_and_an_old_line_what_happened_then() {
        let db = Db::in_memory().unwrap();
        let boss = users::tests::admin(&db);
        let item = products::save(&db, &products::tests::cement()).unwrap();
        let before = look(&db, Thing::Item(item.id));
        db.conn()
            .execute(
                "UPDATE products SET price_cents = 30000 WHERE id = ?1",
                [item.id],
            )
            .unwrap();
        let said = before.changed(&look(&db, Thing::Item(item.id))).unwrap();
        users::record_said(&db.conn(), Some(&boss), "Item changed", &said).unwrap();
        record(&db.conn(), Some(&boss), "Item saved", "SAMPLE").unwrap();
        record(&db.conn(), Some(&boss), "Password changed", "ana").unwrap();
        let ids: Vec<i64> = page(&db, &ActivityQuery::default(), 0, 3)
            .unwrap()
            .items
            .iter()
            .map(|r| r.id)
            .collect();
        let new = one(&db, ids[2]).unwrap();
        assert!(new.around.is_empty());
        let sheet = new.sheet.unwrap();
        let cash = sheet
            .fields
            .iter()
            .find(|f| f.label == "Cash Price")
            .unwrap();
        assert_eq!(cash.new.as_deref(), Some("₱300.00"));
        assert_ne!(cash.old, cash.new);
        let old = one(&db, ids[1]).unwrap();
        assert!(old.sheet.is_none());
        assert!(
            old.around.iter().any(|l| l.contains("Stock on Hand +")),
            "{:?}",
            old.around
        );
        assert!(one(&db, ids[0]).unwrap().around.is_empty());
        assert!(one(&db, 999).is_err());
    }

    /// Every kind of thing can be read with the database as it is now (a wrong column would only show in the log file).
    #[test]
    fn every_look_reads_the_tables() {
        let db = Db::in_memory().unwrap();
        for thing in [
            Thing::Item(1),
            Thing::Terms(1, 45),
            Thing::Party(Party::Customer, 1),
            Thing::Party(Party::Supplier, 1),
            Thing::Staff(1),
            Thing::Entry(1),
            Thing::Sale(1),
            Thing::SaleLine(1),
            Thing::Purchase(1),
            Thing::PurchaseLine(1),
            Thing::SalesReturn(1),
            Thing::SalesReturnLine(1),
            Thing::PurchaseReturn(1),
            Thing::PurchaseReturnLine(1),
            Thing::Transfer(1),
            Thing::TransferLine(1),
            Thing::Adjustment(1),
            Thing::Payment(1),
            Thing::PaidLine(1),
            Thing::Expense(1),
            Thing::StockCheck(1),
        ] {
            read(&db, thing).unwrap_or_else(|e| panic!("{thing:?}: {e}"));
            if let Some((sql, _)) = thing.lines_sql() {
                db.conn().prepare(sql).unwrap();
            }
        }
    }
}
