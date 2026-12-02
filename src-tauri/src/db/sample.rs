//! Sample catalog of common Philippine lumber and hardware items, so a new store can
//! try the app right away. Only loads into an empty catalog. Prices are examples.

use super::{Db, products};
use crate::domain::lumber::LumberSpec;
use crate::domain::products::ProductInput;
use crate::error::{AppError, AppResult};

struct Item {
    sku: &'static str,
    name: &'static str,
    category: &'static str,
    unit: &'static str,
    price: i64,
    stock: f64,
    reorder: f64,
    lumber: Option<(f64, f64, f64)>,
}

const fn item(
    sku: &'static str,
    name: &'static str,
    category: &'static str,
    unit: &'static str,
    price: i64,
    stock: f64,
    reorder: f64,
) -> Item {
    Item {
        sku,
        name,
        category,
        unit,
        price,
        stock,
        reorder,
        lumber: None,
    }
}

const fn lumber(
    sku: &'static str,
    name: &'static str,
    rate: i64,
    dims: (f64, f64, f64),
    stock: f64,
) -> Item {
    Item {
        sku,
        name,
        category: "Lumber",
        unit: "pc",
        price: rate,
        stock,
        reorder: 20.0,
        lumber: Some(dims),
    }
}

const ITEMS: &[Item] = &[
    lumber(
        "COCO-2X2X8",
        "Coco lumber 2\"x2\"x8'",
        2_800,
        (2.0, 2.0, 8.0),
        300.0,
    ),
    lumber(
        "COCO-2X3X10",
        "Coco lumber 2\"x3\"x10'",
        2_800,
        (2.0, 3.0, 10.0),
        200.0,
    ),
    lumber(
        "GL-2X4X10",
        "Good lumber (Lauan) 2\"x4\"x10'",
        5_500,
        (2.0, 4.0, 10.0),
        120.0,
    ),
    lumber(
        "GL-1X6X12",
        "Good lumber (Lauan) 1\"x6\"x12'",
        5_500,
        (1.0, 6.0, 12.0),
        80.0,
    ),
    item(
        "PLY-MAR-14",
        "Marine plywood 1/4\" 4x8",
        "Plywood & Boards",
        "sheet",
        65_000,
        40.0,
        10.0,
    ),
    item(
        "PLY-ORD-12",
        "Ordinary plywood 1/2\" 4x8",
        "Plywood & Boards",
        "sheet",
        72_000,
        30.0,
        10.0,
    ),
    item(
        "CEM-40",
        "Portland cement 40kg",
        "Cement & Aggregates",
        "sack",
        26_500,
        200.0,
        50.0,
    ),
    item(
        "SAND-W",
        "Washed sand",
        "Cement & Aggregates",
        "cu m",
        160_000,
        12.0,
        3.0,
    ),
    item(
        "GRAV-34",
        "Gravel 3/4\"",
        "Cement & Aggregates",
        "cu m",
        180_000,
        10.0,
        3.0,
    ),
    item(
        "CHB-4",
        "Hollow block 4\"",
        "Cement & Aggregates",
        "pc",
        1_400,
        2_000.0,
        300.0,
    ),
    item(
        "RSB-10",
        "Deformed bar 10mm x 6m",
        "Steel & Rebar",
        "length",
        18_500,
        150.0,
        40.0,
    ),
    item(
        "RSB-12",
        "Deformed bar 12mm x 6m",
        "Steel & Rebar",
        "length",
        26_500,
        100.0,
        30.0,
    ),
    item(
        "GIW-16",
        "G.I. tie wire #16",
        "Steel & Rebar",
        "kg",
        9_500,
        60.0,
        15.0,
    ),
    item(
        "NAIL-CW3",
        "Common wire nail 3\"",
        "Nails & Fasteners",
        "kg",
        8_500,
        80.0,
        20.0,
    ),
    item(
        "NAIL-CON2",
        "Concrete nail 2\"",
        "Nails & Fasteners",
        "kg",
        11_000,
        40.0,
        10.0,
    ),
    item(
        "PVC-12B",
        "PVC pipe 1/2\" blue x 3m",
        "Plumbing",
        "length",
        12_000,
        60.0,
        15.0,
    ),
    item(
        "PVC-EL12",
        "PVC elbow 1/2\"",
        "Plumbing",
        "pc",
        1_200,
        200.0,
        50.0,
    ),
    item(
        "THHN-35",
        "THHN wire 3.5mm²",
        "Electrical",
        "m",
        3_800,
        300.0,
        50.0,
    ),
    item(
        "ETAPE",
        "Electrical tape",
        "Electrical",
        "roll",
        3_500,
        50.0,
        12.0,
    ),
    item(
        "PAINT-LW1",
        "Latex paint white 1 gal",
        "Paint",
        "gal",
        68_000,
        24.0,
        6.0,
    ),
    item(
        "BRUSH-2",
        "Paint brush 2\"",
        "Paint",
        "pc",
        4_500,
        40.0,
        10.0,
    ),
    item(
        "GI-SHEET-8",
        "G.I. roofing sheet 8ft ga.26",
        "Roofing",
        "sheet",
        42_000,
        60.0,
        15.0,
    ),
];

/// Load the sample catalog. Refuses if any product exists, so it can never mix with real data.
pub fn load(db: &Db) -> AppResult<usize> {
    if products::count(db)? > 0 {
        return Err(AppError::invalid(
            "Sample items can only be added to an empty product list.",
        ));
    }
    for it in ITEMS {
        let lumber = it.lumber.map(|(t, w, l)| LumberSpec {
            thickness_in: t,
            width_in: w,
            length_ft: l,
            rate_cents: it.price,
        });
        products::save(
            db,
            &ProductInput {
                id: None,
                sku: it.sku.into(),
                name: it.name.into(),
                category: it.category.into(),
                unit: it.unit.into(),
                price_cents: it.price,
                cost_cents: 0,
                reorder_level: it.reorder,
                initial_stock: it.stock,
                lumber,
            },
        )?;
    }
    Ok(ITEMS.len())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn loads_once_into_empty_catalog() {
        let db = Db::in_memory().unwrap();
        assert_eq!(load(&db).unwrap(), ITEMS.len());
        assert!(load(&db).is_err());
        let lumber = products::list(&db, "GL-2X4X10", false).unwrap();
        assert_eq!(lumber[0].price_cents, 36_685);
    }
}
