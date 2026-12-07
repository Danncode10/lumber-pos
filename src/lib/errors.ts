/** Mirrors `AppError` in src-tauri/src/error.rs (serialized as `{ kind, message }`). */
/** `logged_off`: nobody is logged on (the Log on window shows); `denied`: the staff's level may not do it. */
export type AppErrorKind = "invalid" | "not_found" | "logged_off" | "denied" | "db" | "io" | "internal";

export type AppError = { kind: AppErrorKind; message: string };

const KINDS: readonly AppErrorKind[] = ["invalid", "not_found", "logged_off", "denied", "db", "io", "internal"];

/** Turn anything thrown by `invoke` (or a plugin) into an AppError the UI can show. */
export function toAppError(e: unknown): AppError {
  if (e && typeof e === "object" && "kind" in e && "message" in e) {
    const { kind, message } = e as { kind: unknown; message: unknown };
    if (typeof message === "string" && KINDS.includes(kind as AppErrorKind)) {
      return { kind: kind as AppErrorKind, message };
    }
  }
  // Plugin errors are plain strings; never show a raw stack to the user.
  console.error(e);
  return { kind: "internal", message: "Something went wrong. Please try again." };
}
