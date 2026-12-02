/**
 * The ONLY file that calls `invoke`. Every Rust command gets one typed function here,
 * so command names and argument shapes live in a single place.
 * Types mirror the Rust structs (serde `rename_all = "camelCase"`).
 */
import { invoke } from "@tauri-apps/api/core";
import { toAppError } from "./errors";

async function call<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  try {
    return await invoke<T>(cmd, args);
  } catch (e) {
    throw toAppError(e);
  }
}

export type AppInfo = { name: string; version: string; logDir: string; dataDir: string };

export const appApi = {
  info: () => call<AppInfo>("app_info"),
};

// SAMPLE feature
export type Task = { id: number; title: string; done: boolean; createdAt: number };

export const tasksApi = {
  list: () => call<Task[]>("task_list"),
  create: (title: string) => call<Task>("task_create", { title }),
  setDone: (id: number, done: boolean) => call<Task>("task_set_done", { id, done }),
  remove: (id: number) => call<void>("task_delete", { id }),
};
