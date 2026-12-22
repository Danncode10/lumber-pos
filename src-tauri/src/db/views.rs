//! Monitoring → the View screens (their vhsale1, vhsale7, vstktrns, vsreturn, vpreturn, expdsc, vsdue1, vspdunpd,
//! vppdunpd, hcpntry, hspntry). Each is one [`Spec`]: a SELECT over our tables, its columns, its orders and its
//! totals. One engine pages them (newest first, a page at a time), sums the totals in SQL over every row of the
//! range, and writes the CSV (RULES §10: never a whole table to the screen).
//!
//! A spec's `base` names its columns: `at` (the date the From / To range is on), `link` (a sale id for its slip, or
//! NULL), `fk` (what Select Description / Customer / Supplier filters on, as text), then `c0`, `c1`, … in column order,
//! plus any extra columns its totals sum.

use super::Db;
use crate::domain::money::Cents;
use crate::domain::report::{csv_money, csv_qty, csv_text, local_date_time};
use crate::error::{AppError, AppResult};
use rusqlite::Connection;
use rusqlite::types::ValueRef;
use serde::{Deserialize, Serialize};

const MAX_PAGE: i64 = 500;
const DAY_MS: i64 = 86_400_000;
/// History screens look back years; the rest stay within one.
const MAX_DAYS: i64 = 3_700;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum ViewKind {
    SupplierPurchases,
    SalesPerItem,
    Transfers,
    SalesReturns,
    PurchaseReturns,
    ExpenseByDescription,
    SupplierDue,
    SupplierChecks,
    PaidCustomer,
    UnpaidCustomer,
    PaidSupplier,
    UnpaidSupplier,
    HistoryCustomer,
    HistoryCustomerItems,
    HistorySupplier,
    HistorySupplierItems,
    /// Report → Print Daily Expense (their Expense Header): `link` is the expense.
    DailyExpense,
    /// Report → Collected Cheque, by Date Issue / Check Date / Due Date.
    ChecksByIssue,
    ChecksByCheckDate,
    ChecksByDueDate,
    /// Utility → View Deleted Items: sale lines deleted (Edit Delete Sales Entry), from their stock lines.
    DeletedSales,
    /// Utility → View Deleted Items: the items hidden (deleted) from the lists. No dates.
    DeletedItems,
}

impl ViewKind {
    /// Whether From / To apply. View Deleted Items' item list has no dates.
    pub fn dated(self) -> bool {
        !matches!(self, ViewKind::DeletedItems)
    }
}

