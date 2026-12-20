//! App wiring only: plugins, state, commands. Logic lives in `domain`, storage in `db`,
//! the UI-facing surface in `commands`.

pub mod commands;
pub mod db;
pub mod domain;
pub mod error;
pub mod lan;

use tauri::Manager;
use tauri_plugin_log::{Target, TargetKind};

/// Release builds abort on panic with no message. Write the reason to the log first,
/// so a client's crash report (the log folder from About) says what happened.
fn log_panics() {
    let default_hook = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |info| {
        log::error!("crash: {info}");
        log::logger().flush();
        default_hook(info);
    }));
}

/// Bring the main window to the front (used when the app is launched a second time).
fn focus_main_window(app: &tauri::AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

/// Every call from the screen passes here first: the logged-on staff's level must allow the command
/// (`domain::access`, 8.1). Refused calls never reach the command.
fn gate<R: tauri::Runtime>(
    handler: impl Fn(tauri::ipc::Invoke<R>) -> bool + Send + Sync + 'static,
) -> impl Fn(tauri::ipc::Invoke<R>) -> bool + Send + Sync + 'static {
    move |invoke| {
        let level = invoke
            .message
            .webview()
            .state::<commands::auth::Session>()
            .level();
        match domain::access::check(invoke.message.command(), level) {
            Ok(()) => handler(invoke),
            Err(e) => {
                invoke.resolver.reject(e);
                true
            }
        }
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    log_panics();
    let builder = tauri::Builder::default();
    // Must be the first plugin registered.
    #[cfg(desktop)]
    let builder = builder.plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
        focus_main_window(app);
    }));
    let result = builder
        .plugin(
            // Log file in the app log dir (shown in About), kept small, plus the terminal in dev.
            tauri_plugin_log::Builder::new()
                .targets([
                    Target::new(TargetKind::LogDir { file_name: None }),
                    Target::new(TargetKind::Stdout),
                ])
                .level(log::LevelFilter::Info)
                .max_file_size(2_000_000)
                .rotation_strategy(tauri_plugin_log::RotationStrategy::KeepSome(3))
                .build(),
        )
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        // Used from Rust only (Send data to developer): no JS permission, links in the page stay inert.
        .plugin(
            tauri_plugin_opener::Builder::new()
                .open_js_links_on_click(false)
                .build(),
        )
        .setup(|app| {
            let dir = app.path().app_data_dir()?;
            std::fs::create_dir_all(&dir)?;
            let db = db::Db::open(&db::database_file(&dir)?)?;
            app.manage(db);
            app.manage(lan::Lan::default());
            // Tablets on the shop Wi-Fi (8.2): on at every start (owner, 2026-12-18); the admin may turn them off until
            // the app is closed.
            if let Err(e) = db::settings::lan_on_at_start(&app.state::<db::Db>()) {
                log::warn!("tablet switch not saved: {e}");
            }
            if let Err(e) = lan::apply(app.handle()) {
                log::warn!("tablet server not started: {e}");
            }
            log::info!(
                "{} {} started",
                commands::app::APP_NAME,
                app.package_info().version
            );
            Ok(())
        })
        .manage(commands::auth::Session::default())
        .invoke_handler(gate(tauri::generate_handler![
            commands::app::app_info,
            commands::app::app_exit,
            commands::auth::auth_status,
            commands::auth::auth_setup,
            commands::auth::auth_log_on,
            commands::auth::auth_log_off,
            commands::auth::users_list,
            commands::auth::users_create,
            commands::auth::users_update,
            commands::auth::users_remove,
            commands::lan::lan_status,
            commands::lan::lan_set,
            commands::lan::lan_disconnect,
            commands::lan::lan_history,
            commands::catalog::products_list,
            commands::catalog::products_low_stock,
            commands::catalog::product_locations,
            commands::catalog::product_save,
            commands::catalog::product_set_active,
            commands::catalog::product_delete_forever,
            commands::catalog::stock_change,
            commands::catalog::lumber_quote,
            commands::catalog::price_preview,
            commands::catalog::units_list,
            commands::catalog::product_suggest_sku,
            commands::catalog::categories_list,
            commands::catalog::categories_in_use,
            commands::catalog::category_add,
            commands::catalog::category_rename,
            commands::catalog::category_remove,
            commands::customers::customers_search,
            commands::sales::cart_quote,
            commands::sales::sale_vat_default,
            commands::sales::sale_checkout,
            commands::sales::sale_get,
            commands::sales::sales_list,
            commands::expenses::expense_categories,
            commands::expenses::expense_add,
            commands::expenses::expense_items_total,
            commands::expenses::expenses_list,
            commands::expenses::expense_delete,
            commands::expenses::cash_flow,
            commands::sales::sales_summary,
            commands::sales::sales_entries,
            commands::reports::report_get,
            commands::reports::report_export,
            commands::stock::stock_ledger,
            commands::guide::guide_open_in_web,
            commands::export::export_all_data,
            commands::export::send_to_developer,
            commands::export::file_open,
            commands::export::file_show,
            commands::prices::price_history,
            commands::prices::products_similar,
            commands::prices::products_prices_at,
            commands::prices::product_set_price,
            commands::stock::stock_ledger_export,
            commands::setup_lists::setup_list,
            commands::setup_lists::setup_list_save,
            commands::setup_lists::customer_bank_add,
            commands::setup_lists::expense_description_add,
            commands::setup_lists::setup_list_hide,
            commands::invoice_control::booklets_plan,
            commands::invoice_control::booklets_save,
            commands::invoice_control::booklets_list,
            commands::invoice_control::booklet_of,
            commands::invoice_control::inv_ref_next,
            commands::invoice_control::inv_ref_help,
            commands::sale_edit::sale_edit_find,
            commands::sale_edit::sale_edit_line,
            commands::sale_edit::sale_edit_delete_line,
            commands::sale_edit::sale_edit_delete_all,
            commands::sale_edit::sale_edit_header,
            commands::sale_edit::sale_set_agent,
            commands::sales::sales_people,
            commands::purchases::purchase_save,
            commands::purchases::purchase_ref_used,
            commands::payments::payments_unpaid,
            commands::payments::payment_save,
            commands::payments::payment_next_id,
            commands::payments::payment_next_check,
            commands::payments::party_owed,
            commands::payment_edit::paid_list,
            commands::payment_edit::paid_update,
            commands::payment_edit::paid_delete,
            commands::adjustments::adjustment_save,
            commands::adjustments::adjustments_list,
            commands::adjustments::adjustment_update,
            commands::adjustments::adjustment_delete,
            commands::transfers::transfer_next_ref,
            commands::transfers::transfer_save,
            commands::transfers::transfer_list,
            commands::transfers::transfer_find,
            commands::transfers::transfer_line,
            commands::transfers::transfer_delete_line,
            commands::transfers::transfer_delete_all,
            commands::transfers::transfer_header,
            commands::sales_returns::sales_return_invoice,
            commands::sales_returns::sales_return_next_ref,
            commands::sales_returns::sales_return_save,
            commands::sales_returns::sales_return_list,
            commands::sales_returns::sales_return_find,
            commands::sales_returns::sales_return_line,
            commands::sales_returns::sales_return_delete_line,
            commands::sales_returns::sales_return_delete_all,
            commands::sales_returns::sales_return_header,
            commands::purchase_returns::purchase_return_invoice,
            commands::purchase_returns::purchase_return_next_ref,
            commands::purchase_returns::purchase_return_save,
            commands::purchase_returns::purchase_return_list,
            commands::purchase_returns::purchase_return_find,
            commands::purchase_returns::purchase_return_line,
            commands::purchase_returns::purchase_return_delete_line,
            commands::purchase_returns::purchase_return_delete_all,
            commands::purchase_returns::purchase_return_header,
            commands::vouchers::voucher_save,
            commands::ledger::ledger_page,
            commands::views::view_page,
            commands::views::view_export,
            commands::views::view_item_insights,
            commands::views::view_purchase_insights,
            commands::expenses::expense_cash_return,
            commands::inventory_list::inventory_list_page,
            commands::statement::statement_compute,
            commands::statement::statement_history,
            commands::balances::balances_page,
            commands::balances::balances_post,
            commands::beg_inventory::beg_inventory_post,
            commands::pricelist::pricelist_post,
            commands::vouchers::voucher_received_names,
            commands::charges::charges_page,
            commands::activity::activity_page,
            commands::activity::activity_one,
            commands::activity::activity_export,
            commands::item_terms::item_terms_list,
            commands::item_terms::item_terms_save,
            commands::item_terms::item_terms_remove,
            commands::papers::papers_page,
            commands::papers::papers_set_dates,
            commands::papers::papers_delete,
            commands::papers::paper_balance,
            commands::papers::paper_last_ref,
            commands::purchase_edit::purchase_edit_find,
            commands::purchase_edit::purchase_edit_line,
            commands::purchase_edit::purchase_edit_delete_line,
            commands::purchase_edit::purchase_edit_delete_all,
            commands::purchase_edit::purchase_edit_header,
            commands::parties::parties_list,
            commands::parties::parties_next_code,
            commands::parties::parties_save,
            commands::parties::parties_hide,
            commands::stock::stock_check_list,
            commands::stock::stock_check_decide,
            commands::legacy::legacy_preview,
            commands::legacy::legacy_import,
            commands::dev::dev_load_sample_data,
            commands::dev::dev_clear_data,
            commands::store::store_get,
            commands::store::store_set,
        ]))
        .run(tauri::generate_context!());

    if let Err(e) = result {
        // Nothing to show a window with at this point; log and exit non-zero.
        log::error!("app failed to start: {e}");
        std::process::exit(1);
    }
}
