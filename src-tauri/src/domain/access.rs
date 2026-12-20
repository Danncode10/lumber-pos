//! Who may run each command (8.1), checked in one place for every call from the screen (`lib.rs`).
//!
//! Following their three menus: **cashier** (their shortest menu) rings up sales, takes payments, enters deliveries,
//! transfers, expenses and adjustments, and looks everything up; **encoder** (their second menu) also edits and
//! deletes papers, enters returns, changes items, prices and the setup lists; **admin** (their full menu) also
//! manages staff (Employee), sees the activity log, posts beginning balances, inventory and price lists, and uses
//! Maintenance, import, export and the developer tools.

use super::users::Level;
use crate::error::AppError;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Need {
    /// Before log on: the Log on window and the program's own info.
    Anyone,
    /// This level or higher.
    AtLeast(Level),
}

use Level::{Admin as A, Cashier as C, Encoder as E};
use Need::{Anyone, AtLeast};

/// The level each command needs. A command missing here is refused (and a test fails).
pub fn need(command: &str) -> Option<Need> {
    Some(match command {
        "app_info" | "app_exit" | "auth_status" | "auth_setup" | "auth_log_on" | "auth_log_off" => {
            Anyone
        }

        // Look things up, ring up sales, take payments, enter papers (their shortest menu).
        "products_list"
        | "guide_open_in_web"
        | "products_low_stock"
        | "product_locations"
        | "lumber_quote"
        | "price_preview"
        | "units_list"
        | "product_suggest_sku"
        | "categories_list"
        | "categories_in_use"
        | "customers_search"
        | "cart_quote"
        | "sale_vat_default"
        | "sale_checkout"
        | "sale_get"
        | "sales_list"
        | "sales_entries"
        | "expense_categories"
        | "expense_add"
        | "expense_items_total"
        | "expenses_list"
        | "cash_flow"
        | "report_get"
        | "report_export"
        | "stock_ledger"
        | "stock_ledger_export"
        | "price_history"
        | "products_similar"
        | "products_prices_at"
        | "setup_list"
        | "booklets_plan"
        | "booklets_list"
        | "booklet_of"
        | "inv_ref_next"
        | "inv_ref_help"
        | "purchase_save"
        | "purchase_ref_used"
        | "payments_unpaid"
        | "payment_save"
        | "payment_next_id"
        | "payment_next_check"
        // A customer's bank, added while taking their check. The store's own banks: setup_list_save.
        | "customer_bank_add"
        // What an expense is for, added while filling in its voucher.
        | "expense_description_add"
        | "party_owed"
        | "paid_list"
        | "adjustment_save"
        | "adjustments_list"
        | "transfer_next_ref"
        | "transfer_save"
        | "voucher_save"
        | "voucher_received_names"
        | "ledger_page"
        | "view_page"
        | "view_export"
        | "inventory_list_page"
        | "statement_compute"
        | "statement_history"
        | "balances_page"
        | "parties_list"
        | "parties_next_code"
        | "parties_save"
        | "stock_check_list"
        | "sale_edit_find"
        | "transfer_list"
        | "transfer_find"
        | "sales_return_invoice"
        | "sales_return_list"
        | "sales_return_find"
        | "purchase_return_invoice"
        | "purchase_return_list"
        | "purchase_return_find"
        | "charges_page"
        | "item_terms_list"
        | "papers_page"
        | "paper_balance"
        | "paper_last_ref"
        | "purchase_edit_find"
        // Open a CSV just saved, or show it in Downloads (only .csv / .zip files right in Downloads).
        | "file_open"
        | "file_show"
        // Fixing an item on a saved invoice (Qty, or take it off) on the PC or a tablet (owner, 2026-12-18).
        // Deleting a whole invoice stays with encoders.
        | "sale_edit_line"
        | "sale_edit_delete_line"
        // Counting stock: a cashier types the count on the PC or a tablet to keep up with the shop (owner, 2026-12-18).
        | "stock_change" => AtLeast(C),

        // Edit and delete papers, returns, items, prices and the setup lists (their second menu).
        "product_save"
        | "product_set_active"
        | "category_add"
        | "category_rename"
        | "category_remove"
        | "product_set_price"
        | "item_terms_save"
        | "item_terms_remove"
        | "setup_list_save"
        | "setup_list_hide"
        | "booklets_save"
        | "sale_edit_delete_all"
        | "sale_edit_header"
        // SALES AGENT (8.4): set in Edit Delete Sales Entry; the names for View Customer Sales-Agent.
        | "sale_set_agent"
        | "sales_people"
        | "paid_update"
        | "paid_delete"
        | "adjustment_update"
        | "adjustment_delete"
        | "transfer_line"
        | "transfer_delete_line"
        | "transfer_delete_all"
        | "transfer_header"
        | "sales_return_next_ref"
        | "sales_return_save"
        | "sales_return_line"
        | "sales_return_delete_line"
        | "sales_return_delete_all"
        | "sales_return_header"
        | "purchase_return_next_ref"
        | "purchase_return_save"
        | "purchase_return_line"
        | "purchase_return_delete_line"
        | "purchase_return_delete_all"
        | "purchase_return_header"
        | "purchase_edit_line"
        | "purchase_edit_delete_line"
        | "purchase_edit_delete_all"
        | "purchase_edit_header"
        | "papers_set_dates"
        | "papers_delete"
        | "expense_delete"
        | "expense_cash_return"
        | "parties_hide"
        | "stock_check_decide" => AtLeast(E),

        // Staff, the activity log, beginning balances and inventory, price lists, Maintenance, import, export.
        // Profit and sales totals (Sales Summary and Charts, the Insights tabs): the admin only (owner, 2026-12-18).
        "sales_summary"
        | "view_item_insights"
        | "view_purchase_insights"
        | "users_list"
        | "activity_page"
        | "activity_one"
        | "activity_export"
        | "product_delete_forever"
        | "users_create"
        | "users_update"
        | "users_remove"
        | "balances_post"
        | "beg_inventory_post"
        | "pricelist_post"
        | "store_set"
        | "legacy_preview"
        | "legacy_import"
        | "export_all_data"
        | "send_to_developer"
        | "dev_load_sample_data"
        | "dev_clear_data" => AtLeast(A),

        // The store's name and address head every slip and print; the top bar shows connected tablets.
        "store_get" | "lan_status" => AtLeast(C),
        // Tablets on the shop Wi-Fi (8.2).
        "lan_set" | "lan_disconnect" | "lan_history" => AtLeast(A),
        _ => return None,
    })
}

