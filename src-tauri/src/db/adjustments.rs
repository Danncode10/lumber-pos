//! Transaction → Payment Adjustment ▸ Customer / Supplier: Adjustment + / - and Edit/Delete (the old `adjpyc1/2`,
//! `adjpys1/2`, `edaplc1`, `edapls1`). An adjustment changes what the customer / supplier owes (Avail. Balance),
//! not any one invoice.

use super::{Db, now_ms};
use crate::domain::adjustments::{AdjKind, AdjustmentInput, clean};
use crate::domain::money::Cents;
use crate::domain::parties::Party;
use crate::error::{AppError, AppResult};
use rusqlite::{Connection, OptionalExtension, params};
use serde::Serialize;

/// One row: Trandate | Inv. no | Customer | Amount | Description (+ Adjust Type).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Adjustment {
    pub id: i64,
    pub party: Party,
    pub party_id: i64,
    pub party_name: String,
    pub kind: AdjKind,
    pub at: i64,
    pub ref_no: String,
    pub description: String,
    pub amount_cents: Cents,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AdjustmentPage {
    pub items: Vec<Adjustment>,
    pub total: i64,
}

const MAX_PAGE: i64 = 200;
const COLS: &str = "id, party, party_id, party_name, kind, at, ref_no, description, amount_cents";

fn row(r: &rusqlite::Row<'_>) -> rusqlite::Result<Adjustment> {
    let party: String = r.get(1)?;
    Ok(Adjustment {
        id: r.get(0)?,
        party: if party == "supplier" {
            Party::Supplier
        } else {
            Party::Customer
        },
        party_id: r.get(2)?,
        party_name: r.get(3)?,
        kind: AdjKind::parse(&r.get::<_, String>(4)?),
        at: r.get(5)?,
        ref_no: r.get(6)?,
        description: r.get(7)?,
        amount_cents: r.get(8)?,
    })
}

fn get_with(conn: &Connection, id: i64) -> AppResult<Adjustment> {
    conn.query_row(
        &format!("SELECT {COLS} FROM adjustments WHERE id = ?1"),
        [id],
        row,
    )
    .optional()?
    .ok_or_else(|| AppError::not_found("That adjustment is no longer saved: search again."))
}

fn ref_free(
    conn: &Connection,
    party: Party,
    party_id: i64,
    ref_no: &str,
    except: i64,
) -> AppResult<()> {
    let used: Option<i64> = conn
        .query_row(
            "SELECT id FROM adjustments WHERE party = ?1 AND party_id = ?2 AND ref_no = ?3 COLLATE NOCASE AND id <> ?4",
            params![party.as_str(), party_id, ref_no, except],
            |r| r.get(0),
        )
        .optional()?;
    match used {
        Some(_) => Err(AppError::invalid(format!(
            "Inv No. {ref_no} Already Exist."
        ))),
        None => Ok(()),
    }
}

/// Save (their Start → Save).
pub fn save(db: &Db, input: &AdjustmentInput) -> AppResult<Adjustment> {
    let now = now_ms();
    let c = clean(input, now)?;
    let mut conn = db.conn();
    let tx = conn.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
    let name = super::payments::name_of(&tx, input.party, input.party_id)?;
    ref_free(&tx, input.party, input.party_id, &c.ref_no, 0)?;
    tx.execute(
        "INSERT INTO adjustments (party, party_id, party_name, kind, at, ref_no, description, amount_cents, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
        params![input.party.as_str(), input.party_id, name, input.kind.as_str(), c.at, c.ref_no, c.description, input.amount_cents, now],
    )?;
    let a = get_with(&tx, tx.last_insert_rowid())?;
    tx.commit()?;
    log::info!("adjustment {} saved", a.id);
    Ok(a)
}

/// Edit/Delete's grid: newest first; Search matches the name, Inv. no or Description.
pub fn list(
    db: &Db,
    party: Party,
    query: &str,
    offset: i64,
    limit: i64,
) -> AppResult<AdjustmentPage> {
    let conn = db.conn();
    let pattern = format!(
        "%{}%",
        query
            .trim()
            .replace('\\', "\\\\")
            .replace('%', "\\%")
            .replace('_', "\\_")
    );
    let filter =
        "party = ?1 AND (?2 = '%%' OR party_name LIKE ?2 ESCAPE '\\' OR ref_no LIKE ?2 ESCAPE '\\'
                  OR description LIKE ?2 ESCAPE '\\')";
    let total: i64 = conn.query_row(
        &format!("SELECT COUNT(*) FROM adjustments WHERE {filter}"),
        params![party.as_str(), pattern],
        |r| r.get(0),
    )?;
    let items = conn
        .prepare(&format!("SELECT {COLS} FROM adjustments WHERE {filter} ORDER BY at DESC, id DESC LIMIT ?3 OFFSET ?4"))?
        .query_map(params![party.as_str(), pattern, limit.clamp(1, MAX_PAGE), offset.max(0)], row)?
        .collect::<Result<_, _>>()?;
    Ok(AdjustmentPage { items, total })
}

