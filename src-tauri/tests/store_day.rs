//! Integration test: a store's first day through the public API, on a real database file,
//! including closing and reopening the app.

use lumber_pos_lib::db::sales::{CartLine, CheckoutInput};
use lumber_pos_lib::db::{Db, products, sales};
use lumber_pos_lib::domain::lumber::LumberSpec;
use lumber_pos_lib::domain::products::ProductInput;
use lumber_pos_lib::domain::sale::{Discount, DiscountKind, PaymentInput, PaymentMethod};

fn item(
    sku: &str,
    name: &str,
    unit: &str,
    price_cents: i64,
    lumber: Option<LumberSpec>,
) -> ProductInput {
    ProductInput {
        id: None,
        sku: sku.into(),
        name: name.into(),
        category: "Test".into(),
        unit: unit.into(),
        price_cents,
        cost_cents: price_cents.max(100) * 78 / 100,
        reorder_level: Some(10.0),
        initial_stock: 200.0,
        stock_count: None,
        price_includes_vat: true,
        lumber,
        levels: Default::default(),
        location: String::new(),
    }
}

#[test]
fn first_day_of_selling_survives_a_restart() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("app.db");

    let receipt = {
        let db = Db::open(&path).unwrap();
        products::save(
            &db,
            &item("CEM-40", "Portland cement 40kg", "sack", 26_500, None),
        )
        .unwrap();
        let two_by_four = LumberSpec {
            thickness_in: 2.0,
            width_in: 4.0,
            length_ft: 10.0,
            rate_cents: 5_500,
        };
        products::save(
            &db,
            &item(
                "GL-2X4X10",
                "Good lumber 2x4x10",
                "pc",
                0,
                Some(two_by_four),
            ),
        )
        .unwrap();
        let cement = &products::list(&db, "CEM-40", false).unwrap()[0];
        let lumber = &products::list(&db, "GL-2X4X10", false).unwrap()[0];

        let sale = sales::checkout(
            &db,
            &CheckoutInput {
                discount_below_cost_ok: false,
                invoice: None,
                lines: vec![
                    CartLine {
                        adjust: Default::default(),
                        level: Default::default(),
                        product_id: cement.id,
                        qty: 10.0,
                    },
                    CartLine {
                        adjust: Default::default(),
                        level: Default::default(),
                        product_id: lumber.id,
                        qty: 4.0,
                    },
                ],
                discount: Discount {
                    kind: DiscountKind::Amount,
                    value: 4_000,
                },
                payment: PaymentInput {
                    method: PaymentMethod::Cash,
                    tendered_cents: 500_000,
                    reference: String::new(),
                },
                customer: "Contractor Reyes".into(),
                with_vat: true,
                supervisor: None,
            },
        )
        .unwrap();
        // 10 × ₱265.00 + 4 × ₱366.85 − ₱40.00 = ₱4,077.40
        assert_eq!(sale.totals.total_cents, 407_740);
        assert_eq!(sale.change_cents, 92_260);
        sale.receipt_no
    };

    let db = Db::open(&path).unwrap();
    let today = sales::page(&db, 0, i64::MAX, 0, 50).unwrap().items;
    assert_eq!(today.len(), 1);
    assert_eq!(today[0].receipt_no, receipt);
    assert_eq!(
        products::list(&db, "CEM-40", false).unwrap()[0].stock,
        190.0
    );
}