/// May someone at `level` (None = nobody logged on) run `command`?
pub fn check(command: &str, level: Option<Level>) -> Result<(), AppError> {
    match (need(command), level) {
        (None, _) => {
            log::warn!("refused unknown command {command}");
            Err(AppError::Denied(
                "The program doesn't know that action.".into(),
            ))
        }
        (Some(Anyone), _) => Ok(()),
        (Some(AtLeast(_)), None) => Err(AppError::LoggedOff),
        (Some(AtLeast(min)), Some(l)) if l >= min => Ok(()),
        (Some(AtLeast(min)), Some(_)) => Err(AppError::Denied(format!(
            "Only {} can do this. Ask {} to log on.",
            plural(min),
            if min == Level::Admin {
                "the admin"
            } else {
                "an encoder or the admin"
            }
        ))),
    }
}

fn plural(l: Level) -> &'static str {
    match l {
        Level::Admin => "the admin",
        Level::Encoder => "encoders and the admin",
        Level::Cashier => "staff who log on",
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_registered_command_has_a_level() {
        let lib = include_str!("../lib.rs");
        let list = lib.split("generate_handler![").nth(1).unwrap_or_default();
        let names: Vec<&str> = list
            .split(']')
            .next()
            .unwrap_or_default()
            .split("commands::")
            .skip(1)
            .filter_map(|s| s.split(',').next())
            .filter_map(|s| s.split("::").nth(1))
            .map(str::trim)
            .collect();
        assert!(names.len() > 100, "found only {} commands", names.len());
        for n in names {
            assert!(need(n).is_some(), "{n} has no level in domain/access.rs");
        }
    }

    #[test]
    fn levels_open_more_as_they_go_up() {
        assert!(matches!(
            check("sale_checkout", None),
            Err(AppError::LoggedOff)
        ));
        assert!(check("auth_log_on", None).is_ok());
        assert!(check("sale_checkout", Some(Level::Cashier)).is_ok());
        assert!(matches!(
            check("sale_edit_delete_all", Some(Level::Cashier)),
            Err(AppError::Denied(_))
        ));
        assert!(check("sale_edit_delete_all", Some(Level::Encoder)).is_ok());
        assert!(matches!(
            check("users_create", Some(Level::Encoder)),
            Err(AppError::Denied(_))
        ));
        assert!(check("users_create", Some(Level::Admin)).is_ok());
        assert!(matches!(
            check("no_such_command", Some(Level::Admin)),
            Err(AppError::Denied(_))
        ));
    }

    #[test]
    fn a_cashier_adds_a_customers_bank_or_an_expense_but_not_the_stores_own_bank() {
        assert!(check("customer_bank_add", Some(Level::Cashier)).is_ok());
        assert!(check("expense_description_add", Some(Level::Cashier)).is_ok());
        assert!(matches!(
            check("setup_list_save", Some(Level::Cashier)),
            Err(AppError::Denied(_))
        ));
        assert!(check("setup_list_save", Some(Level::Encoder)).is_ok());
    }
}