/// Update: Date, Inv No., Description, Adjust (amount) and Adjust Type. The customer / supplier stays.
pub fn update(db: &Db, id: i64, input: &AdjustmentInput) -> AppResult<Adjustment> {
    let c = clean(input, now_ms())?;
    let mut conn = db.conn();
    let tx = conn.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate)?;
    let before = get_with(&tx, id)?;
    if before.party != input.party {
        return Err(AppError::not_found(
            "That adjustment is no longer saved: search again.",
        ));
    }
    ref_free(&tx, before.party, before.party_id, &c.ref_no, id)?;
    tx.execute(
        "UPDATE adjustments SET kind = ?2, at = ?3, ref_no = ?4, description = ?5, amount_cents = ?6 WHERE id = ?1",
        params![id, input.kind.as_str(), c.at, c.ref_no, c.description, input.amount_cents],
    )?;
    let a = get_with(&tx, id)?;
    tx.commit()?;
    log::info!("adjustment {id} updated");
    Ok(a)
}

pub fn delete(db: &Db, party: Party, id: i64) -> AppResult<()> {
    let n = db.conn().execute(
        "DELETE FROM adjustments WHERE id = ?1 AND party = ?2",
        params![id, party.as_str()],
    )?;
    if n == 0 {
        return Err(AppError::not_found(
            "That adjustment is no longer saved: search again.",
        ));
    }
    log::info!("adjustment {id} deleted");
    Ok(())
}

/// Plus less Less, for one customer / supplier's Avail. Balance.
pub(crate) fn net_with(conn: &Connection, party: Party, party_id: i64) -> AppResult<Cents> {
    Ok(conn.query_row(
        "SELECT COALESCE(SUM(CASE kind WHEN 'plus' THEN amount_cents ELSE -amount_cents END), 0)
           FROM adjustments WHERE party = ?1 AND party_id = ?2",
        params![party.as_str(), party_id],
        |r| r.get(0),
    )?)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::payments::{
        owed,
        tests::{charge, store},
    };

    fn adj(cid: i64, kind: AdjKind, ref_no: &str, amount: Cents) -> AdjustmentInput {
        AdjustmentInput {
            party: Party::Customer,
            party_id: cid,
            kind,
            at: None,
            ref_no: ref_no.into(),
            description: "Interest".into(),
            amount_cents: amount,
        }
    }

    #[test]
    fn plus_and_less_change_the_balance() {
        let db = store();
        let (_, cid) = charge(&db, "T0001", 2.0); // 530
        save(&db, &adj(cid, AdjKind::Plus, "INT-1", 15_000)).unwrap();
        save(&db, &adj(cid, AdjKind::Minus, "LESS-1", 5_000)).unwrap();
        assert_eq!(
            owed(&db, Party::Customer, cid).unwrap().balance_cents,
            63_000
        );
        let page = list(&db, Party::Customer, "", 0, 50).unwrap();
        assert_eq!(
            page.items
                .iter()
                .map(|a| a.ref_no.as_str())
                .collect::<Vec<_>>(),
            vec!["LESS-1", "INT-1"]
        );
        assert_eq!(page.items[0].party_name, "Sample Builders");
        assert_eq!(list(&db, Party::Customer, "int-", 0, 50).unwrap().total, 1);
        assert_eq!(list(&db, Party::Supplier, "", 0, 50).unwrap().total, 0);
    }

    #[test]
    fn inv_no_once_per_customer_and_unknown_customer_refused() {
        let db = store();
        let (_, cid) = charge(&db, "T0001", 2.0);
        save(&db, &adj(cid, AdjKind::Plus, "INT-1", 15_000)).unwrap();
        let err = save(&db, &adj(cid, AdjKind::Minus, "int-1", 100))
            .unwrap_err()
            .user_message();
        assert_eq!(err, "Inv No. int-1 Already Exist.");
        assert!(save(&db, &adj(999, AdjKind::Plus, "X", 100)).is_err());
    }

    #[test]
    fn update_and_delete_follow_in_the_balance() {
        let db = store();
        let (_, cid) = charge(&db, "T0001", 2.0); // 530
        let a = save(&db, &adj(cid, AdjKind::Plus, "INT-1", 15_000)).unwrap();
        let b = save(&db, &adj(cid, AdjKind::Plus, "INT-2", 1_000)).unwrap();
        let after = update(&db, a.id, &adj(cid, AdjKind::Minus, "LESS-1", 3_000)).unwrap();
        assert_eq!(
            (after.kind, after.ref_no.as_str()),
            (AdjKind::Minus, "LESS-1")
        );
        assert_eq!(
            owed(&db, Party::Customer, cid).unwrap().balance_cents,
            51_000
        );
        assert!(
            update(&db, a.id, &adj(cid, AdjKind::Minus, "INT-2", 3_000))
                .unwrap_err()
                .user_message()
                .contains("Already Exist")
        );
        assert!(delete(&db, Party::Supplier, b.id).is_err());
        delete(&db, Party::Customer, b.id).unwrap();
        assert_eq!(
            owed(&db, Party::Customer, cid).unwrap().balance_cents,
            50_000
        );
    }
}