/// Display (by date), Display by Description, Display by Refno.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub enum Sort {
    #[default]
    Date,
    Description,
    Ref,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum ColKind {
    Date,
    Text,
    Cents,
    Qty,
    Int,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ViewQuery {
    pub kind: ViewKind,
    pub from_ms: i64,
    pub to_ms: i64,
    #[serde(default)]
    pub sort: Sort,
    /// What Select Description / Customer / Supplier picked (None = all).
    #[serde(default)]
    pub filter: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Column {
    pub label: &'static str,
    pub kind: ColKind,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(untagged)]
pub enum Cell {
    Null,
    Int(i64),
    Real(f64),
    Text(String),
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ViewRow {
    /// The sale this line is from (its slip opens on a click), if any.
    pub link: Option<i64>,
    pub cells: Vec<Cell>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Total {
    pub label: &'static str,
    pub kind: ColKind,
    pub value: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ViewPage {
    pub columns: Vec<Column>,
    pub rows: Vec<ViewRow>,
    pub total_rows: i64,
    pub totals: Vec<Total>,
    /// Whether From / To apply (the screen hides them when not).
    pub dated: bool,
}

struct Spec {
    slug: &'static str,
    columns: &'static [(&'static str, ColKind)],
    base: &'static str,
    by_date: &'static str,
    by_desc: &'static str,
    by_ref: &'static str,
    totals: &'static [(&'static str, ColKind, &'static str)],
}

use ColKind::{Cents as C, Date as D, Int as I, Qty as Q, Text as T};

/// A CHARGE invoice's balance: total less payments and returns.
const SALE_PAID: &str =
    "COALESCE((SELECT SUM(amount_cents) FROM payment_lines WHERE sale_id = s.id), 0)
    + COALESCE((SELECT SUM(total_cents) FROM sales_returns WHERE sale_id = s.id), 0)";
const PURCHASE_PAID: &str =
    "COALESCE((SELECT SUM(amount_cents) FROM payment_lines WHERE purchase_id = p.id), 0)
    + COALESCE((SELECT SUM(total_cents) FROM purchase_returns WHERE purchase_id = p.id), 0)";

fn spec(kind: ViewKind) -> Spec {
    match kind {
        ViewKind::SupplierPurchases => Spec {
            slug: "supplier-deliveries",
            columns: &[("Trandate", D), ("Inv. no", T), ("Description", T), ("Um", T), ("Qty", Q), ("Unit Cost", C), ("Amount", C), ("INV TYPE", T), ("Terms", I), ("Supplier", T), ("Due Date", D)],
            base: "SELECT p.purchased_at AS at, NULL AS link, CAST(p.supplier_id AS TEXT) AS fk, p.purchased_at AS c0,
                          p.inv_ref AS c1, i.name AS c2, i.unit AS c3, i.qty AS c4, i.unit_cost_cents AS c5,
                          i.amount_cents AS c6, p.inv_type AS c7, p.terms_days AS c8, p.supplier AS c9, p.due_at AS c10,
                          p.id AS ord
                     FROM purchase_items i JOIN purchases p ON p.id = i.purchase_id",
            by_date: "at DESC, ord DESC, c2",
            by_desc: "c2 COLLATE NOCASE, at DESC",
            by_ref: "c1 COLLATE NOCASE, c2",
            totals: &[("Total Cash ===>", C, "SUM(CASE WHEN c7 = 'CASH' THEN c6 ELSE 0 END)"), ("Total Credit ===>", C, "SUM(CASE WHEN c7 = 'CHARGE' THEN c6 ELSE 0 END)")],
        },
        ViewKind::SalesPerItem => Spec {
            slug: "sales-per-item",
            columns: &[("Trandate", D), ("Inv. no", T), ("Customer", T), ("Description", T), ("Qty", Q), ("Unit Cost", C), ("S-Price", C), ("Cash", C), ("Credit", C), ("Profit", C)],
            base: "SELECT s.created_at AS at, s.id AS link, CAST(i.product_id AS TEXT) AS fk, s.created_at AS c0,
                          CASE WHEN s.inv_ref <> '' THEN s.inv_ref ELSE s.receipt_no END AS c1, s.customer AS c2,
                          i.name AS c3, i.qty AS c4, i.cost_cents AS c5, i.price_cents AS c6,
                          CASE WHEN s.payment_method = 'Charge' THEN 0 ELSE i.line_total_cents - i.sale_discount_cents END AS c7,
                          CASE WHEN s.payment_method = 'Charge' THEN i.line_total_cents - i.sale_discount_cents ELSE 0 END AS c8,
                          i.line_total_cents - i.sale_discount_cents - CAST(ROUND(i.cost_cents * i.qty) AS INTEGER) AS c9,
                          s.id AS ord
                     FROM sale_items i JOIN sales s ON s.id = i.sale_id",
            by_date: "at DESC, ord DESC, c3",
            by_desc: "c3 COLLATE NOCASE, at DESC",
            by_ref: "c1 COLLATE NOCASE, c3",
            totals: &[("Total Cash ===>", C, "SUM(c7)"), ("Total Credit ===>", C, "SUM(c8)"), ("Total Profit===>", C, "SUM(c9)"), ("Total Qty ===>", Q, "SUM(c4)")],
        },
        ViewKind::Transfers => Spec {
            slug: "stock-transfers",
            columns: &[("Trandate", D), ("Ref No", T), ("Description", T), ("Um", T), ("Qty Out", Q), ("Qty In", Q), ("INV TYPE", T), ("Inv. Ref", T), ("Supplier / Reason", T)],
            base: "SELECT t.at AS at, NULL AS link, '' AS fk, t.at AS c0,
                          CASE t.direction WHEN 'in' THEN 'DLR' ELSE 'STK' END || t.id AS c1, i.name AS c2, i.unit AS c3,
                          CASE WHEN CASE i.direction WHEN '' THEN t.direction ELSE i.direction END = 'out' THEN i.qty ELSE 0 END AS c4,
                          CASE WHEN CASE i.direction WHEN '' THEN t.direction ELSE i.direction END = 'in' THEN i.qty ELSE 0 END AS c5,
                          CASE t.direction WHEN 'in' THEN 'DELIVER' ELSE 'STK TRA' END AS c6, t.inv_ref AS c7,
                          CASE t.direction WHEN 'in' THEN t.supplier ELSE t.reason END AS c8, t.id AS ord
                     FROM stock_transfer_items i JOIN stock_transfers t ON t.id = i.transfer_id",
            by_date: "at DESC, ord DESC, c2",
            by_desc: "c2 COLLATE NOCASE, at DESC",
            by_ref: "ord DESC, c2",
            totals: &[("Total Qty Out ===>", Q, "SUM(c4)"), ("Total Qty In ===>", Q, "SUM(c5)")],
        },
        ViewKind::SalesReturns => Spec {
            slug: "sales-returns",
            columns: &[("Trandate", D), ("REF. NO", T), ("Inv. Ref. No.", T), ("Description", T), ("Um", T), ("Qty", Q), ("Price", C), ("Amount", C), ("Customer", T), ("Reason", T)],
            base: "SELECT r.at AS at, s.id AS link, '' AS fk, r.at AS c0, 'SRT' || r.id AS c1,
                          CASE WHEN s.inv_ref <> '' THEN s.inv_ref ELSE s.receipt_no END AS c2, i.name AS c3, i.unit AS c4,
                          i.qty AS c5, i.price_cents AS c6, i.amount_cents AS c7, s.customer AS c8, r.reason AS c9, r.id AS ord
                     FROM sales_return_items i JOIN sales_returns r ON r.id = i.return_id JOIN sales s ON s.id = r.sale_id",
            by_date: "at DESC, ord DESC, c3",
            by_desc: "c3 COLLATE NOCASE, at DESC",
            by_ref: "ord DESC, c3",
            totals: &[("Total ===>", C, "SUM(c7)")],
        },
        ViewKind::PurchaseReturns => Spec {
            slug: "purchase-returns",
            columns: &[("Trandate", D), ("REF. NO", T), ("Inv. Ref. No.", T), ("Description", T), ("Um", T), ("Qty", Q), ("Price", C), ("Amount", C), ("Supplier", T), ("Reason", T)],
            base: "SELECT r.at AS at, NULL AS link, '' AS fk, r.at AS c0, 'PRT' || r.id AS c1, p.inv_ref AS c2,
                          i.name AS c3, i.unit AS c4, i.qty AS c5, i.price_cents AS c6, i.amount_cents AS c7,
                          p.supplier AS c8, r.reason AS c9, r.id AS ord
                     FROM purchase_return_items i JOIN purchase_returns r ON r.id = i.return_id
                     JOIN purchases p ON p.id = r.purchase_id",
            by_date: "at DESC, ord DESC, c3",
            by_desc: "c3 COLLATE NOCASE, at DESC",
            by_ref: "ord DESC, c3",
            totals: &[("Total ===>", C, "SUM(c7)")],
        },
        ViewKind::ExpenseByDescription => Spec {
            slug: "expenses-by-description",
            columns: &[("Date", D), ("Ref. no.", T), ("Expense for", T), ("Particulars", T), ("Received by", T), ("M O P", T), ("Check no.", T), ("Amount", C)],
            base: "SELECT e.spent_at AS at, NULL AS link, e.category AS fk, e.spent_at AS c0, e.ref_no AS c1,
                          e.category AS c2, e.note AS c3, e.received_by AS c4, e.mode AS c5, e.check_no AS c6,
                          e.amount_cents AS c7, e.id AS ord
                     FROM expenses e
                    WHERE NOT EXISTS (SELECT 1 FROM expense_items x WHERE x.expense_id = e.id)",
            by_date: "at DESC, ord DESC",
            by_desc: "c2 COLLATE NOCASE, at DESC",
            by_ref: "c1 COLLATE NOCASE, at DESC",
            totals: &[("Total ===>", C, "SUM(c7)")],
        },
        ViewKind::SupplierDue => Spec {
            slug: "supplier-due-dates",
            columns: &[("Due Date", D), ("Trandate", D), ("Inv. no", T), ("Supplier", T), ("Amount", C), ("Paid", C), ("Balance", C)],
            base: "SELECT * FROM (
                     SELECT p.due_at AS at, NULL AS link, CAST(p.supplier_id AS TEXT) AS fk, p.due_at AS c0,
                            p.purchased_at AS c1, p.inv_ref AS c2, p.supplier AS c3, p.total_cents AS c4,
                            PAID AS c5, p.total_cents - PAID AS c6, p.id AS ord
                       FROM purchases p WHERE p.inv_type = 'CHARGE'
                   ) WHERE c6 > 0",
            by_date: "at, ord",
            by_desc: "c3 COLLATE NOCASE, at",
            by_ref: "c2 COLLATE NOCASE",
            totals: &[("Total Balance ===>", C, "SUM(c6)")],
        },
        ViewKind::SupplierChecks => Spec {
            slug: "supplier-checks",
            columns: &[("Check Date", D), ("Date Issue", D), ("Supplier", T), ("Inv. no", T), ("Amount", C), ("Check No.", T), ("Bank", T), ("OR No.", T)],
            base: "SELECT y.check_date AS at, NULL AS link, CAST(y.party_id AS TEXT) AS fk, y.check_date AS c0,
                          y.paid_at AS c1, y.party_name AS c2,
                          COALESCE((SELECT group_concat(p.inv_ref, ', ') FROM payment_lines l
                                      JOIN purchases p ON p.id = l.purchase_id WHERE l.payment_id = y.id), '') AS c3,
                          y.amount_cents AS c4, y.check_no AS c5, y.bank AS c6, y.or_no AS c7, y.id AS ord
                     FROM payments y WHERE y.party = 'supplier' AND y.mode = 'Check' AND y.check_date IS NOT NULL",
            by_date: "at, ord",
            by_desc: "c2 COLLATE NOCASE, at",
            by_ref: "c5 COLLATE NOCASE",
            totals: &[("Total ===>", C, "SUM(c4)")],
        },
        ViewKind::PaidCustomer | ViewKind::UnpaidCustomer => Spec {
            slug: if kind == ViewKind::PaidCustomer { "paid-invoices" } else { "unpaid-invoices" },
            columns: &[("Trandate", D), ("Invref", T), ("Company", T), ("Cramnt", C), ("Paid", C), ("Balance", C), ("Datedue", D), ("Terms", T)],
            base: if kind == ViewKind::PaidCustomer {
                "SELECT * FROM (SELECT s.created_at AS at, s.id AS link, CAST(s.customer_id AS TEXT) AS fk, s.created_at AS c0,
                          s.inv_ref AS c1, s.customer AS c2, s.total_cents AS c3, SPAID AS c4, s.total_cents - SPAID AS c5,
                          s.created_at + CAST(s.terms AS INTEGER) * 86400000 AS c6, s.terms AS c7, s.id AS ord
                     FROM sales s WHERE s.inv_type = 'CHARGE') WHERE c5 <= 0"
            } else {
                "SELECT * FROM (SELECT s.created_at AS at, s.id AS link, CAST(s.customer_id AS TEXT) AS fk, s.created_at AS c0,
                          s.inv_ref AS c1, s.customer AS c2, s.total_cents AS c3, SPAID AS c4, s.total_cents - SPAID AS c5,
                          s.created_at + CAST(s.terms AS INTEGER) * 86400000 AS c6, s.terms AS c7, s.id AS ord
                     FROM sales s WHERE s.inv_type = 'CHARGE') WHERE c5 > 0"
            },
            by_date: "at DESC, ord DESC",
            by_desc: "c2 COLLATE NOCASE, at DESC",
            by_ref: "c1 COLLATE NOCASE",
            totals: &[("Total Cramnt ===>", C, "SUM(c3)"), ("Total Balance ===>", C, "SUM(c5)")],
        },
        ViewKind::PaidSupplier | ViewKind::UnpaidSupplier => Spec {
            slug: if kind == ViewKind::PaidSupplier { "paid-deliveries" } else { "unpaid-deliveries" },
            columns: &[("Trandate", D), ("Invref", T), ("Company", T), ("Cramnt", C), ("Paid", C), ("Balance", C), ("Datedue", D), ("Terms", I)],
            base: if kind == ViewKind::PaidSupplier {
                "SELECT * FROM (SELECT p.purchased_at AS at, NULL AS link, CAST(p.supplier_id AS TEXT) AS fk,
                          p.purchased_at AS c0, p.inv_ref AS c1, p.supplier AS c2, p.total_cents AS c3, PAID AS c4,
                          p.total_cents - PAID AS c5, p.due_at AS c6, p.terms_days AS c7, p.id AS ord
                     FROM purchases p WHERE p.inv_type = 'CHARGE') WHERE c5 <= 0"
            } else {
                "SELECT * FROM (SELECT p.purchased_at AS at, NULL AS link, CAST(p.supplier_id AS TEXT) AS fk,
                          p.purchased_at AS c0, p.inv_ref AS c1, p.supplier AS c2, p.total_cents AS c3, PAID AS c4,
                          p.total_cents - PAID AS c5, p.due_at AS c6, p.terms_days AS c7, p.id AS ord
                     FROM purchases p WHERE p.inv_type = 'CHARGE') WHERE c5 > 0"
            },
            by_date: "at DESC, ord DESC",
            by_desc: "c2 COLLATE NOCASE, at DESC",
            by_ref: "c1 COLLATE NOCASE",
            totals: &[("Total Cramnt ===>", C, "SUM(c3)"), ("Total Balance ===>", C, "SUM(c5)")],
        },
        ViewKind::HistoryCustomer => Spec {
            slug: "customer-purchases",
            columns: &[("Trandate", D), ("Inv. no", T), ("Customer", T), ("INV TYPE", T), ("Terms", T), ("Amount", C)],
            base: "SELECT s.created_at AS at, s.id AS link, CAST(s.customer_id AS TEXT) AS fk, s.created_at AS c0,
                          CASE WHEN s.inv_ref <> '' THEN s.inv_ref ELSE s.receipt_no END AS c1, s.customer AS c2,
                          s.inv_type AS c3, s.terms AS c4, s.total_cents AS c5, s.id AS ord
                     FROM sales s WHERE s.customer_id IS NOT NULL",
            by_date: "at DESC, ord DESC",
            by_desc: "c2 COLLATE NOCASE, at DESC",
            by_ref: "c1 COLLATE NOCASE",
            totals: &[("Total ===>", C, "SUM(c5)")],
        },
        ViewKind::HistoryCustomerItems => Spec {
            slug: "customer-purchased-items",
            columns: &[("Trandate", D), ("Inv. no", T), ("Customer", T), ("Description", T), ("Um", T), ("Qty", Q), ("S-Price", C), ("Amount", C)],
            base: "SELECT s.created_at AS at, s.id AS link, CAST(s.customer_id AS TEXT) AS fk, s.created_at AS c0,
                          CASE WHEN s.inv_ref <> '' THEN s.inv_ref ELSE s.receipt_no END AS c1, s.customer AS c2,
                          i.name AS c3, i.unit AS c4, i.qty AS c5, i.price_cents AS c6,
                          i.line_total_cents - i.sale_discount_cents AS c7, s.id AS ord
                     FROM sale_items i JOIN sales s ON s.id = i.sale_id WHERE s.customer_id IS NOT NULL",
            by_date: "at DESC, ord DESC, c3",
            by_desc: "c3 COLLATE NOCASE, at DESC",
            by_ref: "c1 COLLATE NOCASE, c3",
            totals: &[("Total Qty ===>", Q, "SUM(c5)"), ("Total ===>", C, "SUM(c7)")],
        },
        ViewKind::HistorySupplier => Spec {
            slug: "supplier-purchases",
            columns: &[("Trandate", D), ("Inv. no", T), ("Supplier", T), ("INV TYPE", T), ("Terms", I), ("Amount", C)],
            base: "SELECT p.purchased_at AS at, NULL AS link, CAST(p.supplier_id AS TEXT) AS fk, p.purchased_at AS c0,
                          p.inv_ref AS c1, p.supplier AS c2, p.inv_type AS c3, p.terms_days AS c4, p.total_cents AS c5,
                          p.id AS ord
                     FROM purchases p",
            by_date: "at DESC, ord DESC",
            by_desc: "c2 COLLATE NOCASE, at DESC",
            by_ref: "c1 COLLATE NOCASE",
            totals: &[("Total ===>", C, "SUM(c5)")],
        },
        ViewKind::DeletedSales => Spec {
            slug: "deleted-sales",
            columns: &[("Date Deleted", D), ("Inv. no", T), ("Customer", T), ("Description", T), ("Qty", Q), ("Price", C), ("Amount", C)],
            base: "SELECT m.created_at AS at, NULL AS link, CAST(m.product_id AS TEXT) AS fk, m.created_at AS c0,
                          TRIM(REPLACE(REPLACE(SUBSTR(m.note, 12), ': item deleted', ''), ' deleted', '')) AS c1,
                          m.party AS c2, p.name AS c3, m.delta AS c4, m.price_cents AS c5,
                          CAST(ROUND(m.delta * m.price_cents) AS INTEGER) AS c6, m.id AS ord
                     FROM stock_moves m JOIN products p ON p.id = m.product_id
                    WHERE m.reason = 'sale_delete'
                       OR (m.reason = 'sale_edit' AND m.note LIKE 'INV REF NO %: item deleted')",
            by_date: "at DESC, ord DESC",
            by_desc: "c3 COLLATE NOCASE, at DESC",
            by_ref: "c1 COLLATE NOCASE, at DESC",
            totals: &[("Total Qty ===>", Q, "SUM(c4)"), ("Total Amount ===>", C, "SUM(c6)")],
        },
        ViewKind::DeletedItems => Spec {
            slug: "deleted-items",
            columns: &[("Code", T), ("Description", T), ("Um", T), ("Stante", T), ("Unit Price", C), ("Price", C), ("Qty", Q)],
            base: "SELECT p.updated_at AS at, NULL AS link, '' AS fk, p.sku AS c0, p.name AS c1, p.unit AS c2,
                          p.location AS c3, p.cost_cents AS c4, p.price_cents AS c5,
                          CASE WHEN p.stock_counted = 1 THEN p.stock END AS c6, p.id AS ord
                     FROM products p WHERE p.active = 0",
            by_date: "c1 COLLATE NOCASE, ord",
            by_desc: "c1 COLLATE NOCASE, ord",
            by_ref: "c0 COLLATE NOCASE, ord",
            totals: &[("Items ===>", I, "COUNT(*)")],
        },
        ViewKind::DailyExpense => Spec {
            slug: "daily-expense",
            columns: &[("Date", D), ("Ref. no.", T), ("Description Expense", T), ("Cash Out", C), ("Cash Return", C), ("Actual Exp", C), ("Name of Employee", T), ("Particulars", T)],
            base: "SELECT e.spent_at AS at, e.id AS link, e.category AS fk, e.spent_at AS c0, e.ref_no AS c1, e.category AS c2,
                          e.amount_cents AS c3, e.cash_return_cents AS c4, e.amount_cents - e.cash_return_cents AS c5,
                          e.received_by AS c6, e.note AS c7, e.id AS ord
                     FROM expenses e
                    WHERE NOT EXISTS (SELECT 1 FROM expense_items x WHERE x.expense_id = e.id)",
            by_date: "at DESC, ord DESC",
            by_desc: "c2 COLLATE NOCASE, at DESC",
            by_ref: "c1 COLLATE NOCASE, at DESC",
            totals: &[("Total Expense", C, "SUM(c5)")],
        },
        ViewKind::ChecksByIssue => Spec {
            slug: "checks-by-date-issue",
            columns: &[("Date", D), ("Customer", T), ("Inv no", T), ("Check Amount", C), ("Check No", T), ("Check Date", D), ("Bank Name", T), ("O.R. no", T), ("Due Date", D)],
            base: "SELECT p.paid_at AS at, s.id AS link, CAST(p.party_id AS TEXT) AS fk, p.paid_at AS c0, p.party_name AS c1,
                          s.inv_ref AS c2, l.amount_cents AS c3, p.check_no AS c4, p.check_date AS c5, p.bank AS c6,
                          p.or_no AS c7, s.created_at + CAST(s.terms AS INTEGER) * 86400000 AS c8, l.id AS ord
                     FROM payment_lines l JOIN payments p ON p.id = l.payment_id JOIN sales s ON s.id = l.sale_id
                    WHERE p.party = 'customer' AND p.mode = 'Check'",
            by_date: "at DESC, ord DESC",
            by_desc: "c1 COLLATE NOCASE, at DESC",
            by_ref: "c4 COLLATE NOCASE",
            totals: &[("Total Check Amount ===>", C, "SUM(c3)")],
        },
        ViewKind::ChecksByCheckDate => Spec {
            slug: "checks-by-check-date",
            columns: &[("Date", D), ("Customer", T), ("Inv no", T), ("Check Amount", C), ("Check No", T), ("Check Date", D), ("Bank Name", T), ("O.R. no", T), ("Due Date", D)],
            base: "SELECT p.check_date AS at, s.id AS link, CAST(p.party_id AS TEXT) AS fk, p.paid_at AS c0, p.party_name AS c1,
                          s.inv_ref AS c2, l.amount_cents AS c3, p.check_no AS c4, p.check_date AS c5, p.bank AS c6,
                          p.or_no AS c7, s.created_at + CAST(s.terms AS INTEGER) * 86400000 AS c8, l.id AS ord
                     FROM payment_lines l JOIN payments p ON p.id = l.payment_id JOIN sales s ON s.id = l.sale_id
                    WHERE p.party = 'customer' AND p.mode = 'Check'",
            by_date: "at DESC, ord DESC",
            by_desc: "c1 COLLATE NOCASE, at DESC",
            by_ref: "c4 COLLATE NOCASE",
            totals: &[("Total Check Amount ===>", C, "SUM(c3)")],
        },
        ViewKind::ChecksByDueDate => Spec {
            slug: "checks-by-due-date",
            columns: &[("Date", D), ("Customer", T), ("Inv no", T), ("Check Amount", C), ("Check No", T), ("Check Date", D), ("Bank Name", T), ("O.R. no", T), ("Due Date", D)],
            base: "SELECT s.created_at + CAST(s.terms AS INTEGER) * 86400000 AS at, s.id AS link, CAST(p.party_id AS TEXT) AS fk, p.paid_at AS c0, p.party_name AS c1,
                          s.inv_ref AS c2, l.amount_cents AS c3, p.check_no AS c4, p.check_date AS c5, p.bank AS c6,
                          p.or_no AS c7, s.created_at + CAST(s.terms AS INTEGER) * 86400000 AS c8, l.id AS ord
                     FROM payment_lines l JOIN payments p ON p.id = l.payment_id JOIN sales s ON s.id = l.sale_id
                    WHERE p.party = 'customer' AND p.mode = 'Check'",
            by_date: "at DESC, ord DESC",
            by_desc: "c1 COLLATE NOCASE, at DESC",
            by_ref: "c4 COLLATE NOCASE",
            totals: &[("Total Check Amount ===>", C, "SUM(c3)")],
        },
        ViewKind::HistorySupplierItems => Spec {
            slug: "supplier-purchased-items",
            columns: &[("Trandate", D), ("Inv. no", T), ("Supplier", T), ("Description", T), ("Um", T), ("Qty", Q), ("Unit Cost", C), ("Amount", C)],
            base: "SELECT p.purchased_at AS at, NULL AS link, CAST(p.supplier_id AS TEXT) AS fk, p.purchased_at AS c0,
                          p.inv_ref AS c1, p.supplier AS c2, i.name AS c3, i.unit AS c4, i.qty AS c5,
                          i.unit_cost_cents AS c6, i.amount_cents AS c7, p.id AS ord
                     FROM purchase_items i JOIN purchases p ON p.id = i.purchase_id",
            by_date: "at DESC, ord DESC, c3",
            by_desc: "c3 COLLATE NOCASE, at DESC",
            by_ref: "c1 COLLATE NOCASE, c3",
            totals: &[("Total Qty ===>", Q, "SUM(c5)"), ("Total ===>", C, "SUM(c7)")],
        },
    }
}

