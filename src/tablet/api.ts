/**
 * The tablet's only door to the store PC (8.2): plain `fetch` to the PC's tablet server (`src-tauri/src/lan`).
 * Same shapes as the PC's `src/lib/api.ts`; the session is an HttpOnly cookie the browser keeps.
 */
import type { CartLine, CheckoutInput, Customer, ProductPage, Quote, Sale, User } from "../lib/api";
import { toAppError, type AppError } from "../lib/errors";

export type Me = { user: User; storeName: string };

/** Fired when the PC says the tablet isn't logged on any more (disconnected, staff removed, PC restarted). */
export const TABLET_LOGGED_OFF = "tablet:logged-off";

async function call<T>(path: string, init?: { method?: "GET" | "POST"; body?: unknown }): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method: init?.method ?? "GET",
      credentials: "same-origin",
      headers: init?.body === undefined ? {} : { "Content-Type": "application/json" },
      ...(init?.body === undefined ? {} : { body: JSON.stringify(init.body) }),
    });
  } catch {
    throw { kind: "io", message: "Can't reach the store PC. Check the Wi-Fi, and that the program is open on the PC." } satisfies AppError;
  }
  if (res.status === 204) return undefined as T;
  const data: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const err = toAppError(data);
    if (err.kind === "logged_off") window.dispatchEvent(new Event(TABLET_LOGGED_OFF));
    throw err;
  }
  return data as T;
}

const q = (s: string, offset = 0) => `?q=${encodeURIComponent(s)}&offset=${offset}`;

export const tabletApi = {
  me: () => call<Me>("/api/me"),
  logOn: (username: string, password: string) => call<Me>("/api/logon", { method: "POST", body: { username, password } }),
  logOff: () => call<void>("/api/logoff", { method: "POST" }),
  products: (search: string, offset = 0) => call<ProductPage>(`/api/products${q(search, offset)}`),
  customers: (search: string) => call<Customer[]>(`/api/customers${q(search)}`),
  quote: (lines: CartLine[]) => call<Quote>("/api/quote", { method: "POST", body: { lines } }),
  checkout: (input: CheckoutInput) => call<Sale>("/api/checkout", { method: "POST", body: input }),
};
