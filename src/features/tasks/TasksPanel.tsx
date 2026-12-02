/**
 * SAMPLE feature UI. Shows the states every screen needs:
 * loading, error (with retry), empty, list, and a disabled form while saving.
 */
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { tasksApi, type Task } from "../../lib/api";
import type { AppError } from "../../lib/errors";
import { ErrorBanner } from "../../components/ErrorBanner";

const MAX_TITLE = 200; // keep in sync with MAX_TITLE_CHARS in src-tauri/src/domain/tasks.rs

export function TasksPanel() {
  const [tasks, setTasks] = useState<Task[] | null>(null);
  const [error, setError] = useState<AppError | null>(null);
  const [title, setTitle] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      setTasks(await tasksApi.list());
    } catch (e) {
      setError(e as AppError);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  /** Run a change, then reload the list. Errors show in the banner; input is kept. */
  const mutate = async (fn: () => Promise<unknown>) => {
    setSaving(true);
    setError(null);
    try {
      await fn();
      setTasks(await tasksApi.list());
      return true;
    } catch (e) {
      setError(e as AppError);
      return false;
    } finally {
      setSaving(false);
    }
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (await mutate(() => tasksApi.create(title))) setTitle("");
  };

  return (
    <section className="panel" aria-labelledby="tasks-title">
      <header className="panel__head">
        <h1 id="tasks-title">Tasks</h1>
        <p className="muted">Sample feature. Replace it with your app's first screen.</p>
      </header>

      <form className="row" onSubmit={onSubmit}>
        <label htmlFor="task-title" className="sr-only">
          New task
        </label>
        <input
          id="task-title"
          className="input"
          placeholder="Add a task…"
          value={title}
          maxLength={MAX_TITLE}
          onChange={(e) => setTitle(e.target.value)}
          disabled={saving}
        />
        <button className="btn btn--primary" type="submit" disabled={saving || !title.trim()}>
          Add
        </button>
      </form>

      {error && <ErrorBanner error={error} onRetry={tasks === null ? load : undefined} />}

      {tasks === null && !error && <p className="muted" role="status">Loading…</p>}

      {tasks?.length === 0 && (
        <div className="empty">
          <p>No tasks yet.</p>
          <p className="muted">Add one above to see it saved in the local database.</p>
        </div>
      )}

      {tasks && tasks.length > 0 && (
        <ul className="list">
          {tasks.map((t) => (
            <li key={t.id} className={`list__item${t.done ? " is-done" : ""}`}>
              <label className="check">
                <input
                  type="checkbox"
                  checked={t.done}
                  disabled={saving}
                  onChange={() => void mutate(() => tasksApi.setDone(t.id, !t.done))}
                />
                <span>{t.title}</span>
              </label>
              <button
                className="btn btn--ghost"
                aria-label={`Delete "${t.title}"`}
                disabled={saving}
                onClick={() => void mutate(() => tasksApi.remove(t.id))}
              >
                Delete
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