fn base_sql(s: &Spec) -> String {
    s.base
        .replace("SPAID", &format!("({SALE_PAID})"))
        .replace("PAID", &format!("({PURCHASE_PAID})"))
}

fn check(q: &ViewQuery) -> AppResult<()> {
    if q.from_ms < 0 || q.to_ms <= q.from_ms || q.to_ms - q.from_ms > MAX_DAYS * DAY_MS {
        return Err(AppError::invalid(
            "Check the dates: \"to\" must be on or after \"from\".",
        ));
    }
    if q.filter.as_ref().is_some_and(|f| f.chars().count() > 100) {
        return Err(AppError::invalid("That choice is too long."));
    }
    Ok(())
}

/// `FROM (base) WHERE range [AND filter]`, and its parameters.
fn scope(q: &ViewQuery, s: &Spec) -> (String, Vec<rusqlite::types::Value>) {
    // An undated view keeps ?1 / ?2 bound (so the filter stays ?3) but doesn't look at them.
    let range = if q.kind.dated() {
        "at >= ?1 AND at < ?2"
    } else {
        "?1 IS NOT NULL AND ?2 IS NOT NULL"
    };
    let mut sql = format!("FROM ({}) WHERE {range}", base_sql(s));
    let mut args = vec![q.from_ms.into(), q.to_ms.into()];
    if let Some(f) = q.filter.as_ref().filter(|f| !f.is_empty()) {
        sql.push_str(" AND fk = ?3 COLLATE NOCASE");
        args.push(f.clone().into());
    }
    (sql, args)
}

