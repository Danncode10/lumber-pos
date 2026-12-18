//! Setup → Customer / Supplier. Thin wrappers over `db::parties`.

use super::auth::{Session, note, note_by, note_change};
use crate::db::Db;
use crate::db::activity::{Thing, look};
use crate::db::parties::{self, PartyPage, PartyRow};
use crate::db::users::User;
use crate::domain::parties::{Party, PartyInput};
use crate::error::AppResult;
use tauri::State;

#[tauri::command]
pub async fn parties_list(
    db: State<'_, Db>,
    party: Party,
    query: String,
    offset: i64,
    limit: i64,
) -> AppResult<PartyPage> {
    parties::list(&db, party, &query, offset, limit)
}

/// The sparkle in the Code box: the next free number, to show before saving.
#[tauri::command]
pub async fn parties_next_code(db: State<'_, Db>, party: Party) -> AppResult<String> {
    parties::free_code(&db, party)
}

#[tauri::command]
pub async fn parties_save(
    db: State<'_, Db>,
    session: State<'_, Session>,
    party: Party,
    input: PartyInput,
) -> AppResult<PartyRow> {
    let (added, changed) = match party {
        Party::Customer => ("Customer added", "Customer changed"),
        Party::Supplier => ("Supplier added", "Supplier changed"),
    };
    let thing = |id| Thing::Party(party, id);
    let before = input.id.map(|id| look(&db, thing(id)));
    let out = parties::save(&db, party, &input);
    match (&before, input.id) {
        (Some(before), Some(id)) => {
            note_change(&db, &session, &out, changed, before, thing(id));
        }
        _ => note(&db, &session, &out, added, |r| {
            look(&db, thing(r.id)).added()
        }),
    }
    out
}

/// A new supplier or customer added by `user` on a tablet ("+ Add supplier" in the Receive tab, owner 2026-12-18).
pub fn party_add_as(db: &Db, user: &User, party: Party, name: &str) -> AppResult<PartyRow> {
    party_new_as(db, user, party, name, "", "")
}

/// A new customer or supplier with its Address and Contact no. (the tablet's **Add a customer**), logged as added.
pub fn party_new_as(
    db: &Db,
    user: &User,
    party: Party,
    name: &str,
    address: &str,
    contact: &str,
) -> AppResult<PartyRow> {
    let input = PartyInput {
        id: None,
        code: String::new(),
        name: name.to_string(),
        address: address.to_string(),
        contact: contact.to_string(),
        credit_limit_cents: 0,
    };
    let out = parties::save(db, party, &input);
    let added = match party {
        Party::Customer => "Customer added",
        Party::Supplier => "Supplier added",
    };
    note_by(db, Some(user), &out, added, |r| {
        look(db, Thing::Party(party, r.id)).added()
    });
    out
}

#[tauri::command]
pub async fn parties_hide(
    db: State<'_, Db>,
    session: State<'_, Session>,
    party: Party,
    id: i64,
) -> AppResult<()> {
    let before = look(&db, Thing::Party(party, id));
    let out = parties::hide(&db, party, id);
    let action = match party {
        Party::Customer => "Customer deleted",
        Party::Supplier => "Supplier deleted",
    };
    note(&db, &session, &out, action, |()| before.gone());
    out
}
