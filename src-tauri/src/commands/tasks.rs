//! SAMPLE feature commands. Thin wrappers over `db::tasks`.

use crate::db::{Db, tasks};
use crate::domain::tasks::Task;
use crate::error::AppResult;
use tauri::State;

#[tauri::command]
pub async fn task_list(db: State<'_, Db>) -> AppResult<Vec<Task>> {
    tasks::list(&db)
}

#[tauri::command]
pub async fn task_create(db: State<'_, Db>, title: String) -> AppResult<Task> {
    tasks::create(&db, &title)
}

#[tauri::command]
pub async fn task_set_done(db: State<'_, Db>, id: i64, done: bool) -> AppResult<Task> {
    tasks::set_done(&db, id, done)
}

#[tauri::command]
pub async fn task_delete(db: State<'_, Db>, id: i64) -> AppResult<()> {
    tasks::delete(&db, id)
}
