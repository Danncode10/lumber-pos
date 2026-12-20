//! The activity log's kinds of work (Utility → Activity Log): every action a staff can do has one fixed name, in one
//! group, so the log can be filtered. A command that changes data writes one of these (`commands::auth::note`).

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Work {
    Selling,
    Deliveries,
    Items,
    Stock,
    Payments,
    Expenses,
    People,
    Staff,
    Setup,
}

impl Work {
    pub const ALL: [Self; 9] = [
        Self::Selling,
        Self::Deliveries,
        Self::Items,
        Self::Stock,
        Self::Payments,
        Self::Expenses,
        Self::People,
        Self::Staff,
        Self::Setup,
    ];

    /// The actions of this kind. Names that older versions wrote stay here, so old lines are still found.
    pub fn actions(self) -> &'static [&'static str] {
        match self {
            Self::Selling => &[
                "Sale saved",
                "Override / discount approved",
                "Invoice changed",
                "Invoice dates changed",
                "Invoice item changed",
                "Invoice item deleted",
                "Invoice deleted",
                "Sales agent set",
                "Sales Return saved",
                "Sales Return changed",
                "Sales Return item changed",
                "Sales Return item deleted",
                "Sales Return deleted",
            ],
            Self::Deliveries => &[
                "Delivery saved",
                "Purchase changed",
                "Purchase dates changed",
                "Purchase item changed",
                "Purchase item deleted",
                "Purchase deleted",
                "Purchase Return saved",
                "Purchase Return changed",
                "Purchase Return item changed",
                "Purchase Return item deleted",
                "Purchase Return deleted",
            ],
            Self::Items => &[
                "Item added",
                "Item changed",
                "Item saved",
                "Item deleted (hidden)",
                "Item brought back",
                "Item deleted forever",
                "Price changed",
                "Update Pricelist posted",
                "Category added",
                "Category renamed",
                "Category deleted",
            ],
            Self::Stock => &[
                "Stock changed",
                "Stock on Hand check decided",
                "Beg. Inventory posted",
                "Stock Transfer saved",
                "Stock Transfer changed",
                "Stock Transfer item changed",
                "Stock Transfer item deleted",
                "Stock Transfer deleted",
            ],
            Self::Payments => &[
                "Payment saved",
                "Payment changed",
                "Payment deleted",
                "Adjustment added",
                "Adjustment changed",
                "Adjustment deleted",
                "Beg. Balance posted",
            ],
            Self::Expenses => &[
                "Expense added",
                "Cash Return changed",
                "Expense deleted",
                "Expense Description added",
                "Expense Description changed",
                "Expense Description deleted",
            ],
            Self::People => &[
                "Customer added",
                "Customer changed",
                "Customer deleted",
                "Supplier added",
                "Supplier changed",
                "Supplier deleted",
            ],
            Self::Staff => &[
                "Log on",
                "Log off",
                "Log on refused",
                "Tablet log on",
                "Tablet log off",
                "Tablet log on refused",
                "Administrator set up",
                "Staff added",
                "Staff changed",
                "Level changed",
                "Password changed",
                "Staff removed",
                "Tablets turned on",
                "Tablets turned off",
                "Device disconnected",
            ],
            Self::Setup => &[
                "Stante Location added",
                "Stante Location renamed",
                "Stante Location deleted",
                "Bank added",
                "Bank changed",
                "Bank deleted",
                "Invoice booklets added",
                "Store details changed",
                "Imported from old system",
                "Data exported",
            ],
        }
    }
}

/// The kind of work an action is; None = a name nobody listed.
pub fn work_of(action: &str) -> Option<Work> {
    Work::ALL
        .into_iter()
        .find(|w| w.actions().contains(&action))
}

/// One thing as it was before or after a change: what it is called and its boxes, in the screen's words.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Look {
    pub title: String,
    pub fields: Vec<(String, String)>,
    /// The items of an invoice, a delivery, a return or a transfer, or the invoices a payment paid.
    pub lines: Vec<String>,
}

/// One box in the window a line of the log opens. `old` None = new, `new` None = deleted.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SheetField {
    pub label: String,
    pub old: Option<String>,
    pub new: Option<String>,
}

/// What a line of the log opens (the user, 2026-12-17): every box before and after, and the items. Saved with the
/// line, so it still shows what a deleted invoice had.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Sheet {
    pub title: String,
    pub fields: Vec<SheetField>,
    pub lines: Vec<String>,
}

/// What `commands::auth::note` writes: the line's text, and its [`Sheet`] when there is more to show.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Said {
    pub text: String,
    pub sheet: Option<Sheet>,
}

impl From<String> for Said {
    fn from(text: String) -> Self {
        Self { text, sheet: None }
    }
}

impl Said {
    /// The same window, with another text in the list.
    pub fn saying(self, text: String) -> Self {
        Self { text, ..self }
    }

