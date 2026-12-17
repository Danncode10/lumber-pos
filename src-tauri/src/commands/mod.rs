//! Tauri commands: the only door from the UI into Rust.
//!
//! Commands are THIN: read arguments, call `domain`/`db`, return `AppResult`.
//! No business rules here, so all logic stays testable without a window.
//!
//! Commands that touch disk or network are `async` (non-async commands run on the
//! main thread and freeze the window while they work).

pub mod activity;
pub mod adjustments;
pub mod app;
pub mod auth;
pub mod balances;
pub mod beg_inventory;
pub mod catalog;
pub mod charges;
pub mod customers;
pub mod dev;
pub mod expenses;
pub mod export;
pub mod guide;
pub mod inventory_list;
pub mod invoice_control;
pub mod item_terms;
pub mod lan;
pub mod ledger;
pub mod legacy;
pub mod papers;
pub mod parties;
pub mod payment_edit;
pub mod payments;
pub mod pricelist;
pub mod prices;
pub mod purchase_edit;
pub mod purchase_returns;
pub mod purchases;
pub mod reports;
pub mod sale_edit;
pub mod sales;
pub mod sales_returns;
pub mod setup_lists;
pub mod statement;
pub mod stock;
pub mod store;
pub mod transfers;
pub mod views;
pub mod vouchers;
