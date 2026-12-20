//! Pure business logic: no Tauri, no database, no file system.
//! Everything here is plain functions on plain data, so it is fast and easy to unit test.

pub mod access;
pub mod activity;
pub mod adjustments;
pub mod catalog;
pub mod customers;
pub mod expenses;
pub mod export;
pub mod inv_ref;
pub mod invoice;
pub mod invoice_control;
pub mod legacy;
pub mod lumber;
pub mod money;
pub mod parties;
pub mod payments;
pub mod prices;
pub mod products;
pub mod purchase;
pub mod report;
pub mod returns;
pub mod sale;
pub mod sale_edit;
pub mod setup_lists;
pub mod stock;
pub mod store;
pub mod transfers;
pub mod users;
pub mod vouchers;
