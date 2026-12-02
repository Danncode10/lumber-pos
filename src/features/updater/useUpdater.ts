/**
 * Auto-update: checks the signed `latest.json` on GitHub Releases (endpoint in
 * src-tauri/tauri.conf.json → plugins.updater). See docs/UPDATES.md.
 *
 * Checks happen on launch, every few hours, and as soon as the internet comes back,
 * so a client who was offline sees the update the moment they reconnect.
 * Only the app version and OS are sent; no user data.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { check, type Update } from "@tauri-apps/plugin-updater";
import { relaunch } from "@tauri-apps/plugin-process";

const AUTO_CHECK_EVERY_MS = 6 * 60 * 60 * 1000;

export type UpdateStatus =
  | { kind: "idle" }
  | { kind: "checking" }
  | { kind: "up-to-date" }
  | { kind: "available"; update: Update }
  | { kind: "installing"; update: Update; percent: number | null }
  | { kind: "error"; message: string };

export function useUpdater() {
  const [status, setStatus] = useState<UpdateStatus>({ kind: "idle" });
  const busy = useRef(false);

  /** `silent` = background check: no spinner, failures stay quiet (offline, no release yet). */
  const checkNow = useCallback(async (silent = false) => {
    if (busy.current) return;
    busy.current = true;
    if (!silent) setStatus({ kind: "checking" });
    try {
      const update = await check();
      setStatus((prev) => {
        if (update) return { kind: "available", update };
        // A silent check must not cover up an update the user already dismissed.
        return silent && prev.kind === "available" ? prev : { kind: "up-to-date" };
      });
    } catch (e) {
      if (silent) setStatus((prev) => (prev.kind === "checking" ? { kind: "idle" } : prev));
      else setStatus({ kind: "error", message: "Couldn't check for updates. Are you online?" });
      console.warn("update check failed", e);
    } finally {
      busy.current = false;
    }
  }, []);

  const install = useCallback(async (update: Update) => {
    let total = 0;
    let done = 0;
    setStatus({ kind: "installing", update, percent: null });
    try {
      await update.downloadAndInstall((ev) => {
        if (ev.event === "Started") total = ev.data.contentLength ?? 0;
        if (ev.event === "Progress") {
          done += ev.data.chunkLength;
          setStatus({
            kind: "installing",
            update,
            percent: total ? Math.min(100, Math.round((done / total) * 100)) : null,
          });
        }
      });
      await relaunch();
    } catch (e) {
      console.error("update install failed", e);
      setStatus({ kind: "error", message: "The update couldn't be installed. Check your internet and try again." });
    }
  }, []);

  useEffect(() => {
    // Dev builds have no release to compare against; check manually from About if needed.
    if (import.meta.env.DEV) return;
    const auto = () => void checkNow(true);
    auto();
    const timer = window.setInterval(auto, AUTO_CHECK_EVERY_MS);
    window.addEventListener("online", auto);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("online", auto);
    };
  }, [checkNow]);

  return { status, checkNow, install };
}
