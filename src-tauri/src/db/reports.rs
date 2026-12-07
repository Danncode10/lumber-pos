//! Reports: totals, chart data and CSV exports for a day, month or year.
//! Period rules and CSV formatting live in `domain::report`.

use super::Db;
use super::sales::{Summary, summary_with};
use crate::domain::money::Cents;
use crate::domain::report::{
    Bucket, ExportKind, ReportRange, check_range, csv_money, csv_qty, csv_text, fill_buckets,
    local_date_time,
};
use crate::domain::sale::PaymentMethod;
use crate::error::AppResult;
use rusqlite::{Connection, params};
use serde::Serialize;

const TOP_PRODUCTS: i64 = 10;

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProductTotal {
    pub sku: String,
    pub name: String,
    pub unit: String,
    pub qty: f64,
    pub total_cents: Cents,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CategoryTotal {
    pub category: String,
    pub total_cents: Cents,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Report {
    pub summary: Summary,
    /// Sales per hour / day / month, every bucket of the period.
    pub series: Vec<Bucket>,
    /// Best sellers by peso amount (what was charged: less the line's share of any sale discount).
    pub top_products: Vec<ProductTotal>,
    /// Amounts per product category, less the sale discounts' shares (adds up to Total sales).
    pub by_category: Vec<CategoryTotal>,
}

pub fn report(db: &Db, r: &ReportRange) -> AppResult<Report> {
    check_range(r)?;
    let conn = db.conn();
    let summary = summary_with(&conn, r.from_ms, r.to_ms)?;
    Ok(Report {
        summary,
        series: series(&conn, r)?,
        top_products: top_products(&conn, r)?,
        by_category: by_category(&conn, r)?,
    })
}

fn series(conn: &Connection, r: &ReportRange) -> AppResult<Vec<Bucket>> {
    let mut stmt = conn.prepare(
        "SELECT CAST(strftime(?3, (created_at + ?4) / 1000, 'unixepoch') AS INTEGER) AS k,
                SUM(total_cents), COUNT(*)
         FROM sales WHERE created_at >= ?1 AND created_at < ?2 GROUP BY k",
    )?;
    let sold = stmt
        .query_map(
            params![r.from_ms, r.to_ms, r.period.bucket_format(), r.offset_ms()],
            |row| {
                Ok(Bucket {
                    key: row.get(0)?,
                    total_cents: row.get(1)?,
                    count: row.get(2)?,
                })
            },
        )?
        .collect::<Result<Vec<_>, _>>()?;
    Ok(fill_buckets(r, &sold))
}

fn top_products(conn: &Connection, r: &ReportRange) -> AppResult<Vec<ProductTotal>> {
    let mut stmt = conn.prepare(
        "SELECT p.sku, p.name, p.unit, ROUND(SUM(i.qty), 3), SUM(i.line_total_cents - i.sale_discount_cents) AS amt
         FROM sale_items i JOIN sales s ON s.id = i.sale_id JOIN products p ON p.id = i.product_id
         WHERE s.created_at >= ?1 AND s.created_at < ?2
         GROUP BY i.product_id ORDER BY amt DESC, p.name COLLATE NOCASE LIMIT ?3",
    )?;
    let rows = stmt.query_map(params![r.from_ms, r.to_ms, TOP_PRODUCTS], |row| {
        Ok(ProductTotal {
            sku: row.get(0)?,
            name: row.get(1)?,
            unit: row.get(2)?,
            qty: row.get(3)?,
            total_cents: row.get(4)?,
        })
    })?;
    Ok(rows.collect::<Result<_, _>>()?)
}

fn by_category(conn: &Connection, r: &ReportRange) -> AppResult<Vec<CategoryTotal>> {
    let mut stmt = conn.prepare(
        "SELECT p.category, SUM(i.line_total_cents - i.sale_discount_cents) AS amt
         FROM sale_items i JOIN sales s ON s.id = i.sale_id JOIN products p ON p.id = i.product_id
         WHERE s.created_at >= ?1 AND s.created_at < ?2
         GROUP BY p.category COLLATE NOCASE ORDER BY amt DESC",
    )?;
    let rows = stmt.query_map(params![r.from_ms, r.to_ms], |row| {
        Ok(CategoryTotal {
            category: row.get(0)?,
            total_cents: row.get(1)?,
        })
    })?;
    Ok(rows.collect::<Result<_, _>>()?)
}

/// The whole period as CSV text (UTF-8 with a byte-order mark so Excel shows ñ and ₱ right,
/// CRLF line ends). No row limit: this is the owner's full record.
pub fn csv(db: &Db, r: &ReportRange, kind: ExportKind) -> AppResult<String> {
    check_range(r)?;
    let conn = db.conn();
    let mut out = String::from("\u{feff}");
    let mut line = |fields: &[String]| {
        out.push_str(&fields.join(","));
        out.push_str("\r\n");
    };
    let tz = r.tz_offset_min;
    match kind {
        ExportKind::Sales => {
            line(
                &[
                    "Slip no",
                    "Date",
                    "Time",
                    "Customer",
                    "Payment",
                    "Reference",
                    "Items",
                    "Subtotal",
                    "Discount",
                    "Total",
                    "VATable sales",
                    "VAT",
                    "Tendered",
                    "Change",
                    "VAT applied",
                ]
                .map(String::from),
            );
            let mut stmt = conn.prepare(
                "SELECT s.receipt_no, s.created_at, s.customer, s.payment_method, s.reference,
                        (SELECT COUNT(*) FROM sale_items i WHERE i.sale_id = s.id),
                        s.subtotal_cents, s.discount_cents, s.total_cents, s.vatable_cents,
                        s.vat_cents, s.tendered_cents, s.change_cents, s.with_vat
                 FROM sales s WHERE s.created_at >= ?1 AND s.created_at < ?2
                 ORDER BY s.created_at DESC, s.id DESC",
            )?;
            let mut rows = stmt.query(params![r.from_ms, r.to_ms])?;
            while let Some(row) = rows.next()? {
                let (date, time) = local_date_time(row.get(1)?, tz);
                let method: String = row.get(3)?;
                line(&[
                    csv_text(&row.get::<_, String>(0)?),
                    date,
                    time,
                    csv_text(&row.get::<_, String>(2)?),
                    csv_text(payment_label(&method)),
                    csv_text(&row.get::<_, String>(4)?),
                    row.get::<_, i64>(5)?.to_string(),
                    csv_money(row.get(6)?),
                    csv_money(row.get(7)?),
                    csv_money(row.get(8)?),
                    csv_money(row.get(9)?),
                    csv_money(row.get(10)?),
                    csv_money(row.get(11)?),
                    csv_money(row.get(12)?),
                    if row.get::<_, bool>(13)? { "Yes" } else { "No" }.to_string(),
                ]);
            }
        }
        ExportKind::Items => {
            line(
                &[
                    "Slip no",
                    "Date",
                    "Time",
                    "Item code",
                    "Item",
                    "Category",
                    "Qty",
                    "Unit",
                    "Unit price",
                    "Amount",
                ]
                .map(String::from),
            );
            let mut stmt = conn.prepare(
                "SELECT s.receipt_no, s.created_at, i.sku, i.name, p.category, i.qty, i.unit,
                        i.price_cents, i.line_total_cents
                 FROM sale_items i JOIN sales s ON s.id = i.sale_id JOIN products p ON p.id = i.product_id
                 WHERE s.created_at >= ?1 AND s.created_at < ?2
                 ORDER BY s.created_at DESC, s.id DESC, i.id",
            )?;
            let mut rows = stmt.query(params![r.from_ms, r.to_ms])?;
            while let Some(row) = rows.next()? {
                let (date, time) = local_date_time(row.get(1)?, tz);
                line(&[
                    csv_text(&row.get::<_, String>(0)?),
                    date,
                    time,
                    csv_text(&row.get::<_, String>(2)?),
                    csv_text(&row.get::<_, String>(3)?),
                    csv_text(&row.get::<_, String>(4)?),
                    csv_qty(row.get(5)?),
                    csv_text(&row.get::<_, String>(6)?),
                    csv_money(row.get(7)?),
                    csv_money(row.get(8)?),
                ]);
            }
        }
        ExportKind::SalesEntry => {
            line(
                &[
                    "Trandate",
                    "Inv. no",
                    "Customer",
                    "Description",
                    "Qty",
                    "Unit Cost",
                    "S-Price",
                    "Cash",
                    "Credit",
                    "Net",
                    "Freight",
                    "Cm",
                    "Tcm",
                    "Mode of Payment",
                    "Ref No.",
                ]
                .map(String::from),
            );
            let totals = super::sales::entries_with(
                &conn,
                r.from_ms,
                r.to_ms,
                tz,
                false,
                &super::sales::Who::default(),
                |e| {
                    line(&[
                        local_date_time(e.sold_at, tz).0,
                        csv_text(&e.inv_no),
                        csv_text(&e.customer),
                        csv_text(&e.description),
                        csv_qty(e.qty),
                        csv_money(e.unit_cost_cents),
                        csv_money(e.price_cents),
                        csv_money(e.figures.cash_cents),
                        csv_money(e.figures.credit_cents),
                        csv_money(e.figures.net_cents),
                        csv_money(e.freight_cents),
                        csv_money(e.figures.cm_cents),
                        csv_money(e.figures.tcm_cents),
                        csv_text(PaymentMethod::label_of(&e.payment_method)),
                        csv_text(&e.reference),
                    ]);
                },
            )?;
            line(&[String::new()]);
            for (label, cents) in [
                ("Total Cash", totals.cash_cents),
                ("Total Cost", totals.cost_cents),
                ("Total Credit", totals.credit_cents),
                ("Total Profit", totals.profit_cents),
            ] {
                line(&[label.to_string(), csv_money(cents)]);
            }
        }
        ExportKind::Expenses => {
            line(&["Date", "Category", "Note", "Products bought", "Amount"].map(String::from));
            let mut stmt = conn.prepare(
                "SELECT e.spent_at, e.category, e.note,
                        (SELECT GROUP_CONCAT(p.name || ' x' || i.qty, '; ')
                           FROM expense_items i JOIN products p ON p.id = i.product_id
                          WHERE i.expense_id = e.id),
                        e.amount_cents - e.cash_return_cents
                 FROM expenses e WHERE e.spent_at >= ?1 AND e.spent_at < ?2
                 ORDER BY e.spent_at DESC, e.id DESC",
            )?;
            let mut rows = stmt.query(params![r.from_ms, r.to_ms])?;
            while let Some(row) = rows.next()? {
                let (date, _) = local_date_time(row.get(0)?, tz);
                line(&[
                    date,
                    csv_text(&row.get::<_, String>(1)?),
                    csv_text(&row.get::<_, String>(2)?),
                    csv_text(&row.get::<_, Option<String>>(3)?.unwrap_or_default()),
                    csv_money(row.get(4)?),
                ]);
            }
        }
    }
    Ok(out)
}

fn payment_label(method: &str) -> &str {
    match method {
        "BankTransfer" => "Bank transfer",
        other => other,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::now_ms;
    use crate::db::products::{self, tests::cement};
    use crate::db::sales::{CartLine, CheckoutInput, checkout};
    use crate::domain::report::Period;
    use crate::domain::sale::{Discount, PaymentInput, PaymentMethod};

    fn sell(db: &Db, id: i64, qty: f64, customer: &str) {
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
                payment: PaymentInput {
                    method: PaymentMethod::BankTransfer,
                    tendered_cents: 0,
                    reference: "REF1".into(),
                },
                customer: customer.into(),
                with_vat: true,
                supervisor: None,
            },
        )
        .unwrap();
    }

    fn today_utc() -> ReportRange {
        let day = 86_400_000;
        let start = now_ms() / day * day;
        ReportRange {
            period: Period::Day,
            from_ms: start,
            to_ms: start + day,
            tz_offset_min: 0,
        }
    }

    #[test]
    fn report_has_totals_chart_and_best_sellers() {
        let db = Db::in_memory().unwrap();
        let p = products::save(&db, &cement()).unwrap();
        let mut nails = cement();
        nails.sku = "NAIL-2".into();
        nails.name = "Common nail 2\"".into();
        nails.category = "Nails & Fasteners".into();
        nails.unit = "kg".into();
        nails.price_cents = 9_000;
        let n = products::save(&db, &nails).unwrap();
        sell(&db, p.id, 2.0, "");
        sell(&db, n.id, 1.5, "");

        let rep = report(&db, &today_utc()).unwrap();
        assert_eq!((rep.summary.count, rep.summary.total_cents), (2, 66_500));
        assert_eq!(rep.series.len(), 24);
        assert_eq!(
            rep.series.iter().map(|b| b.total_cents).sum::<i64>(),
            66_500
        );
        assert_eq!(rep.series.iter().map(|b| b.count).sum::<i64>(), 2);
        assert_eq!(rep.top_products[0].sku, "CEM-40");
        assert_eq!(rep.top_products[1].qty, 1.5);
        assert_eq!(rep.by_category.len(), 2);
        assert_eq!(rep.by_category[0].category, "Cement & Aggregates");
    }

    #[test]
    fn best_sellers_and_categories_take_off_the_sale_discount() {
        use crate::domain::sale::DiscountKind;
        let db = Db::in_memory().unwrap();
        let p = products::save(&db, &cement()).unwrap(); // 265.00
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
                discount: Discount {
                    kind: DiscountKind::Amount,
                    value: 3_000,
                },
                payment: PaymentInput {
                    method: PaymentMethod::Cash,
                    tendered_cents: 50_000,
                    reference: String::new(),
                },
                customer: String::new(),
                with_vat: true,
                supervisor: None,
            },
        )
        .unwrap();
        let rep = report(&db, &today_utc()).unwrap();
        assert_eq!(rep.summary.total_cents, 50_000);
        assert_eq!(rep.top_products[0].total_cents, 50_000);
        assert_eq!(rep.by_category[0].total_cents, 50_000);
    }

    #[test]
    fn empty_period_still_has_every_bucket() {
        let db = Db::in_memory().unwrap();
        let mut r = today_utc();
        r.from_ms -= 400 * 86_400_000;
        r.to_ms = r.from_ms + 86_400_000;
        let rep = report(&db, &r).unwrap();
        assert_eq!(rep.summary.count, 0);
        assert_eq!(rep.series.len(), 24);
        assert!(rep.top_products.is_empty());
    }

    #[test]
    fn sales_entry_csv_has_the_old_columns_and_the_totals() {
        let db = Db::in_memory().unwrap();
        let p = products::save(&db, &cement()).unwrap();
        sell(&db, p.id, 2.0, "Dela Cruz, Juan");
        let text = csv(&db, &today_utc(), ExportKind::SalesEntry).unwrap();
        let lines: Vec<&str> = text.trim_start_matches('\u{feff}').split("\r\n").collect();
        assert_eq!(
            lines[0],
            "Trandate,Inv. no,Customer,Description,Qty,Unit Cost,S-Price,Cash,Credit,Net,Freight,Cm,Tcm,Mode of Payment,Ref No."
        );
        assert!(
            lines[1].contains(",00000001,\"Dela Cruz, Juan\","),
            "{}",
            lines[1]
        );
        assert!(
            lines[1].ends_with(
                ",2,240.00,265.00,530.00,0.00,50.00,0.00,25.00,50.00,Bank transfer,REF1"
            ),
            "{}",
            lines[1]
        );
        assert_eq!(
            &lines[3..7],
            [
                "Total Cash,530.00",
                "Total Cost,480.00",
                "Total Credit,0.00",
                "Total Profit,50.00"
            ]
        );
    }

    #[test]
    fn sales_csv_has_a_header_and_one_row_per_sale() {
        let db = Db::in_memory().unwrap();
        let p = products::save(&db, &cement()).unwrap();
        sell(&db, p.id, 1.0, "Dela Cruz, Juan");
        sell(&db, p.id, 1.0, "=cmd");
        let text = csv(&db, &today_utc(), ExportKind::Sales).unwrap();
        let lines: Vec<&str> = text.trim_start_matches('\u{feff}').split("\r\n").collect();
        assert_eq!(lines.len(), 4); // header, 2 sales, trailing empty
        assert!(lines[0].starts_with("Slip no,Date,Time,Customer"));
        // Newest sale first (owner, 2026-12-06).
        assert!(lines[1].contains(",'=cmd,"));
        assert!(lines[2].starts_with("00000001,"));
        assert!(lines[2].contains("\"Dela Cruz, Juan\",Bank transfer,REF1,1,265.00,0.00,265.00"));
        // Every row has as many columns as the header (no quoted commas in these rows).
        let columns = |l: &str| l.replace("\"Dela Cruz, Juan\"", "x").split(',').count();
        assert_eq!(columns(lines[2]), columns(lines[0]));
        assert!(lines[0].ends_with(",Tendered,Change,VAT applied"));
        assert!(lines[2].ends_with(",Yes"));
    }

    #[test]
    fn items_csv_lists_each_line() {
        let db = Db::in_memory().unwrap();
        let p = products::save(&db, &cement()).unwrap();
        sell(&db, p.id, 3.0, "");
        let text = csv(&db, &today_utc(), ExportKind::Items).unwrap();
        let row = text.split("\r\n").nth(1).unwrap();
        assert!(
            row.ends_with(",CEM-40,Portland cement 40kg,Cement & Aggregates,3,sack,265.00,795.00")
        );
    }

    #[test]
    fn expenses_csv_lists_each_expense() {
        let db = Db::in_memory().unwrap();
        let r = today_utc();
        crate::db::expenses::add(
            &db,
            &crate::domain::expenses::ExpenseInput {
                spent_at: r.from_ms + 1,
                category: "Electricity".into(),
                note: "Meralco, Nov".into(),
                amount_cents: 450_050,
                items: vec![],
            },
        )
        .unwrap();
        let text = csv(&db, &r, ExportKind::Expenses).unwrap();
        let lines: Vec<&str> = text.trim_start_matches('\u{feff}').split("\r\n").collect();
        assert_eq!(lines[0], "Date,Category,Note,Products bought,Amount");
        assert!(lines[1].ends_with(",Electricity,\"Meralco, Nov\",,4500.50"));
    }

    #[test]
    fn bad_range_is_refused() {
        let db = Db::in_memory().unwrap();
        let mut r = today_utc();
        r.to_ms = r.from_ms;
        assert!(report(&db, &r).is_err());
        assert!(csv(&db, &r, ExportKind::Sales).is_err());
    }
}
