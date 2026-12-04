//! Export all data: one `.zip` with a copy of the database and every table as CSV, plus `info.txt`.

use super::{Db, LATEST_VERSION};
use crate::domain::export::{Cell, csv_cell, info_text};
use crate::error::{AppError, AppResult};
use rusqlite::types::ValueRef;
use serde::Serialize;
use std::io::Write;
use std::path::Path;
use zip::write::SimpleFileOptions;

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportSummary {
    pub path: String,
    pub tables: usize,
    pub rows: usize,
}

fn zip_err(e: zip::result::ZipError) -> AppError {
    AppError::Io(std::io::Error::other(e))
}

/// Write the export to `path` (a new file). `app_version` and the time go into `info.txt`.
pub fn write_zip(
    db: &Db,
    path: &Path,
    app_version: &str,
    now_ms: i64,
    tz_offset_min: i32,
) -> AppResult<ExportSummary> {
    let conn = db.conn();
    let names: Vec<String> = conn
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name")?
        .query_map([], |r| r.get(0))?
        .collect::<Result<_, _>>()?;

    let file = std::fs::File::create_new(path)?;
    let mut zip = zip::ZipWriter::new(file);
    let opts = SimpleFileOptions::default().compression_method(zip::CompressionMethod::Deflated);
    let mut counts = Vec::with_capacity(names.len());
    let mut total = 0;
    for name in &names {
        // Table names come from sqlite_master, quoted as identifiers.
        let mut stmt = conn.prepare(&format!("SELECT * FROM \"{}\"", name.replace('"', "\"\"")))?;
        let cols: Vec<String> = stmt.column_names().map(str::to_string).collect();
        let mut text = cols.join(",");
        text.push('\n');
        let mut rows = stmt.query([])?;
        let mut n = 0;
        while let Some(r) = rows.next()? {
            let line: Vec<String> = (0..cols.len())
                .map(|i| {
                    r.get_ref(i).map(|v| {
                        csv_cell(&match v {
                            ValueRef::Null => Cell::Null,
                            ValueRef::Integer(x) => Cell::Int(x),
                            ValueRef::Real(x) => Cell::Real(x),
                            ValueRef::Text(t) => {
                                Cell::Text(String::from_utf8_lossy(t).into_owned())
                            }
                            ValueRef::Blob(b) => Cell::Blob(b.len()),
                        })
                    })
                })
                .collect::<Result<_, _>>()?;
            text.push_str(&line.join(","));
            text.push('\n');
            n += 1;
        }
        zip.start_file(format!("tables/{name}.csv"), opts)
            .map_err(zip_err)?;
        zip.write_all(text.as_bytes())?;
        counts.push((name.clone(), n));
        total += n;
    }

    // A consistent copy of the whole database, made next to the zip and removed after.
    let snapshot = path.with_extension("db-snapshot");
    let _ = std::fs::remove_file(&snapshot);
    conn.execute("VACUUM INTO ?1", [snapshot.to_string_lossy()])?;
    let copied = std::fs::read(&snapshot);
    let _ = std::fs::remove_file(&snapshot);
    zip.start_file("database/lumber-pos.db", opts)
        .map_err(zip_err)?;
    zip.write_all(&copied?)?;

    zip.start_file("info.txt", opts).map_err(zip_err)?;
    zip.write_all(
        info_text(app_version, LATEST_VERSION, now_ms, tz_offset_min, &counts).as_bytes(),
    )?;
    zip.finish().map_err(zip_err)?;
    Ok(ExportSummary {
        path: path.to_string_lossy().into_owned(),
        tables: names.len(),
        rows: total,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::products::{self, tests::cement};
    use std::io::Read;

    #[test]
    fn the_zip_holds_every_table_the_database_and_info() {
        let db = Db::in_memory().unwrap();
        products::save(&db, &cement()).unwrap();
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("export.zip");
        let s = write_zip(&db, &path, "9.9.9", 0, 0).unwrap();
        assert!(s.tables >= 10 && s.rows >= 3);

        let mut z = zip::ZipArchive::new(std::fs::File::open(&path).unwrap()).unwrap();
        let names: Vec<String> = (0..z.len())
            .map(|i| z.by_index(i).unwrap().name().unwrap().to_string())
            .collect();
        for t in [
            "tables/products.csv",
            "tables/stock_moves.csv",
            "tables/price_changes.csv",
            "tables/sales.csv",
            "database/lumber-pos.db",
            "info.txt",
        ] {
            assert!(names.iter().any(|n| n == t), "{t} missing");
        }
        let mut csv = String::new();
        z.by_name("tables/products.csv")
            .unwrap()
            .read_to_string(&mut csv)
            .unwrap();
        assert!(csv.starts_with("id,sku,name"));
        assert!(csv.contains("CEM-40"));
        let mut info = String::new();
        z.by_name("info.txt")
            .unwrap()
            .read_to_string(&mut info)
            .unwrap();
        assert!(info.contains("App version: 9.9.9"));
        assert!(
            !dir.path().join("export.db-snapshot").exists(),
            "snapshot removed"
        );
        // Never overwrites a file that is already there.
        assert!(write_zip(&db, &path, "9.9.9", 0, 0).is_err());
    }
}
