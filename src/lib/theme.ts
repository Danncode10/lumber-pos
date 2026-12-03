/**
 * Light / dark / system look. Saved on this computer (each till can choose its own) and applied
 * before the first render, so the window never flashes the wrong colors.
 * The CSS only knows `data-theme="light"` or `"dark"` on <html>; "system" is resolved here and
 * follows the computer's setting while the app is open.
 */
import { getCurrentWindow } from "@tauri-apps/api/window";

export type ThemeChoice = "system" | "light" | "dark";
export const THEME_CHOICES: { id: ThemeChoice; label: string }[] = [
  { id: "system", label: "Same as computer" },
  { id: "light", label: "Light" },
  { id: "dark", label: "Dark" },
];

const KEY = "lumber-pos.theme";
const media = () => window.matchMedia?.("(prefers-color-scheme: light)");

export function savedTheme(): ThemeChoice {
  try {
    const v = localStorage.getItem(KEY);
    return v === "light" || v === "dark" ? v : "system";
  } catch {
    return "system";
  }
}

const resolve = (choice: ThemeChoice): "light" | "dark" => (choice === "system" ? (media()?.matches ? "light" : "dark") : choice);

function paint(choice: ThemeChoice) {
  document.documentElement.dataset.theme = resolve(choice);
  // Title bar of the window too. Outside the desktop app (tests, a browser) there is no window.
  try {
    getCurrentWindow()
      .setTheme(choice === "system" ? null : choice)
      .catch(() => {});
  } catch {
    // Not running inside the app window.
  }
}

let stopFollowing: (() => void) | null = null;

/** Apply a choice now and remember it on this computer. */
export function applyTheme(choice: ThemeChoice, save = true) {
  if (save) {
    try {
      localStorage.setItem(KEY, choice);
    } catch {
      // Storage full or blocked: the look still changes for this session.
    }
  }
  stopFollowing?.();
  stopFollowing = null;
  paint(choice);
  const m = media();
  if (choice === "system" && m) {
    const onChange = () => paint("system");
    m.addEventListener("change", onChange);
    stopFollowing = () => m.removeEventListener("change", onChange);
  }
}
