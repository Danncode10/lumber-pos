//! Transaction → Expense Entry (their Voucher). One voucher = one `expenses` row with the voucher's boxes.

use super::{Db, now_ms};
use crate::domain::money::Cents;
use crate::domain::vouchers::{VoucherInput, clean};
use crate::error::{AppError, AppResult};
use rusqlite::{OptionalExtension, params};
use serde::Serialize;

/// What Save answers: "Successfully Save".
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Voucher {
    pub id: i64,
    pub at: i64,
    pub ref_no: String,
    pub expense_for: String,
    pub received_by: String,
    pub amount_cents: Cents,
    pub mode: String,
}

/// Save: the voucher checked, its Ref. no never used before, Expense for from the Expense Description list.
pub fn save(db: &Db, input: &VoucherInput) -> AppResult<Voucher> {
    let now = now_ms();
    let v = clean(input, now)?;
    let mut conn = db.conn();
    let tx = conn.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
    let expense_for: String = tx
        .query_row(
            "SELECT name FROM setup_lists WHERE list = 'expense' AND active = 1 AND name = ?1 COLLATE NOCASE",
            [&v.expense_for],
            |r| r.get(0),
        )
        .optional()?
        .ok_or_else(|| {
            AppError::invalid(format!(
                "{} is not in the Expense Description list: pick another in Expense for, or add it there with + Add new expense.",
                v.expense_for
            ))
        })?;
    let used: Option<i64> = tx
        .query_row(
            "SELECT id FROM expenses WHERE ref_no = ?1 COLLATE NOCASE LIMIT 1",
            [&v.ref_no],
            |r| r.get(0),
        )
        .optional()?;
    if used.is_some() {
        return Err(AppError::invalid(format!(
            "Ref. no. {} Already Exist.",
            v.ref_no
        )));
    }
    tx.execute(
        "INSERT INTO expenses (spent_at, category, note, amount_cents, created_at, ref_no, received_by, mode, check_no, check_date, bank)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)",
        params![
            v.at,
            expense_for,
            v.particulars,
            v.amount_cents,
            now,
            v.ref_no,
            v.received_by,
            v.mode.as_str(),
            v.check_no,
            v.check_date,
            v.bank
        ],
    )?;
    let id = tx.last_insert_rowid();
    tx.commit()?;
    log::info!("voucher {} saved", v.ref_no);
    Ok(Voucher {
        id,
        at: v.at,
        ref_no: v.ref_no,
        expense_for,
        received_by: v.received_by,
        amount_cents: v.amount_cents,
        mode: v.mode.as_str().to_string(),
    })
}

/// Received by's choices: names used on earlier vouchers, newest first (the Employee list comes with 8.1).
pub fn received_names(db: &Db) -> AppResult<Vec<String>> {
    let conn = db.conn();
    let names = conn
        .prepare(
            "SELECT received_by FROM expenses WHERE received_by <> ''
              GROUP BY received_by COLLATE NOCASE ORDER BY MAX(spent_at) DESC LIMIT 200",
        )?
        .query_map([], |r| r.get(0))?
        .collect::<Result<_, _>>()?;
    Ok(names)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::domain::payments::PayMode;

    fn store() -> Db {
        let db = Db::in_memory().unwrap();
        db.conn()
            .execute("INSERT INTO setup_lists (list, name, created_at) VALUES ('expense', 'Light Bill', 0)", [])
            .unwrap();
        db
    }

    fn input(ref_no: &str) -> VoucherInput {
        VoucherInput {
            at: None,
            ref_no: ref_no.into(),
            expense_for: "light bill".into(),
            received_by: "Test Clerk".into(),
            amount_cents: 150_000,
            mode: PayMode::Cash,
            check_no: String::new(),
            check_date: None,
            bank: String::new(),
            particulars: "November".into(),
        }
    }

    #[test]
    fn a_voucher_is_an_expense_with_its_boxes() {
        let db = store();
        let v = save(&db, &input("V-0001")).unwrap();
        assert_eq!(
            (v.expense_for.as_str(), v.amount_cents, v.mode.as_str()),
            ("Light Bill", 150_000, "Cash")
        );
        let (cat, note, by): (String, String, String) = db
            .conn()
            .query_row(
                "SELECT category, note, received_by FROM expenses WHERE id = ?1",
                [v.id],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
            )
            .unwrap();
        assert_eq!(
            (cat.as_str(), note.as_str(), by.as_str()),
            ("Light Bill", "November", "Test Clerk")
        );
        assert_eq!(received_names(&db).unwrap(), vec!["Test Clerk".to_string()]);
    }

    #[test]
    fn ref_no_is_used_once_and_expense_for_comes_from_the_list() {
        let db = store();
        save(&db, &input("V-0001")).unwrap();
        assert_eq!(
            save(&db, &input("v-0001")).unwrap_err().user_message(),
            "Ref. no. v-0001 Already Exist."
        );
        let mut other = input("V-0002");
        other.expense_for = "Snacks".into();
        assert!(
            save(&db, &other)
                .unwrap_err()
                .user_message()
                .contains("+ Add new expense")
        );
        db.conn()
            .execute("UPDATE setup_lists SET active = 0", [])
            .unwrap();
        assert!(
            save(&db, &input("V-0003")).is_err(),
            "a removed description can't be used"
        );
    }
}
