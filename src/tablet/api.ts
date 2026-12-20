/**
 * The tablet's only door to the store PC (8.2): plain `fetch` to the PC's tablet server (`src-tauri/src/lan`).
 * Same shapes as the PC's `src/lib/api.ts`; the session is an HttpOnly cookie the browser keeps.
 */
import type { CartLine, CheckoutInput, Customer, EditInvoice, ProductInput, SalePage, LowStock, PartyRow, Product, ProductPage, Purchase, PurchaseInput, Quote, Sale, StockLedger, User } from "../lib/api";
import { setCommandTransport } from "../lib/api";
import { toAppError, type AppError } from "../lib/errors";

export type Me = { user: User; storeName: string };
export type PastCustomer = { name: string; address: string; lastSaleMs: number | null };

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

// The PC's windows used on the tablet (Customer Sales Entry's Qty box, invoice Discount, Price history) call
// `src/lib/api.ts`: send those commands to the PC's tablet server, as this tablet's staff.
setCommandTransport(<T,>(cmd: string, args?: Record<string, unknown>) => call<T>(`/api/cmd/${cmd}`, { method: "POST", body: args ?? {} }));

const q = (s: string, offset = 0) => `?q=${encodeURIComponent(s)}&offset=${offset}`;

export const tabletApi = {
  me: () => call<Me>("/api/me"),
  logOn: (username: string, password: string) => call<Me>("/api/logon", { method: "POST", body: { username, password } }),
  logOff: () => call<void>("/api/logoff", { method: "POST" }),
  products: (search: string, offset = 0) => call<ProductPage>(`/api/products${q(search, offset)}`),
  /** To do → Count these: items shown for sale whose Stock on Hand is NaN (not counted yet). */
  toCount: (search: string, offset = 0) => call<ProductPage>(`/api/tocount${q(search, offset)}`),
  /** + New item / Edit item (encoders and the admin): saved like Product Entry. */
  saveItem: (input: ProductInput) => call<Product>("/api/item", { method: "POST", body: input }),
  /** The item form's Category and Um choices. */
  itemLists: () => call<{ categories: string[]; units: [string, boolean][] }>("/api/item/lists"),
  /** The next free Item Code of a category. */
  itemCode: (category: string) => call<string>(`/api/item/code?category=${encodeURIComponent(category)}`),
  /** Invoices: the saved invoices of the last 60 days, newest first. */
  invoices: (offset = 0) => call<SalePage>(`/api/invoices${q("", offset)}`),
  /** One saved invoice by its INV REF NO, to fix it. */
  invoice: (invRef: string) => call<EditInvoice>(`/api/invoice?inv=${encodeURIComponent(invRef)}`),
  /** Fix the Qty of an item on a saved invoice (stock follows). */
  editLine: (lineId: number, qty: number, priceCents: number) => call<EditInvoice>("/api/invoice/line", { method: "POST", body: { lineId, qty, priceCents } }),
  /** Take an item off a saved invoice (its Qty goes back to stock). */
  deleteLine: (lineId: number) => call<EditInvoice>("/api/invoice/line/delete", { method: "POST", body: { lineId } }),
  /** + New customer → Add a customer: Company, Address, Contact no. (Code given by itself). */
  addCustomer: (name: string, address: string, contact: string) => call<PartyRow>("/api/customers/new", { method: "POST", body: { name, address, contact } }),
  customers: (search: string) => call<Customer[]>(`/api/customers${q(search)}`),
  /** CUSTOMER picker: who bought most recently first (30 at a time), or the ones matching the search. */
  pastCustomers: (search: string, offset = 0) => call<PastCustomer[]>(`/api/customers/past${q(search, offset)}`),
  quote: (lines: CartLine[]) => call<Quote>("/api/quote", { method: "POST", body: { lines } }),
  checkout: (input: CheckoutInput) => call<Sale>("/api/checkout", { method: "POST", body: input }),
  /** Stock tab: type what is on the shelf (a count). */
  count: (id: number, qty: number, note = "") => call<Product>("/api/stock", { method: "POST", body: { id, qty, note } }),
  low: () => call<LowStock>("/api/low"),
  /** The item's Stock Movement, last 90 days. */
  moves: (id: number) => call<StockLedger>(`/api/moves?id=${id}`),
  suppliers: (search: string, offset = 0) => call<{ items: PartyRow[]; total: number }>(`/api/suppliers${q(search, offset)}`),
  addSupplier: (name: string) => call<PartyRow>("/api/suppliers", { method: "POST", body: { name } }),
  /** Receive tab: a delivery from a supplier (Purchase Entry); stock goes up at once. */
  receive: (input: PurchaseInput) => call<Purchase>("/api/purchase", { method: "POST", body: input }),
};
