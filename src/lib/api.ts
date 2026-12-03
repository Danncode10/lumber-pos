/**
 * The ONLY file that calls `invoke`. Every Rust command gets one typed function here.
 * Types mirror the Rust structs (serde `rename_all = "camelCase"`). Money is always centavos.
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

// ── Products ────────────────────────────────────────────────────────────────
export type LumberSpec = { thicknessIn: number; widthIn: number; lengthFt: number; rateCents: number };
export type LumberQuote = { boardFeet: number; piecePriceCents: number };

export type Product = {
  id: number;
  sku: string;
  name: string;
  category: string;
  unit: string;
  priceCents: number;
  costCents: number;
  stock: number;
  reorderLevel: number;
  lumber: LumberSpec | null;
  active: boolean;
  lowStock: boolean;
};

export type ProductInput = {
  id: number | null;
  sku: string;
  name: string;
  category: string;
  unit: string;
  priceCents: number;
  costCents: number;
  reorderLevel: number;
  initialStock: number;
  lumber: LumberSpec | null;
};

export type StockReason = "receive" | "count";

export const productsApi = {
  list: (query: string, includeInactive = false) => call<Product[]>("products_list", { query, includeInactive }),
  lowStock: () => call<Product[]>("products_low_stock"),
  save: (input: ProductInput) => call<Product>("product_save", { input }),
  setActive: (id: number, active: boolean) => call<Product>("product_set_active", { id, active }),
  changeStock: (id: number, reason: StockReason, qty: number, note: string) =>
    call<Product>("stock_change", { id, reason, qty, note }),
  lumberQuote: (spec: LumberSpec) => call<LumberQuote>("lumber_quote", { spec }),
  units: () => call<[string, boolean][]>("units_list"),
  /** A free item code for the category, like "LUM-0004". */
  suggestSku: (category: string) => call<string>("product_suggest_sku", { category }),
};

export const categoriesApi = {
  list: () => call<string[]>("categories_list"),
  /** Adds the category and returns its stored name (an existing one in another case is reused). */
  add: (name: string) => call<string>("category_add", { name }),
};

// ── Selling ─────────────────────────────────────────────────────────────────
export type CartLine = { productId: number; qty: number };
export type Discount = { kind: "none" | "percent" | "amount"; value: number };
export type PaymentMethod = "Cash" | "GCash" | "Maya" | "Card" | "BankTransfer";
export type Payment = { method: PaymentMethod; tenderedCents: number; reference: string };

export type Totals = {
  subtotalCents: number;
  discountCents: number;
  totalCents: number;
  vatableCents: number;
  vatCents: number;
};

export type QuoteLine = {
  productId: number;
  sku: string;
  name: string;
  unit: string;
  qty: number;
  priceCents: number;
  lineTotalCents: number;
  stock: number;
};

export type Quote = { lines: QuoteLine[]; totals: Totals };

export type SaleItem = {
  sku: string;
  name: string;
  unit: string;
  qty: number;
  priceCents: number;
  lineTotalCents: number;
};

export type Sale = {
  id: number;
  receiptNo: string;
  createdAt: number;
  customer: string;
  totals: Totals;
  paymentMethod: PaymentMethod;
  tenderedCents: number;
  changeCents: number;
  reference: string;
  itemCount: number;
  items: SaleItem[];
};

export type Summary = {
  count: number;
  totalCents: number;
  vatCents: number;
  discountCents: number;
  byMethod: { method: PaymentMethod; count: number; totalCents: number }[];
};

export type CheckoutInput = { lines: CartLine[]; discount: Discount; payment: Payment; customer: string };

export const salesApi = {
  quote: (lines: CartLine[], discount: Discount) => call<Quote>("cart_quote", { lines, discount }),
  checkout: (input: CheckoutInput) => call<Sale>("sale_checkout", { input }),
  get: (id: number) => call<Sale>("sale_get", { id }),
  list: (fromMs: number, toMs: number) => call<Sale[]>("sales_list", { fromMs, toMs }),
  summary: (fromMs: number, toMs: number) => call<Summary>("sales_summary", { fromMs, toMs }),
};

// ── Store ───────────────────────────────────────────────────────────────────
export type StoreSettings = {
  storeName: string;
  address: string;
  tin: string;
  phone: string;
  receiptFooter: string;
};

export const storeApi = {
  get: () => call<StoreSettings>("store_get"),
  set: (settings: StoreSettings) => call<StoreSettings>("store_set", { settings }),
};
