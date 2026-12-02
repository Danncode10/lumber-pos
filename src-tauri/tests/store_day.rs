//! Integration test: a store's first day through the public API, on a real database file,
//! including closing and reopening the app.

use lumber_pos_lib::db::sales::{CartLine, CheckoutInput};
use lumber_pos_lib::db::{Db, products, sales, sample};
use lumber_pos_lib::domain::sale::{Discount, DiscountKind, PaymentInput, PaymentMethod};

#[test]
fn first_day_of_selling_survives_a_restart() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("app.db");

    let receipt = {
        let db = Db::open(&path).unwrap();
        sample::load(&db).unwrap();
        let cement = &products::list(&db, "CEM-40", false).unwrap()[0];
        let lumber = &products::list(&db, "GL-2X4X10", false).unwrap()[0];

        let sale = sales::checkout(
            &db,
            &CheckoutInput {
                lines: vec![
                    CartLine {
                        product_id: cement.id,
                        qty: 10.0,
                    },
                    CartLine {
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
            },
        )
        .unwrap();
        // 10 × ₱265.00 + 4 × ₱366.85 − ₱40.00 = ₱4,077.40
        assert_eq!(sale.totals.total_cents, 407_740);
        assert_eq!(sale.change_cents, 92_260);
        sale.receipt_no
    };

    let db = Db::open(&path).unwrap();
    let today = sales::list(&db, 0, i64::MAX).unwrap();
    assert_eq!(today.len(), 1);
    assert_eq!(today[0].receipt_no, receipt);
    assert_eq!(
        products::list(&db, "CEM-40", false).unwrap()[0].stock,
        190.0
    );
}