fn cell(v: ValueRef<'_>) -> Cell {
    match v {
        ValueRef::Null => Cell::Null,
        ValueRef::Integer(i) => Cell::Int(i),
        ValueRef::Real(f) => Cell::Real(f),
        ValueRef::Text(t) | ValueRef::Blob(t) => {
            Cell::Text(String::from_utf8_lossy(t).into_owned())
        }
    }
}

fn each_row(
    conn: &Connection,
    q: &ViewQuery,
    s: &Spec,
    limit: i64,
    offset: i64,
    mut each: impl FnMut(ViewRow),
) -> AppResult<()> {
    let (from, mut args) = scope(q, s);
    let cols: Vec<String> = (0..s.columns.len()).map(|i| format!("c{i}")).collect();
    let order = match q.sort {
        Sort::Date => s.by_date,
        Sort::Description => s.by_desc,
        Sort::Ref => s.by_ref,
    };
    let n = args.len();
    let sql = format!(
        "SELECT link, {} {from} ORDER BY {order} LIMIT ?{} OFFSET ?{}",
        cols.join(", "),
        n + 1,
        n + 2
    );
    args.push(limit.into());
    args.push(offset.into());
    let mut stmt = conn.prepare(&sql)?;
    let mut rows = stmt.query(rusqlite::params_from_iter(args))?;
    while let Some(r) = rows.next()? {
        each(ViewRow {
            link: r.get(0)?,
            cells: (1..=s.columns.len())
                .map(|i| r.get_ref(i).map(cell))
                .collect::<Result<_, _>>()?,
        });
    }
    Ok(())
}

