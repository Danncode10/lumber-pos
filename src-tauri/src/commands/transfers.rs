//! Transaction → Stock Transfer - Delivery Item In / Item Out, Edit /Delete Stock Transfer. Thin wrappers.

use super::auth::{Session, note, note_change};
use crate::db::Db;
use crate::db::activity::{Thing, look};
use crate::db::transfers::{self, Transfer, TransferHeadInput, TransferLineInput, TransferPage};
use crate::domain::transfers::{Direction, TransferInput};
use crate::error::AppResult;
use tauri::State;

/// The username Stock Movement shows as Encoder.
fn who(session: &Session) -> String {
    session.user().map(|u| u.username).unwrap_or_default()
}

#[tauri::command]
pub async fn transfer_next_ref(db: State<'_, Db>, direction: Direction) -> AppResult<String> {
    transfers::next_ref(&db, direction)
}

#[tauri::command]
pub async fn transfer_save(
    db: State<'_, Db>,
    session: State<'_, Session>,
    input: TransferInput,
) -> AppResult<Transfer> {
    let out = transfers::save(&db, &input, &who(&session));
    note(&db, &session, &out, "Stock Transfer saved", |r| {
        let now = look(&db, Thing::Transfer(r.id));
        let text = format!("{} · {} items", now.text(), r.lines.len());
        now.added().saying(text)
    });
    out
}

#[tauri::command]
pub async fn transfer_list(
    db: State<'_, Db>,
    direction: Option<Direction>,
    query: String,
    offset: i64,
    limit: i64,
) -> AppResult<TransferPage> {
    transfers::list(&db, direction, &query, offset, limit)
}

#[tauri::command]
pub async fn transfer_find(db: State<'_, Db>, no: String) -> AppResult<Transfer> {
    transfers::find(&db, &no)
}

#[tauri::command]
pub async fn transfer_line(
    db: State<'_, Db>,
    session: State<'_, Session>,
    line: TransferLineInput,
) -> AppResult<Transfer> {
    let before = look(&db, Thing::TransferLine(line.item_id));
    let out = transfers::update_line(&db, &line, &who(&session));
    note_change(
        &db,
        &session,
        &out,
        "Stock Transfer item changed",
        &before,
        Thing::TransferLine(line.item_id),
    );
    out
}

#[tauri::command]
pub async fn transfer_delete_line(
    db: State<'_, Db>,
    session: State<'_, Session>,
    item_id: i64,
) -> AppResult<Option<Transfer>> {
    let before = look(&db, Thing::TransferLine(item_id));
    let out = transfers::delete_line(&db, item_id, &who(&session));
    note(&db, &session, &out, "Stock Transfer item deleted", |_| {
        before.gone()
    });
    out
}

#[tauri::command]
pub async fn transfer_delete_all(
    db: State<'_, Db>,
    session: State<'_, Session>,
    transfer_id: i64,
) -> AppResult<()> {
    let before = look(&db, Thing::Transfer(transfer_id));
    let out = transfers::delete_all(&db, transfer_id, &who(&session));
    note(&db, &session, &out, "Stock Transfer deleted", |_| {
        before.gone()
    });
    out
}

#[tauri::command]
pub async fn transfer_header(
    db: State<'_, Db>,
    session: State<'_, Session>,
    head: TransferHeadInput,
) -> AppResult<Transfer> {
    let before = look(&db, Thing::Transfer(head.transfer_id));
    let out = transfers::update_head(&db, &head);
    note_change(
        &db,
        &session,
        &out,
        "Stock Transfer changed",
        &before,
        Thing::Transfer(head.transfer_id),
    );
    out
}
