//! Import from the old system. Thin wrappers over `domain::legacy` and `db::legacy`.
//!
//! The screen reads the export files the user picks (a file input: no file-system permission)
//! and sends their text here.

use super::auth::{Session, note};
use crate::db::Db;
use crate::db::legacy::{self, ImportSummary};
use crate::domain::legacy::{
    ImportPlan, ImportPreview, add_customers, add_suppliers, plan, preview,
};
use crate::error::AppResult;
use serde::{Deserialize, Serialize};
use tauri::State;

/// The exported files' text: products (`stock_mstr`) and, optionally, the category list.
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LegacyFiles {
    pub stock: String,
    pub categories: Option<String>,
    /// The customer table `c1` export (optional).
    #[serde(default)]
    pub customers: Option<String>,
    /// The supplier table `s1` export (optional).
    #[serde(default)]
    pub suppliers: Option<String>,
}

fn plan_of(files: &LegacyFiles) -> AppResult<ImportPlan> {
    let mut p = plan(&files.stock, files.categories.as_deref())?;
    if let Some(c) = &files.customers {
        add_customers(&mut p, c)?;
    }
    if let Some(s) = &files.suppliers {
        add_suppliers(&mut p, s)?;
    }
    Ok(p)
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LegacyPreview {
    #[serde(flatten)]
    pub preview: ImportPreview,
    /// What the store already has: the import needs both at 0.
    pub store_products: i64,
    pub store_sales: i64,
}

#[tauri::command]
pub async fn legacy_preview(db: State<'_, Db>, files: LegacyFiles) -> AppResult<LegacyPreview> {
    let p = plan_of(&files)?;
    let (store_products, store_sales) = legacy::store_counts(&db)?;
    Ok(LegacyPreview {
        preview: preview(&p),
        store_products,
        store_sales,
    })
}

#[tauri::command]
pub async fn legacy_import(
    db: State<'_, Db>,
    session: State<'_, Session>,
    files: LegacyFiles,
) -> AppResult<ImportSummary> {
    let p = plan_of(&files)?;
    let out = legacy::import(&db, &p);
    note(&db, &session, &out, "Imported from old system", |_| {
        let p = preview(&p);
        format!("{} items", p.products)
    });
    out
}