/// One page of a view: rows `offset`.. (at most `limit`), with the count and totals of the whole range.
pub fn page(db: &Db, q: &ViewQuery, offset: i64, limit: i64) -> AppResult<ViewPage> {
    check(q)?;
    let s = spec(q.kind);
    let conn = db.conn();
    let (from, args) = scope(q, &s);
    let sums: Vec<String> = s
        .totals
        .iter()
        .map(|(_, _, e)| format!("COALESCE({e}, 0)"))
        .collect();
    let (total_rows, values) = conn.query_row(
        &format!("SELECT COUNT(*), {} {from}", sums.join(", ")),
        rusqlite::params_from_iter(args),
        |r| {
            let mut v = Vec::with_capacity(sums.len());
            for i in 0..sums.len() {
                v.push(match r.get_ref(i + 1)? {
                    ValueRef::Integer(n) => n as f64,
                    ValueRef::Real(f) => f,
                    _ => 0.0,
                });
            }
            Ok((r.get::<_, i64>(0)?, v))
        },
    )?;
    let mut rows = Vec::new();
    each_row(&conn, q, &s, limit.clamp(1, MAX_PAGE), offset.max(0), |r| {
        rows.push(r)
    })?;
    Ok(ViewPage {
        columns: s
            .columns
            .iter()
            .map(|(label, kind)| Column { label, kind: *kind })
            .collect(),
        rows,
        total_rows,
        dated: q.kind.dated(),
        totals: s
            .totals
            .iter()
            .zip(values)
            .map(|((label, kind, _), value)| Total {
                label,
                kind: *kind,
                value,
            })
            .collect(),
    })
}

/// The whole range as CSV (every row, the screen's order), dates in the computer's time zone.
pub fn csv(db: &Db, q: &ViewQuery, tz_offset_min: i32) -> AppResult<String> {
    check(q)?;
    let s = spec(q.kind);
    let conn = db.conn();
    let mut out = s
        .columns
        .iter()
        .map(|(l, _)| csv_text(l))
        .collect::<Vec<_>>()
        .join(",");
    out.push('\n');
    each_row(&conn, q, &s, i64::MAX, 0, |r| {
        let line: Vec<String> = r
            .cells
            .iter()
            .zip(s.columns)
            .map(|(c, (_, kind))| match (c, kind) {
                (Cell::Null, _) => String::new(),
                (Cell::Int(ms), ColKind::Date) => local_date_time(*ms, tz_offset_min).0,
                (Cell::Int(n), ColKind::Cents) => csv_money(*n as Cents),
                (Cell::Real(f), ColKind::Cents) => csv_money(f.round() as Cents),
                (Cell::Int(n), ColKind::Qty) => csv_qty(*n as f64),
                (Cell::Real(f), _) => csv_qty(*f),
                (Cell::Int(n), _) => n.to_string(),
                (Cell::Text(t), _) => csv_text(t),
            })
            .collect();
        out.push_str(&line.join(","));
        out.push('\n');
    })?;
    Ok(out)
}

/// One ranked item in the Shop Insights view (most profitable, fastest moving, or low margin).
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ItemRank {
    pub product_id: i64,
    pub sku: String,
    pub name: String,
    pub unit: String,
    pub qty: f64,
    pub invoices: i64,
    pub revenue_cents: Cents,
    pub cost_cents: Cents,
    pub profit_cents: Cents,
    pub margin_pct: f64,
    pub stock: Option<f64>,
    pub reorder_level: f64,
}

/// One frequently restocked item from supplier deliveries in the period.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RestockRank {
    pub product_id: i64,
    pub sku: String,
    pub name: String,
    pub unit: String,
    pub deliveries: i64,
    pub qty_received: f64,
    pub spend_cents: Cents,
    pub stock: Option<f64>,
    pub reorder_level: f64,
}

/// One top customer in the period (overall, or for the picked item).
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CustomerRank {
    pub customer: String,
    pub invoices: i64,
    pub qty: f64,
    pub revenue_cents: Cents,
    pub profit_cents: Cents,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InsightsSummary {
    pub revenue_cents: Cents,
    pub cost_cents: Cents,
    pub profit_cents: Cents,
    pub margin_pct: f64,
    pub qty_sold: f64,
    pub invoices_count: i64,
    pub unique_items_sold: i64,
    pub restock_deliveries: i64,
}

/// Analytics snapshot for Monitoring → View Sales Per Item (Insights tab), all aggregated in SQL.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ItemInsights {
    pub summary: InsightsSummary,
    pub most_profitable: Vec<ItemRank>,
    pub fastest_moving: Vec<ItemRank>,
    pub most_restocked: Vec<RestockRank>,
    pub top_customers: Vec<CustomerRank>,
    pub low_margin: Vec<ItemRank>,
}

#[allow(clippy::cast_precision_loss)]
fn pct(part: Cents, whole: Cents) -> f64 {
    if whole <= 0 {
        0.0
    } else {
        ((part as f64 / whole as f64) * 1000.0).round() / 10.0
    }
}

fn read_item_rank(r: &rusqlite::Row<'_>) -> rusqlite::Result<ItemRank> {
    let rev: Cents = r.get(6)?;
    let cost: Cents = r.get(7)?;
    let profit: Cents = r.get(8)?;
    let counted: i64 = r.get(10)?;
    let stock: f64 = r.get(9)?;
    Ok(ItemRank {
        product_id: r.get(0)?,
        sku: r.get(1)?,
        name: r.get(2)?,
        unit: r.get(3)?,
        qty: r.get(4)?,
        invoices: r.get(5)?,
        revenue_cents: rev,
        cost_cents: cost,
        profit_cents: profit,
        margin_pct: pct(profit, rev),
        stock: if counted != 0 { Some(stock) } else { None },
        reorder_level: r.get(11)?,
    })
}

