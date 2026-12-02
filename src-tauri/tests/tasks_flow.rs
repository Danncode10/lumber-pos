//! Integration test: uses the library's public API the same way the commands do,
//! against a real database file (not in-memory), including reopening it.

use lumber_pos_lib::db::{Db, tasks};

#[test]
fn tasks_survive_an_app_restart() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("app.db");

    let id = {
        let db = Db::open(&path).unwrap();
        let t = tasks::create(&db, "ship v1").unwrap();
        tasks::set_done(&db, t.id, true).unwrap();
        t.id
    };

    let db = Db::open(&path).unwrap();
    let t = tasks::get(&db, id).unwrap();
    assert_eq!(t.title, "ship v1");
    assert!(t.done);
}