    /// Many changed at once: how many in the list, each of them in the window.
    pub fn many(text: String, mut lines: Vec<String>) -> Self {
        let more = lines.len().saturating_sub(MAX_LINES);
        lines.truncate(MAX_LINES);
        if more > 0 {
            lines.push(format!("and {more} more"));
        }
        Self {
            text,
            sheet: Some(Sheet {
                lines,
                ..Sheet::default()
            }),
        }
    }
}

/// A window never lists more than this.
const MAX_LINES: usize = 500;

/// Boxes that are usually in the title already: not said twice.
const NAMES: &[&str] = &[
    "Company",
    "Username",
    "Name",
    "Stock Code",
    "Description",
    "INV REF NO",
    "INV NO",
];

fn shown(v: &str) -> &str {
    if v.is_empty() { "(blank)" } else { v }
}

impl Look {
    /// "Name · Qty 5 · Price ₱10.00": all of it, for something deleted or new. Blank boxes are left out.
    pub fn text(&self) -> String {
        let mut out = vec![self.title.clone()];
        out.extend(
            self.fields
                .iter()
                .filter(|(l, v)| {
                    !v.is_empty()
                        && !(NAMES.contains(&l.as_str()) && self.title.contains(v.as_str()))
                })
                .map(|(l, v)| format!("{l} {v}")),
        );
        out.retain(|s| !s.is_empty());
        out.join(" · ")
    }

    /// "Name · Qty 5 → 6": only what is different in `after`. None = nothing changed.
    pub fn changes(&self, after: &Look) -> Option<String> {
        let mut out: Vec<String> = Vec::new();
        for (label, new) in &after.fields {
            let old = self
                .fields
                .iter()
                .find(|(l, _)| l == label)
                .map_or("", |(_, v)| v.as_str());
            if old != new {
                out.push(format!("{label} {} → {}", shown(old), shown(new)));
            }
        }
        (!out.is_empty()).then(|| format!("{} · {}", self.title, out.join(" · ")))
    }

    fn sheet(&self, box_of: impl Fn(&str, &str) -> SheetField) -> Sheet {
        Sheet {
            title: self.title.clone(),
            fields: self.fields.iter().map(|(l, v)| box_of(l, v)).collect(),
            lines: self.lines.clone(),
        }
    }

    /// Something new: its boxes as they were saved.
    pub fn added(&self) -> Said {
        Said {
            text: self.text(),
            sheet: Some(self.sheet(|l, v| SheetField {
                label: l.into(),
                old: None,
                new: Some(v.into()),
            })),
        }
    }

    /// Something deleted: its boxes as they were just before.
    pub fn gone(&self) -> Said {
        Said {
            text: self.text(),
            sheet: Some(self.sheet(|l, v| SheetField {
                label: l.into(),
                old: Some(v.into()),
                new: None,
            })),
        }
    }

    /// Something changed: every box before and after, also the ones that stayed the same. None = nothing changed.
    pub fn changed(&self, after: &Look) -> Option<Said> {
        Some(Said {
            text: self.changes(after)?,
            sheet: Some(after.sheet(|l, v| SheetField {
                label: l.into(),
                old: Some(self.field(l).into()),
                new: Some(v.into()),
            })),
        })
    }