/// Shop insights for a date range (and optional single product), computed directly in SQL.
pub fn item_insights(
    db: &Db,
    from_ms: i64,
    to_ms: i64,
    product_id: Option<i64>,
) -> AppResult<ItemInsights> {
    if to_ms < from_ms || (to_ms - from_ms) / DAY_MS > MAX_DAYS {
        return Err(AppError::invalid("Pick a valid date range."));
    }
    let conn = db.conn();
    let pid = product_id.unwrap_or(-1);

    let (rev, cost, profit, qty_sold, invoices_count, unique_items_sold): (
        Cents,
        Cents,
        Cents,
        f64,
        i64,
        i64,
    ) = conn.query_row(
        "SELECT COALESCE(SUM(i.line_total_cents - i.sale_discount_cents), 0),
                COALESCE(SUM(CAST(ROUND(i.cost_cents * i.qty) AS INTEGER)), 0),
                COALESCE(SUM(i.line_total_cents - i.sale_discount_cents - CAST(ROUND(i.cost_cents * i.qty) AS INTEGER)), 0),
                COALESCE(SUM(i.qty), 0),
                COUNT(DISTINCT s.id),
                COUNT(DISTINCT i.product_id)
           FROM sale_items i
           JOIN sales s ON s.id = i.sale_id
          WHERE s.created_at >= ?1 AND s.created_at < ?2
            AND (?3 = -1 OR i.product_id = ?3)",
        rusqlite::params![from_ms, to_ms, pid],
        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?)),
    )?;

    let restock_deliveries: i64 = conn.query_row(
        "SELECT COUNT(DISTINCT p.id)
           FROM purchase_items i
           JOIN purchases p ON p.id = i.purchase_id
          WHERE p.purchased_at >= ?1 AND p.purchased_at < ?2
            AND (?3 = -1 OR i.product_id = ?3)",
        rusqlite::params![from_ms, to_ms, pid],
        |r| r.get(0),
    )?;

    let item_sql = |order: &str, having: &str, limit: i64| {
        format!(
            "SELECT i.product_id,
                    COALESCE(pr.sku, i.sku),
                    COALESCE(pr.name, i.name),
                    COALESCE(pr.unit, i.unit),
                    COALESCE(SUM(i.qty), 0) AS qty,
                    COUNT(DISTINCT s.id) AS invoices,
                    COALESCE(SUM(i.line_total_cents - i.sale_discount_cents), 0) AS rev,
                    COALESCE(SUM(CAST(ROUND(i.cost_cents * i.qty) AS INTEGER)), 0) AS cost,
                    COALESCE(SUM(i.line_total_cents - i.sale_discount_cents - CAST(ROUND(i.cost_cents * i.qty) AS INTEGER)), 0) AS prof,
                    COALESCE(pr.stock, 0),
                    COALESCE(pr.stock_counted, 0),
                    CASE WHEN pr.reorder_set = 1 THEN pr.reorder_level ELSE 0 END
               FROM sale_items i
               JOIN sales s ON s.id = i.sale_id
          LEFT JOIN products pr ON pr.id = i.product_id
              WHERE s.created_at >= ?1 AND s.created_at < ?2
                AND (?3 = -1 OR i.product_id = ?3)
           GROUP BY i.product_id
             {having}
           ORDER BY {order}
              LIMIT {limit}"
        )
    };

    let most_profitable = conn
        .prepare(&item_sql("prof DESC, rev DESC", "", 10))?
        .query_map(rusqlite::params![from_ms, to_ms, pid], read_item_rank)?
        .collect::<Result<Vec<_>, _>>()?;

    let fastest_moving = conn
        .prepare(&item_sql("invoices DESC, qty DESC", "", 10))?
        .query_map(rusqlite::params![from_ms, to_ms, pid], read_item_rank)?
        .collect::<Result<Vec<_>, _>>()?;

    let low_margin = conn
        .prepare(&item_sql(
            "(CAST(prof AS REAL) / NULLIF(rev, 0)) ASC, rev DESC",
            "HAVING rev > 0 AND (prof <= 0 OR CAST(prof AS REAL) / rev < 0.08)",
            8,
        ))?
        .query_map(rusqlite::params![from_ms, to_ms, pid], read_item_rank)?
        .collect::<Result<Vec<_>, _>>()?;

    let most_restocked = conn
        .prepare(
            "SELECT i.product_id,
                    COALESCE(pr.sku, i.sku),
                    COALESCE(pr.name, i.name),
                    COALESCE(pr.unit, i.unit),
                    COUNT(DISTINCT p.id) AS deliveries,
                    COALESCE(SUM(i.qty), 0) AS qty,
                    COALESCE(SUM(i.amount_cents), 0) AS spend,
                    COALESCE(pr.stock, 0),
                    COALESCE(pr.stock_counted, 0),
                    CASE WHEN pr.reorder_set = 1 THEN pr.reorder_level ELSE 0 END
               FROM purchase_items i
               JOIN purchases p ON p.id = i.purchase_id
          LEFT JOIN products pr ON pr.id = i.product_id
              WHERE p.purchased_at >= ?1 AND p.purchased_at < ?2
                AND (?3 = -1 OR i.product_id = ?3)
           GROUP BY i.product_id
           ORDER BY deliveries DESC, qty DESC
              LIMIT 10",
        )?
        .query_map(rusqlite::params![from_ms, to_ms, pid], |r| {
            let counted: i64 = r.get(8)?;
            let stock: f64 = r.get(7)?;
            Ok(RestockRank {
                product_id: r.get(0)?,
                sku: r.get(1)?,
                name: r.get(2)?,
                unit: r.get(3)?,
                deliveries: r.get(4)?,
                qty_received: r.get(5)?,
                spend_cents: r.get(6)?,
                stock: if counted != 0 { Some(stock) } else { None },
                reorder_level: r.get(9)?,
            })
        })?
        .collect::<Result<Vec<_>, _>>()?;

    let top_customers = conn
        .prepare(
            "SELECT CASE WHEN TRIM(s.customer) = '' THEN 'Cash / Walk-in' ELSE s.customer END AS cust,
                    COUNT(DISTINCT s.id) AS invoices,
                    COALESCE(SUM(i.qty), 0) AS qty,
                    COALESCE(SUM(i.line_total_cents - i.sale_discount_cents), 0) AS rev,
                    COALESCE(SUM(i.line_total_cents - i.sale_discount_cents - CAST(ROUND(i.cost_cents * i.qty) AS INTEGER)), 0) AS prof
               FROM sale_items i
               JOIN sales s ON s.id = i.sale_id
              WHERE s.created_at >= ?1 AND s.created_at < ?2
                AND (?3 = -1 OR i.product_id = ?3)
           GROUP BY cust COLLATE NOCASE
           ORDER BY rev DESC
              LIMIT 8",
        )?
        .query_map(rusqlite::params![from_ms, to_ms, pid], |r| {
            Ok(CustomerRank {
                customer: r.get(0)?,
                invoices: r.get(1)?,
                qty: r.get(2)?,
                revenue_cents: r.get(3)?,
                profit_cents: r.get(4)?,
            })
        })?
        .collect::<Result<Vec<_>, _>>()?;

    Ok(ItemInsights {
        summary: InsightsSummary {
            revenue_cents: rev,
            cost_cents: cost,
            profit_cents: profit,
            margin_pct: pct(profit, rev),
            qty_sold,
            invoices_count,
            unique_items_sold,
            restock_deliveries,
        },
        most_profitable,
        fastest_moving,
        most_restocked,
        top_customers,
        low_margin,
    })
}

/// One ranked supplier by total purchase spend in the period.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SupplierSpendRank {
    pub supplier_id: i64,
    pub supplier: String,
    pub deliveries: i64,
    pub cash_cents: Cents,
    pub credit_cents: Cents,
    pub spend_cents: Cents,
    pub freight_cents: Cents,
    pub share_pct: f64,
}

/// One item whose supplier unit cost rose ≥ 5% within the period.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CostHike {
    pub product_id: i64,
    pub sku: String,
    pub name: String,
    pub unit: String,
    pub first_cost_cents: Cents,
    pub last_cost_cents: Cents,
    pub change_pct: f64,
    pub deliveries: i64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PurchaseInsightsSummary {
    pub spend_cents: Cents,
    pub cash_cents: Cents,
    pub credit_cents: Cents,
    pub freight_cents: Cents,
    pub freight_pct: f64,
    pub deliveries_count: i64,
    pub qty_received: f64,
    pub unique_items: i64,
    pub suppliers_count: i64,
}

/// Analytics snapshot for Monitoring → View Supplier Purchase Entry (Insights tab), aggregated in SQL.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PurchaseInsights {
    pub summary: PurchaseInsightsSummary,
    pub top_suppliers: Vec<SupplierSpendRank>,
    pub top_spend_items: Vec<RestockRank>,
    pub most_restocked: Vec<RestockRank>,
    pub top_freight: Vec<SupplierSpendRank>,
    pub cost_hikes: Vec<CostHike>,
}

/// Supplier purchase insights for a date range (and optional single supplier), computed in SQL.
pub fn purchase_insights(
    db: &Db,
    from_ms: i64,
    to_ms: i64,
    supplier_id: Option<i64>,
) -> AppResult<PurchaseInsights> {
    if to_ms < from_ms || (to_ms - from_ms) / DAY_MS > MAX_DAYS {
        return Err(AppError::invalid("Pick a valid date range."));
    }
    let conn = db.conn();
    let sid = supplier_id.unwrap_or(-1);

    let (spend_cents, cash_cents, credit_cents, freight_cents, deliveries_count, suppliers_count): (
        Cents,
        Cents,
        Cents,
        Cents,
        i64,
        i64,
    ) = conn.query_row(
        "SELECT COALESCE(SUM(p.total_cents), 0),
                COALESCE(SUM(CASE WHEN p.inv_type = 'CASH' THEN p.total_cents ELSE 0 END), 0),
                COALESCE(SUM(CASE WHEN p.inv_type = 'CHARGE' THEN p.total_cents ELSE 0 END), 0),
                COALESCE(SUM(p.freight_cents), 0),
                COUNT(DISTINCT p.id),
                COUNT(DISTINCT p.supplier_id)
           FROM purchases p
          WHERE p.purchased_at >= ?1 AND p.purchased_at < ?2
            AND (?3 = -1 OR p.supplier_id = ?3)",
        rusqlite::params![from_ms, to_ms, sid],
        |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?)),
    )?;

    let (qty_received, unique_items): (f64, i64) = conn.query_row(
        "SELECT COALESCE(SUM(i.qty), 0), COUNT(DISTINCT i.product_id)
           FROM purchase_items i
           JOIN purchases p ON p.id = i.purchase_id
          WHERE p.purchased_at >= ?1 AND p.purchased_at < ?2
            AND (?3 = -1 OR p.supplier_id = ?3)",
        rusqlite::params![from_ms, to_ms, sid],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )?;

    let supplier_sql = |order: &str, extra_where: &str, limit: i64| {
        format!(
            "SELECT p.supplier_id,
                    p.supplier,
                    COUNT(DISTINCT p.id) AS deliveries,
                    COALESCE(SUM(CASE WHEN p.inv_type = 'CASH' THEN p.total_cents ELSE 0 END), 0) AS cash,
                    COALESCE(SUM(CASE WHEN p.inv_type = 'CHARGE' THEN p.total_cents ELSE 0 END), 0) AS credit,
                    COALESCE(SUM(p.total_cents), 0) AS spend,
                    COALESCE(SUM(p.freight_cents), 0) AS freight
               FROM purchases p
              WHERE p.purchased_at >= ?1 AND p.purchased_at < ?2
                AND (?3 = -1 OR p.supplier_id = ?3)
                {extra_where}
           GROUP BY p.supplier_id
           ORDER BY {order}
              LIMIT {limit}"
        )
    };

    let read_supplier = |r: &rusqlite::Row<'_>| -> rusqlite::Result<SupplierSpendRank> {
        let spend: Cents = r.get(5)?;
        Ok(SupplierSpendRank {
            supplier_id: r.get(0)?,
            supplier: r.get(1)?,
            deliveries: r.get(2)?,
            cash_cents: r.get(3)?,
            credit_cents: r.get(4)?,
            spend_cents: spend,
            freight_cents: r.get(6)?,
            share_pct: pct(spend, spend_cents),
        })
    };

    let top_suppliers = conn
        .prepare(&supplier_sql("spend DESC, deliveries DESC", "", 10))?
        .query_map(rusqlite::params![from_ms, to_ms, sid], read_supplier)?
        .collect::<Result<Vec<_>, _>>()?;

    let top_freight = conn
        .prepare(&supplier_sql(
            "freight DESC, spend DESC",
            "AND p.freight_cents > 0",
            8,
        ))?
        .query_map(rusqlite::params![from_ms, to_ms, sid], read_supplier)?
        .collect::<Result<Vec<_>, _>>()?;

    let item_sql = |order: &str, limit: i64| {
        format!(
            "SELECT i.product_id,
                    COALESCE(pr.sku, i.sku),
                    COALESCE(pr.name, i.name),
                    COALESCE(pr.unit, i.unit),
                    COUNT(DISTINCT p.id) AS deliveries,
                    COALESCE(SUM(i.qty), 0) AS qty,
                    COALESCE(SUM(i.amount_cents), 0) AS spend,
                    COALESCE(pr.stock, 0),
                    COALESCE(pr.stock_counted, 0),
                    CASE WHEN pr.reorder_set = 1 THEN pr.reorder_level ELSE 0 END
               FROM purchase_items i
               JOIN purchases p ON p.id = i.purchase_id
          LEFT JOIN products pr ON pr.id = i.product_id
              WHERE p.purchased_at >= ?1 AND p.purchased_at < ?2
                AND (?3 = -1 OR p.supplier_id = ?3)
           GROUP BY i.product_id
           ORDER BY {order}
              LIMIT {limit}"
        )
    };

    let read_restock = |r: &rusqlite::Row<'_>| -> rusqlite::Result<RestockRank> {
        let counted: i64 = r.get(8)?;
        let stock: f64 = r.get(7)?;
        Ok(RestockRank {
            product_id: r.get(0)?,
            sku: r.get(1)?,
            name: r.get(2)?,
            unit: r.get(3)?,
            deliveries: r.get(4)?,
            qty_received: r.get(5)?,
            spend_cents: r.get(6)?,
            stock: if counted != 0 { Some(stock) } else { None },
            reorder_level: r.get(9)?,
        })
    };

    let top_spend_items = conn
        .prepare(&item_sql("spend DESC, qty DESC", 10))?
        .query_map(rusqlite::params![from_ms, to_ms, sid], read_restock)?
        .collect::<Result<Vec<_>, _>>()?;

    let most_restocked = conn
        .prepare(&item_sql("deliveries DESC, qty DESC", 10))?
        .query_map(rusqlite::params![from_ms, to_ms, sid], read_restock)?
        .collect::<Result<Vec<_>, _>>()?;

    let cost_hikes = conn
        .prepare(
            "WITH ordered AS (
                SELECT i.product_id,
                       COALESCE(pr.sku, i.sku) AS sku,
                       COALESCE(pr.name, i.name) AS name,
                       COALESCE(pr.unit, i.unit) AS unit,
                       i.unit_cost_cents,
                       ROW_NUMBER() OVER (PARTITION BY i.product_id ORDER BY p.purchased_at ASC, i.id ASC) AS rn_first,
                       ROW_NUMBER() OVER (PARTITION BY i.product_id ORDER BY p.purchased_at DESC, i.id DESC) AS rn_last,
                       COUNT(*) OVER (PARTITION BY i.product_id) AS cnt
                  FROM purchase_items i
                  JOIN purchases p ON p.id = i.purchase_id
             LEFT JOIN products pr ON pr.id = i.product_id
                 WHERE p.purchased_at >= ?1 AND p.purchased_at < ?2
                   AND (?3 = -1 OR p.supplier_id = ?3)
                   AND i.unit_cost_cents > 0
             )
             SELECT f.product_id, f.sku, f.name, f.unit, f.unit_cost_cents, l.unit_cost_cents, f.cnt
               FROM ordered f
               JOIN ordered l ON l.product_id = f.product_id
              WHERE f.rn_first = 1 AND l.rn_last = 1 AND f.cnt >= 2
                AND l.unit_cost_cents > f.unit_cost_cents
                AND CAST(l.unit_cost_cents - f.unit_cost_cents AS REAL) / f.unit_cost_cents >= 0.05
              ORDER BY CAST(l.unit_cost_cents - f.unit_cost_cents AS REAL) / f.unit_cost_cents DESC
              LIMIT 8",
        )?
        .query_map(rusqlite::params![from_ms, to_ms, sid], |r| {
            let first: Cents = r.get(4)?;
            let last: Cents = r.get(5)?;
            Ok(CostHike {
                product_id: r.get(0)?,
                sku: r.get(1)?,
                name: r.get(2)?,
                unit: r.get(3)?,
                first_cost_cents: first,
                last_cost_cents: last,
                change_pct: pct(last - first, first),
                deliveries: r.get(6)?,
            })
        })?
        .collect::<Result<Vec<_>, _>>()?;

    Ok(PurchaseInsights {
        summary: PurchaseInsightsSummary {
            spend_cents,
            cash_cents,
            credit_cents,
            freight_cents,
            freight_pct: pct(freight_cents, spend_cents),
            deliveries_count,
            qty_received,
            unique_items,
            suppliers_count,
        },
        top_suppliers,
        top_spend_items,
        most_restocked,
        top_freight,
        cost_hikes,
    })
}