    pub fn field(&self, label: &str) -> &str {
        self.fields
            .iter()
            .find(|(l, _)| l == label)
            .map_or("", |(_, v)| v.as_str())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn look(qty: &str, reason: &str) -> Look {
        Look {
            title: "SAMPLE NAILS".into(),
            fields: vec![("Qty".into(), qty.into()), ("Reason".into(), reason.into())],
            lines: vec![],
        }
    }

    #[test]
    fn every_action_is_in_one_group() {
        let all: Vec<&str> = Work::ALL
            .iter()
            .flat_map(|w| w.actions())
            .copied()
            .collect();
        let mut once = all.clone();
        once.sort_unstable();
        once.dedup();
        assert_eq!(all.len(), once.len(), "an action is listed twice");
        assert_eq!(work_of("Password changed"), Some(Work::Staff));
        assert_eq!(work_of("no such thing"), None);
    }

    #[test]
    fn changes_say_old_and_new_and_nothing_when_the_same() {
        let a = look("5", "");
        assert_eq!(a.text(), "SAMPLE NAILS · Qty 5");
        assert_eq!(a.changes(&a), None);
        let mut named = a.clone();
        named
            .fields
            .insert(0, ("Company".into(), "SAMPLE NAILS".into()));
        assert_eq!(named.text(), a.text());
        assert_eq!(
            a.changes(&look("6", "damaged")).as_deref(),
            Some("SAMPLE NAILS · Qty 5 → 6 · Reason (blank) → damaged")
        );
    }

    #[test]
    fn the_window_has_every_box_before_and_after() {
        let (a, b) = (look("5", ""), look("6", ""));
        let boxes = |s: Said| -> Vec<(Option<String>, Option<String>)> {
            s.sheet
                .unwrap()
                .fields
                .into_iter()
                .map(|f| (f.old, f.new))
                .collect()
        };
        let t = |s: &str| Some(s.to_string());
        assert_eq!(a.changed(&a), None);
        assert_eq!(
            boxes(a.changed(&b).unwrap()),
            [(t("5"), t("6")), (t(""), t(""))]
        );
        assert_eq!(boxes(a.added())[0], (None, t("5")));
        assert_eq!(boxes(a.gone())[0], (t("5"), None));
        let many = Said::many("x".into(), vec!["a".into(); 502]).sheet.unwrap();
        assert_eq!(many.lines.last().unwrap(), "and 2 more");
    }

    /// The standing rule: a command that changes data writes to the activity log, under a listed name. A new command
    /// fails here until it records what it did, or is added to `READS` because it changes nothing.
    #[test]
    fn every_command_that_changes_data_is_in_the_activity_log() {
        const READS: &[&str] = &[
            "app_info",
            "auth_status",
            "users_list",
            "balances_page",
            "products_list",
            "products_low_stock",
            "product_locations",
            "lumber_quote",
            "price_preview",
            "units_list",
            "product_suggest_sku",
            "categories_list",
            "categories_in_use",
            "charges_page",
            "activity_page",
            "activity_one",
            "activity_export",
            "customers_search",
            "expense_categories",
            "expense_items_total",
            "expenses_list",
            "cash_flow",
            "guide_open_in_web",
            "booklets_plan",
            "booklets_list",
            "booklet_of",
            "inv_ref_next",
            "inv_ref_help",
            "item_terms_list",
            "lan_status",
            "lan_history",
            "legacy_preview",
            "papers_page",
            "paper_balance",
            "paper_last_ref",
            "parties_list",
            "parties_next_code",
            "paid_list",
            "payments_unpaid",
            "payment_next_id",
            "payment_next_check",
            "party_owed",
            "price_history",
            "products_prices_at",
            "products_similar",
            "purchase_edit_find",
            "purchase_return_invoice",
            "purchase_return_next_ref",
            "purchase_return_list",
            "purchase_return_find",
            "purchase_ref_used",
            "report_get",
            "report_export",
            "sale_edit_find",
            "cart_quote",
            "sale_vat_default",
            "sale_get",
            "sales_list",
            "sales_summary",
            "sales_entries",
            "sales_people",
            "sales_return_invoice",
            "sales_return_next_ref",
            "sales_return_list",
            "sales_return_find",
            "setup_list",
            "stock_ledger",
            "stock_ledger_export",
            "file_open",
            "file_show",
            "stock_check_list",
            "store_get",
            "transfer_next_ref",
            "transfer_list",
            "transfer_find",
            "view_page",
            "view_export",
            "view_item_insights",
            "view_purchase_insights",
            "voucher_received_names",
            "ledger_page",
            "inventory_list_page",
            "statement_compute",
            "statement_history",
            "adjustments_list",
            // Recorded by `db::users::setup_admin`.
            "auth_setup",
            // Development only (not in a store's app).
            "dev_load_sample_data",
            "dev_clear_data",
        ];
        let dir = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("src/commands");
        let mut seen = 0;
        for file in std::fs::read_dir(dir).unwrap() {
            let source = std::fs::read_to_string(file.unwrap().path()).unwrap();
            let code = source.split("#[cfg(test)]\nmod").next().unwrap_or_default();
            for part in code.split("#[tauri::command]").skip(1) {
                let name = part
                    .split("fn ")
                    .nth(1)
                    .and_then(|s| s.split(['(', '<']).next())
                    .unwrap_or_default();
                seen += 1;
                let records = [
                    "note(",
                    "note_change(",
                    "note_by(",
                    "record(",
                    "record_said(",
                    "checkout_as(",
                    // Shared with the tablet; both write their line with note_by.
                    "edit_line_as(",
                    "delete_line_as(",
                    "product_save_as(",
                    "product_set_price_as(",
                    "item_terms_save_as(",
                    "item_terms_remove_as(",
                ]
                .iter()
                .any(|w| part.contains(w));
                assert!(
                    records || READS.contains(&name),
                    "{name} changes data but writes nothing to the activity log: use note() or note_change()"
                );
                // Every name written is a listed one (they all start with a capital and stand alone in quotes).
                for call in part.split("&out,").skip(1) {
                    let args = call.split(['|', ';']).next().unwrap_or_default();
                    for said in args.split('"').skip(1).step_by(2) {
                        assert!(
                            work_of(said).is_some(),
                            "{name}: \"{said}\" is in no group of domain/activity.rs"
                        );
                    }
                }
            }
        }
        assert!(seen > 100, "found only {seen} commands");
    }
}