/// The CSV's file name: the view's name and a checked date label.
pub fn file_name(kind: ViewKind, label: &str) -> AppResult<String> {
    if label.is_empty()
        || label.len() > 17
        || !label.bytes().all(|b| b.is_ascii_digit() || b == b'-')
    {
        return Err(AppError::invalid("Pick the dates to export."));
    }
    Ok(format!("{}-{label}.csv", spec(kind).slug))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::payments::{
        self,
        tests::{charge, pay, store},
    };
    use crate::domain::parties::Party;

    const ALL: [ViewKind; 22] = [
        ViewKind::DeletedSales,
        ViewKind::DeletedItems,
        ViewKind::DailyExpense,
        ViewKind::ChecksByIssue,
        ViewKind::ChecksByCheckDate,
        ViewKind::ChecksByDueDate,
        ViewKind::SupplierPurchases,
        ViewKind::SalesPerItem,
        ViewKind::Transfers,
        ViewKind::SalesReturns,
        ViewKind::PurchaseReturns,
        ViewKind::ExpenseByDescription,
        ViewKind::SupplierDue,
        ViewKind::SupplierChecks,
        ViewKind::PaidCustomer,
        ViewKind::UnpaidCustomer,
        ViewKind::PaidSupplier,
        ViewKind::UnpaidSupplier,
        ViewKind::HistoryCustomer,
        ViewKind::HistoryCustomerItems,
        ViewKind::HistorySupplier,
        ViewKind::HistorySupplierItems,
    ];

    fn q(kind: ViewKind) -> ViewQuery {
        let now = crate::db::now_ms();
        ViewQuery {
            kind,
            from_ms: now - 10 * DAY_MS,
            to_ms: now + DAY_MS,
            sort: Sort::Date,
            filter: None,
        }
    }

    #[test]
    fn every_view_runs_in_every_order_and_its_csv_has_its_columns() {
        let db = store();
        charge(&db, "T0001", 2.0);
        for kind in ALL {
            for sort in [Sort::Date, Sort::Description, Sort::Ref] {
                let query = ViewQuery {
                    kind,
                    sort,
                    from_ms: 1,
                    to_ms: 2 * DAY_MS,
                    filter: Some("x".into()),
                };
                page(&db, &query, 0, 10).unwrap_or_else(|e| panic!("{kind:?} {sort:?}: {e:?}"));
            }
            let text = csv(
                &db,
                &ViewQuery {
                    from_ms: 1,
                    to_ms: 2 * DAY_MS,
                    ..q(kind)
                },
                480,
            )
            .unwrap();
            assert_eq!(
                text.lines().next().unwrap().split(',').count(),
                spec(kind).columns.len(),
                "{kind:?}"
            );
            assert!(
                file_name(kind, "2026-12")
                    .unwrap()
                    .ends_with("-2026-12.csv")
            );
        }
    }

    #[test]
    fn paid_and_unpaid_split_charge_invoices_and_total_them() {
        let db = store();
        let (a, cid) = charge(&db, "T0001", 4.0); // 1,060
        charge(&db, "T0002", 2.0); // 530
        payments::save(&db, &pay(Party::Customer, cid, 106_000, vec![a], "OR-1")).unwrap();
        let unpaid = page(&db, &q(ViewKind::UnpaidCustomer), 0, 50).unwrap();
        assert_eq!(unpaid.total_rows, 1);
        assert_eq!(unpaid.rows[0].cells[1], Cell::Text("T0002".into()));
        assert_eq!(unpaid.totals[1].value, 53_000.0);
        let paid = page(&db, &q(ViewKind::PaidCustomer), 0, 50).unwrap();
        assert_eq!((paid.total_rows, paid.rows[0].link), (1, Some(a)));
        let mine = page(
            &db,
            &ViewQuery {
                filter: Some(cid.to_string()),
                ..q(ViewKind::HistoryCustomer)
            },
            0,
            50,
        )
        .unwrap();
        assert_eq!(mine.total_rows, 2);
        let none = page(
            &db,
            &ViewQuery {
                filter: Some("999".into()),
                ..q(ViewKind::HistoryCustomer)
            },
            0,
            50,
        )
        .unwrap();
        assert_eq!(none.total_rows, 0);
    }

    #[test]
    fn sales_per_item_pages_newest_first_with_totals_of_the_whole_range() {
        let db = store();
        charge(&db, "T0001", 4.0);
        charge(&db, "T0002", 2.0);
        let p = page(
            &db,
            &ViewQuery {
                filter: Some("1".into()),
                ..q(ViewKind::SalesPerItem)
            },
            0,
            1,
        )
        .unwrap();
        assert_eq!((p.total_rows, p.rows.len()), (2, 1));
        assert_eq!(
            p.rows[0].cells[1],
            Cell::Text("T0002".into()),
            "newest first"
        );
        assert_eq!(
            p.totals
                .iter()
                .map(|t| (t.label, t.value))
                .collect::<Vec<_>>()[3],
            ("Total Qty ===>", 6.0)
        );
        assert!(
            check(&ViewQuery {
                from_ms: 10,
                to_ms: 5,
                ..q(ViewKind::SalesPerItem)
            })
            .is_err()
        );
        assert!(file_name(ViewKind::SalesPerItem, "../x").is_err());
    }

    #[test]
    fn deleted_sale_lines_and_hidden_items_show() {
        let db = crate::db::payments::tests::store();
        let (a, _) = crate::db::payments::tests::charge(&db, "T0001", 2.0);
        crate::db::sale_edit::delete_invoice(&db, a).unwrap();
        let now = crate::db::now_ms();
        let q = ViewQuery {
            kind: ViewKind::DeletedSales,
            from_ms: now - DAY_MS,
            to_ms: now + DAY_MS,
            sort: Sort::Date,
            filter: None,
        };
        let p = page(&db, &q, 0, 50).unwrap();
        assert_eq!(p.total_rows, 1);
        assert_eq!(
            p.rows[0].cells[1],
            Cell::Text("T0001".into()),
            "the Inv. no from the stock line"
        );
        assert_eq!(p.rows[0].cells[2], Cell::Text("Sample Builders".into()));
        assert_eq!(p.totals[1].value, 53_000.0);
        assert!(p.dated);
        crate::db::products::set_active(&db, 1, false).unwrap();
        let hidden = page(
            &db,
            &ViewQuery {
                kind: ViewKind::DeletedItems,
                // Any dates: the item list has none.
                from_ms: 0,
                to_ms: 1,
                ..q
            },
            0,
            50,
        )
        .unwrap();
        assert_eq!((hidden.total_rows, hidden.dated), (1, false));
        assert_eq!(hidden.rows[0].cells[0], Cell::Text("CEM-40".into()));
    }
}
