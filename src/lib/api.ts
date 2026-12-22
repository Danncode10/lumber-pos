/**
 * The ONLY file that calls `invoke`. Every Rust command gets one typed function here.
 * Types mirror the Rust structs (serde `rename_all = "camelCase"`). Money is always centavos.
 */
import { invoke } from "@tauri-apps/api/core";
import { toAppError } from "./errors";

/**
 * How a command reaches Rust: `invoke` on the PC. The tablet page (8.2) sets its own, which sends the same command
 * and arguments to the PC's tablet server (`/api/cmd/<command>`), so the PC's windows work on the tablet as they are.
 */
type Transport = <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
let transport: Transport = (cmd, args) => invoke(cmd, args);
export function setCommandTransport(t: Transport) {
  transport = t;
}

async function call<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  try {
    return await transport<T>(cmd, args);
  } catch (e) {
    const err = toAppError(e);
    // Logged off (8.1): the Log on window takes over (AuthGate listens).
    if (err.kind === "logged_off") window.dispatchEvent(new Event(LOGGED_OFF));
    throw err;
  }
}

/** The event `call` sends when Rust says nobody is logged on. */
export const LOGGED_OFF = "lumber:logged-off";

// ── Log on (8.1) ─────────────────────────────────────────────────────────────
export type Level = "admin" | "encoder" | "cashier";
export const LEVELS: { value: Level; label: string }[] = [
  { value: "admin", label: "Admin" },
  { value: "encoder", label: "Encoder" },
  { value: "cashier", label: "Cashier" },
];
export const RANK: Record<Level, number> = { cashier: 0, encoder: 1, admin: 2 };
export type User = { id: number; username: string; staffName: string; level: Level };
export type UserInput = { username: string; staffName: string; level: Level; password: string; confirm: string };
export type AuthStatus = { needsSetup: boolean; user: User | null };

export const authApi = {
  status: () => call<AuthStatus>("auth_status"),
  /** First start: the administrator (logs on as them). */
  setup: (input: UserInput) => call<User>("auth_setup", { input }),
  logOn: (username: string, password: string) => call<User>("auth_log_on", { username, password }),
  logOff: () => call<void>("auth_log_off"),
};

// ── Tablets on the shop Wi-Fi (8.2) ──────────────────────────────────────────
export type Device = { id: number; name: string; address: string; username: string; staffName: string; sinceMs: number; lastSeenMs: number; online: boolean };
/** `address`: what to open on a tablet (null when the PC has no network); `problem`: why it isn't running. */
export type LanStatus = { enabled: boolean; running: boolean; port: number; address: string | null; problem: string | null; devices: Device[] };

/** A device that has logged on (one per device, address and staff), from the activity log. */
export type DeviceUse = { name: string; address: string; username: string; staffName: string; times: number; firstMs: number; lastMs: number };

export const lanApi = {
  status: () => call<LanStatus>("lan_status"),
  set: (enabled: boolean, port: number) => call<LanStatus>("lan_set", { enabled, port }),
  disconnect: (id: number) => call<LanStatus>("lan_disconnect", { id }),
  history: () => call<DeviceUse[]>("lan_history"),
};

/** Setup → Employee (their Username Entry). Admin only. */
export const usersApi = {
  list: () => call<User[]>("users_list"),
  create: (input: UserInput) => call<User>("users_create", { input }),
  update: (id: number, input: UserInput) => call<User>("users_update", { id, input }),
  remove: (id: number) => call<void>("users_remove", { id }),
};

export type AppInfo = { name: string; version: string; logDir: string; dataDir: string };

export const appApi = {
  info: () => call<AppInfo>("app_info"),
  /** Utility → Exit (F12): close the program. */
  exit: () => call<void>("app_exit"),
};

// ── Products ────────────────────────────────────────────────────────────────
export type LumberSpec = { thicknessIn: number; widthIn: number; lengthFt: number; rateCents: number };
export type LumberQuote = { boardFeet: number; piecePriceCents: number };
/** What the customer pays for a typed price, and the VAT inside it. */
export type PriceSplit = { shelfCents: number; vatableCents: number; vatCents: number };

export type Product = {
  id: number;
  sku: string;
  name: string;
  category: string;
  unit: string;
  /** Shelf price, VAT included. */
  priceCents: number;
  /** False when the owner typed the price without VAT (12% was added on saving). */
  priceHasVat: boolean;
  /** The price as typed (before VAT if priceHasVat is false); for lumber, the price per board foot. */
  typedPriceCents: number;
  costCents: number;
  stock: number;
  reorderLevel: number;
  /** False = NaN: "Warn when stock is at or below" was never set (imported items); no warning until it is typed. */
  reorderSet: boolean;
  lumber: LumberSpec | null;
  active: boolean;
  lowStock: boolean;
  /** Credit, Price A, Price B with VAT (0 = not set): Terms 30 Days, Terms 60 Days, wholesale. */
  levels: PriceLevels;
  /** The same, as typed (before VAT when priceHasVat is false). */
  typedLevels: PriceLevels;
  /** Stante Location: the shelf or rack (FRONT003…). "" = not set. */
  location: string;
  /** False = NaN: nobody knows the Stock on Hand yet ("Not counted yet"); shown as NaN until counted. */
  stockCounted: boolean;
};

/** The old system's other selling prices next to the Cash Price. 0 = not set. */
export type PriceLevels = { creditCents: number; priceACents: number; priceBCents: number };

export type ProductInput = {
  id: number | null;
  sku: string;
  name: string;
  category: string;
  unit: string;
  /** As typed: with VAT, or before VAT when priceIncludesVat is false (lumber: lumber.rateCents the same way). */
  priceCents: number;
  priceIncludesVat: boolean;
  costCents: number;
  /** "Warn when stock is at or below"; null = NaN (not set yet, no warning). 0 = never warn. */
  reorderLevel: number | null;
  initialStock: number;
  /** Editing only: the stock on hand typed in the edit window (saved as a count). null = unchanged. */
  stockCount: number | null;
  lumber: LumberSpec | null;
  /** Credit, Price A, Price B typed the same way as priceCents. */
  levels: PriceLevels;
  location: string;
};

export type StockReason = "receive" | "count";

/** One page of the product list. Leave out what you don't filter on. */
export type ProductQuery = { query?: string; includeInactive?: boolean; onlyInactive?: boolean; category?: string | null; offset?: number; limit?: number };
export type ProductPage = { items: Product[]; total: number };
export type CategoryCount = { name: string; count: number };

/** `notCounted`: items for sale whose Stock on Hand is NaN (not counted yet). */
export type LowStock = { items: Product[]; total: number; notCounted: number };

export const productsApi = {
  /** Products matching the search (and category), one page at a time, with the total for the pager. */
  list: (filter: ProductQuery) => call<ProductPage>("products_list", { filter }),
  /** Items at or below their warn level (0 = no warning): the lowest 100, and how many in all. */
  lowStock: () => call<LowStock>("products_low_stock"),
  /** Stante Locations in use, A–Z. */
  locations: () => call<string[]>("product_locations"),
  save: (input: ProductInput) => call<Product>("product_save", { input }),
  setActive: (id: number, active: boolean) => call<Product>("product_set_active", { id, active }),
  /** Only a hidden item that was never sold, bought, returned or moved; the admin only. */
  deleteForever: (id: number) => call<Product>("product_delete_forever", { id }),
  changeStock: (id: number, reason: StockReason, qty: number, note: string) =>
    call<Product>("stock_change", { id, reason, qty, note }),
  /** Board feet and the piece price (VAT included) for a price per board foot typed with or without VAT. */
  lumberQuote: (spec: LumberSpec, includesVat = true) => call<LumberQuote>("lumber_quote", { spec, includesVat }),
  pricePreview: (cents: number, includesVat: boolean) => call<PriceSplit>("price_preview", { cents, includesVat }),
  units: () => call<[string, boolean][]>("units_list"),
  /** A free item code for the category, like "LUM-0004". */
  suggestSku: (category: string) => call<string>("product_suggest_sku", { category }),
};

export const categoriesApi = {
  list: () => call<string[]>("categories_list"),
  /** Categories with products on sale (Sell screen buttons). */
  inUse: () => call<CategoryCount[]>("categories_in_use"),
  /** Adds the category and returns its stored name (an existing one in another case is reused). */
  add: (name: string) => call<string>("category_add", { name }),
  /** Changes its name; `items` = how many items moved with it. */
  rename: (old: string, name: string) => call<{ name: string; items: number }>("category_rename", { old, name }),
  /** Refused while an item (hidden or not) is in it. */
  remove: (name: string) => call<void>("category_remove", { name }),
};

// ── Setup → Customer / Supplier (Customer's Entry, Supplier's Entry) ────────
export type Party = "customer" | "supplier";
/** One row of the grid. */
/** `balanceCents`: what they owe (customer) or are owed (supplier) now; `pdcCents`: post-dated checks not yet due. */
export type PartyRow = { id: number; code: string; name: string; address: string; contact: string; creditLimitCents: number; balanceCents: number; pdcCents: number };
/** `code` empty: the next number (Add New), or the one it has (Update). */
export type PartyInput = { id: number | null; code: string; name: string; address: string; contact: string; creditLimitCents: number };
export const partiesApi = {
  /** Active ones A–Z whose Company or Code contains the query, one page at a time. */
  list: (party: Party, query: string, offset: number, limit: number) =>
    call<{ items: PartyRow[]; total: number }>("parties_list", { party, query, offset, limit }),
  /** The next free Code (biggest number + 1); nothing is saved. */
  nextCode: (party: Party) => call<string>("parties_next_code", { party }),
  /** Add New (id null) or Update. */
  save: (party: Party, input: PartyInput) => call<PartyRow>("parties_save", { party, input }),
  /** Delete: hidden from the lists, kept on old sales and purchases. */
  hide: (party: Party, id: number) => call<void>("parties_hide", { party, id }),
};

// ── Setup lists: Bank Name - Supplier / - Customer, Stante Location, Expense Description ──
export type ListKind = "bank_supplier" | "bank_customer" | "location" | "expense";
export type ListRow = { id: number; name: string; number: string };
export const setupListsApi = {
  list: (kind: ListKind, query: string, offset: number, limit: number) =>
    call<{ items: ListRow[]; total: number }>("setup_list", { kind, query, offset, limit }),
  /** Save (id null) or Update; `items` = how many moved with a renamed Stante. `number` is the bank's starting account / check no. (blank for others). */
  save: (kind: ListKind, id: number | null, name: string, number: string) => call<ListRow & { items: number }>("setup_list_save", { kind, id, name, number }),
  /** A customer's bank added while taking their check: every staff may (Setup itself needs an encoder). */
  addCustomerBank: (name: string) => call<ListRow & { items: number }>("customer_bank_add", { name }),
  /** What an expense is for, added while filling in its voucher: every staff may. */
  addExpense: (name: string) => call<ListRow & { items: number }>("expense_description_add", { name }),
  /** Delete / Remove: hidden from the list. */
  hide: (kind: ListKind, id: number) => call<void>("setup_list_hide", { kind, id }),
};

// ── Setup → Invoice Control: paper invoice booklets ─────────────────────────
export type Booklet = { controlNo: number; startNo: number; endNo: number };
/** The booklet of an INV REF NO; `outside` = booklets are kept and this number is in none of them. */
export type BookletOf = { controlNo: number | null; outside: boolean };
export const bookletsApi = {
  /** Go: the booklets of 50 from Start to End, Control No. counting up (nothing saved). */
  plan: (controlNo: number, startNo: number, endNo: number) => call<Booklet[]>("booklets_plan", { controlNo, startNo, endNo }),
  save: (booklets: Booklet[]) => call<number>("booklets_save", { booklets }),
  list: (offset: number, limit: number) => call<{ items: Booklet[]; total: number }>("booklets_list", { offset, limit }),
  of: (invRef: string) => call<BookletOf>("booklet_of", { invRef }),
};
/** INV REF NO help in Customer Sales Entry: the next number to type, and free marked versions of a used one. */
export type RefHelp = { taken: boolean; free: string[] };
export const invRefApi = {
  /** The next INV REF NO after `last` (the one saved last): same mark, grown if used. Empty for "". */
  next: (last: string) => call<string>("inv_ref_next", { last }),
  help: (typed: string) => call<RefHelp>("inv_ref_help", { typed }),
};

// ── Transaction → Edit/Delete Cust. Sales Entry ─────────────────────────────
export type EditLine = { id: number; productId: number; sku: string; name: string; unit: string; qty: number; priceCents: number; discountCents: number; amountCents: number };
export type EditInvoice = {
  saleId: number;
  invRef: string;
  soldAt: number;
  customer: string;
  address: string;
  invType: string;
  terms: string;
  encodedBy: string;
  /** SALES AGENT (8.4): who brought the sale; "" = none. */
  agent: string;
  discountCents: number;
  totalCents: number;
  lines: EditLine[];
};
export type EditHeader = { saleId: number; soldAt: number; customer: string; invType: InvType; terms: string };
export const saleEditApi = {
  find: (invRef: string) => call<EditInvoice>("sale_edit_find", { invRef }),
  /** Update an item: stock follows the change of Qty. */
  updateLine: (lineId: number, qty: number, priceCents: number) => call<EditInvoice>("sale_edit_line", { lineId, qty, priceCents }),
  /** Delete Item: its Qty goes back to stock. */
  deleteLine: (lineId: number) => call<EditInvoice>("sale_edit_delete_line", { lineId }),
  /** Delete All: the invoice is deleted, every item goes back to stock. Returns its INV REF NO. */
  deleteAll: (saleId: number) => call<string>("sale_edit_delete_all", { saleId }),
  updateHeader: (input: EditHeader) => call<EditInvoice>("sale_edit_header", { input }),
  /** SALES AGENT (8.4) for the whole invoice; "" clears it. */
  setAgent: (saleId: number, agent: string) => call<EditInvoice>("sale_set_agent", { saleId, agent }),
};

// ── Transaction → Purchase Entry (Product Delivery Entry) ───────────────────
export type PurchaseLineInput = { productId: number; qty: number; costCents: number; retailCents: number; freightCents: number };
export type PurchaseInput = {
  lines: PurchaseLineInput[];
  invRef: string;
  invType: InvType;
  poNumber: string;
  termsDays: number;
  supplier: string;
  purchasedAt: number | null;
  encodedBy: string;
};
export type PurchaseItem = { id: number; productId: number; sku: string; name: string; unit: string; qty: number; unitCostCents: number; retailCents: number; freightCents: number; amountCents: number };
export type Purchase = {
  id: number;
  invRef: string;
  invType: string;
  poNumber: string;
  supplierId: number;
  supplier: string;
  address: string;
  purchasedAt: number;
  termsDays: number;
  dueAt: number;
  totalCents: number;
  freightCents: number;
  encodedBy: string;
  items: PurchaseItem[];
};
export const purchasesApi = {
  /** SAVE: adds stock, sets Cost / Retail Price (price history), all or nothing. */
  save: (input: PurchaseInput) => call<Purchase>("purchase_save", { input }),
  /** Is this INV REF NO already a saved delivery? */
  refUsed: (invRef: string) => call<boolean>("purchase_ref_used", { invRef }),
};

// ── Transaction → Edit/Delete Purchase ──────────────────────────────────────
export type PurchaseHeader = { purchaseId: number; purchasedAt: number; supplier: string; invType: InvType; termsDays: number };
/** A saved invoice or delivery in a Find list; `item` is the one that matches what was typed, else its first. */
export type Paper = { at: number; invRef: string; party: string; invType: string; totalCents: number; item: string; unit: string; qty: number; lines: number };
export type PaperKind = "sale" | "purchase";
export const papersApi = {
  /** Newest first: those whose INV REF NO, customer / supplier or an item contains the query. */
  page: (kind: PaperKind, query: string, offset: number, limit: number) => call<{ items: Paper[]; total: number }>("papers_page", { kind, query, offset, limit }),
  /** Gives each its new date (500 at most), all or nothing; due dates and Stock Movement follow. */
  setDates: (kind: PaperKind, dates: { invRef: string; at: number }[]) => call<null>("papers_set_dates", { kind, dates }),
  /** Delete All on each (500 at most), all or nothing; stock follows. */
  deleteMany: (kind: PaperKind, refs: string[]) => call<null>("papers_delete", { kind, refs }),
  /** What is still owed (0 when paid, or CASH). */
  balance: (kind: PaperKind, id: number) => call<number>("paper_balance", { kind, id }),
  /** The INV REF NO saved last; "" = none yet. */
  lastRef: (kind: PaperKind) => call<string>("paper_last_ref", { kind }),
};

export const purchaseEditApi = {
  find: (invRef: string) => call<Purchase>("purchase_edit_find", { invRef }),
  /** Update an item: stock follows the change of Qty (refused if that much was already sold). */
  updateLine: (lineId: number, qty: number, costCents: number, freightCents: number) => call<Purchase>("purchase_edit_line", { lineId, qty, costCents, freightCents }),
  deleteLine: (lineId: number) => call<Purchase>("purchase_edit_delete_line", { lineId }),
  deleteAll: (purchaseId: number) => call<string>("purchase_edit_delete_all", { purchaseId }),
  updateHeader: (input: PurchaseHeader) => call<Purchase>("purchase_edit_header", { input }),
};

// ── Transaction → Payment ▸ Customer / Supplier ─────────────────────────────
export type PayMode = "Cash" | "Check";
export type OpenInvoice = { id: number; invRef: string; at: number; dueAt: number; totalCents: number; paidCents: number; balanceCents: number };
export type PaymentLine = { id: number; invoiceId: number; invRef: string; amountCents: number };
/** A payment from a customer or to a supplier (Payment ▸ Customer / Supplier). */
export type PartyPayment = {
  id: number;
  party: Party;
  partyId: number;
  partyName: string;
  paidAt: number;
  mode: string;
  bank: string;
  checkNo: string;
  checkDate: number | null;
  orNo: string;
  amountCents: number;
  pdc: boolean;
  lines: PaymentLine[];
};
export type PaymentInput = {
  party: Party;
  partyId: number;
  paidAt: number | null;
  mode: PayMode;
  bank: string;
  checkNo: string;
  checkDate: number | null;
  orNo: string;
  amountCents: number;
  invoices: number[];
  /** The amount typed for each invoice; empty = spread oldest first. */
  parts?: { invoiceId: number; amountCents: number }[];
  /** The user confirmed an amount over an invoice's balance. */
  allowOver?: boolean;
};
// ── Transaction → Utang (Charge), and Home's Utang to collect ───────────────
export type ChargeFilter = "unpaid" | "late" | "paid" | "collect";
export type Charge = { id: number; invRef: string; customerId: number | null; customer: string; at: number; dueAt: number; totalCents: number; paidCents: number; balanceCents: number; paidAt: number | null };
export type ChargePage = { items: Charge[]; total: number; balanceCents: number };
export const chargesApi = {
  /** Every customer's CHARGE invoices, newest first; `todayMs` = the start of today. */
  page: (filter: ChargeFilter, query: string, todayMs: number, offset: number, limit: number) => call<ChargePage>("charges_page", { filter, query, todayMs, offset, limit }),
};

// ── Utility → Activity Log (admin) ──────────────────────────────────────────
export type Work = "selling" | "deliveries" | "items" | "stock" | "payments" | "expenses" | "people" | "staff" | "setup";
/** null / empty = all of them. `fromMs` inclusive, `toMs` exclusive. */
export type ActivityQuery = { fromMs: number | null; toMs: number | null; userId: number | null; work: Work | null; find: string };
export type ActivityRow = { id: number; at: number; username: string; staffName: string; action: string; detail: string; work: Work | null };
/** One box before and after: old null = new, new null = deleted. */
export type SheetField = { label: string; old: string | null; new: string | null };
/** sheet null = an older line, written without it; `around` = the stock and price changes of the same moment. */
export type ActivityMore = { sheet: { title: string; fields: SheetField[]; lines: string[] } | null; around: string[] };
export type ActivityPage = { items: ActivityRow[]; total: number; staff: { id: number; username: string; active: boolean }[] };
export const activityApi = {
  /** Who did what, the latest first. */
  page: (query: ActivityQuery, offset: number, limit: number) => call<ActivityPage>("activity_page", { query, offset, limit }),
  one: (id: number) => call<ActivityMore>("activity_one", { id }),
  /** Every line the filters show as CSV in Downloads; returns the file's path. */
  exportCsv: (query: ActivityQuery, tzOffsetMin: number, label: string) => call<string>("activity_export", { query, tzOffsetMin, label }),
};

export const paymentsApi = {
  /** Unpaid CHARGE invoices (customer) or deliveries (supplier), oldest first. */
  unpaid: (party: Party, partyId: number) => call<OpenInvoice[]>("payments_unpaid", { party, partyId }),
  /** Save: spread over the picked invoices oldest first, all or nothing. */
  save: (input: PaymentInput) => call<PartyPayment>("payment_save", { input }),
  nextId: () => call<number>("payment_next_id"),
  /** A supplier bank's next Check Number (Setup → Bank Name - Supplier). */
  nextCheck: (bank: string) => call<string>("payment_next_check", { bank }),
};

// ── Transaction → Edit/Delete Payment ▸ Customer / Supplier ─────────────────
/** One invoice paid: Trandate | Inv. no | Customer | Amount | M O P | Bank Name | Check No. | Check Date | Orno | Remarks. */
export type PaidRow = {
  lineId: number;
  paymentId: number;
  paidAt: number;
  invRef: string;
  partyName: string;
  amountCents: number;
  mode: string;
  bank: string;
  checkNo: string;
  checkDate: number | null;
  orNo: string;
  remarks: string;
  /** The most this row can be: the invoice's balance plus this row. */
  maxCents: number;
};
export type PaidEdit = {
  lineId: number;
  paidAt: number;
  mode: PayMode;
  bank: string;
  checkNo: string;
  checkDate: number | null;
  orNo: string;
  amountCents: number;
};
export const paidApi = {
  /** Every invoice paid, newest first; Search matches name, Inv. no, OR Number or Check No. */
  list: (party: Party, query: string, offset: number, limit: number) =>
    call<{ items: PaidRow[]; total: number }>("paid_list", { party, query, offset, limit }),
  /** Amount is this invoice's; date, mode, bank, check and OR are shared by its whole payment. */
  update: (party: Party, edit: PaidEdit) => call<PaidRow>("paid_update", { party, edit }),
  delete: (party: Party, lineId: number) => call<void>("paid_delete", { party, lineId }),
};

// ── Transaction → Payment Adjustment ▸ Customer / Supplier ──────────────────
/** plus = Adjustment + (owed more, their "Interest Amount"); minus = Adjustment - (owed less). */
export type AdjKind = "plus" | "minus";
export type Adjustment = {
  id: number;
  party: Party;
  partyId: number;
  partyName: string;
  kind: AdjKind;
  at: number;
  refNo: string;
  description: string;
  amountCents: number;
};
export type AdjustmentInput = {
  party: Party;
  partyId: number;
  kind: AdjKind;
  at: number | null;
  refNo: string;
  description: string;
  amountCents: number;
};
export const adjustmentsApi = {
  save: (input: AdjustmentInput) => call<Adjustment>("adjustment_save", { input }),
  /** Newest first; Search matches name, Inv. no or Description. */
  list: (party: Party, query: string, offset: number, limit: number) =>
    call<{ items: Adjustment[]; total: number }>("adjustments_list", { party, query, offset, limit }),
  /** The customer / supplier stays; the rest can change. */
  update: (id: number, input: AdjustmentInput) => call<Adjustment>("adjustment_update", { id, input }),
  delete: (party: Party, id: number) => call<void>("adjustment_delete", { party, id }),
};

// ── Transaction → Stock Transfer ────────────────────────────────────────────
/** in = Delivery Item In (INV TYPE DELIVER); out = Item Out (STK TRA). */
export type TransferDirection = "in" | "out";
/** `direction`: its Qty is a Qty In or a Qty Out (most often the transfer's own way). */
export type TransferItem = { id: number; productId: number; sku: string; name: string; unit: string; direction: TransferDirection; qty: number; note: string };
/** Edit's item boxes; one of qtyIn and qtyOut is 0. */
export type TransferLineInput = { itemId: number; productId: number; qtyIn: number; qtyOut: number; note: string };
export type Transfer = {
  id: number;
  direction: TransferDirection;
  invType: string;
  /** REF. NO, given by the program: DLR12 / STK12. */
  refNo: string;
  invRef: string;
  reason: string;
  supplier: string;
  at: number;
  lines: TransferItem[];
};
export type TransferInput = {
  direction: TransferDirection;
  at: number | null;
  invRef: string;
  reason: string;
  supplier: string;
  lines: { productId: number; qty: number }[];
};
export type TransferRow = {
  id: number;
  direction: TransferDirection;
  invType: string;
  refNo: string;
  invRef: string;
  reason: string;
  supplier: string;
  at: number;
  itemCount: number;
};
export type TransferPage = { items: TransferRow[]; total: number };
export const transfersApi = {
  nextRef: (direction: TransferDirection) => call<string>("transfer_next_ref", { direction }),
  /** SAVE: every item or nothing; stock follows. */
  save: (input: TransferInput) => call<Transfer>("transfer_save", { input }),
  /** Paginated saved transfers, newest first. */
  list: (direction: TransferDirection | null, query: string, offset: number, limit: number) =>
    call<TransferPage>("transfer_list", { direction, query, offset, limit }),
  /** By REF. NO (DLR12 / STK12) or Inv. Ref. No. */
  find: (no: string) => call<Transfer>("transfer_find", { no }),
  /** Edit one item: another item, Qty In or Qty Out, Note; stock follows. */
  line: (line: TransferLineInput) => call<Transfer>("transfer_line", { line }),
  /** Delete Item; null when it was the last one (the transfer is gone). */
  deleteLine: (itemId: number) => call<Transfer | null>("transfer_delete_line", { itemId }),
  deleteAll: (transferId: number) => call<void>("transfer_delete_all", { transferId }),
  header: (head: { transferId: number; at: number; invRef: string; reason: string; supplier: string }) =>
    call<Transfer>("transfer_header", { head }),
};

// ── Transaction → Sales Return ──────────────────────────────────────────────
export type SoldLine = { saleItemId: number; productId: number; sku: string; name: string; unit: string; soldQty: number; returnedQty: number; priceCents: number };
export type ReturnableInvoice = { saleId: number; invRef: string; customer: string; invType: string; soldAt: number; lines: SoldLine[] };
export type ReturnItem = { id: number; saleItemId: number; productId: number; sku: string; name: string; unit: string; qty: number; priceCents: number; amountCents: number };
export type SalesReturn = { id: number; refNo: string; saleId: number; invRef: string; customer: string; reason: string; at: number; totalCents: number; lines: ReturnItem[] };
export type ReturnInput = { invoiceId: number; at: number | null; reason: string; lines: { itemId: number; qty: number; priceCents: number }[] };
export type SalesReturnRow = { id: number; refNo: string; invRef: string; customer: string; reason: string; at: number; totalCents: number; itemCount: number };
export type SalesReturnPage = { items: SalesReturnRow[]; total: number };
export const salesReturnsApi = {
  /** The invoice typed in Inv. Ref. No., with what can still come back of each line. */
  invoice: (invRef: string) => call<ReturnableInvoice>("sales_return_invoice", { invRef }),
  nextRef: () => call<string>("sales_return_next_ref"),
  save: (input: ReturnInput) => call<SalesReturn>("sales_return_save", { input }),
  /** Paginated saved sales returns, newest first. */
  list: (query: string, offset: number, limit: number) => call<SalesReturnPage>("sales_return_list", { query, offset, limit }),
  /** By REF. NO (SRT12) or the invoice's Inv. Ref. No. */
  find: (no: string) => call<SalesReturn>("sales_return_find", { no }),
  line: (itemId: number, qty: number, priceCents: number) => call<SalesReturn>("sales_return_line", { itemId, qty, priceCents }),
  deleteLine: (itemId: number) => call<SalesReturn | null>("sales_return_delete_line", { itemId }),
  deleteAll: (id: number) => call<void>("sales_return_delete_all", { id }),
  header: (id: number, at: number, reason: string) => call<SalesReturn>("sales_return_header", { id, at, reason }),
};

// ── Transaction → Purchase Return ───────────────────────────────────────────
export type BoughtLine = { purchaseItemId: number; productId: number; sku: string; name: string; unit: string; boughtQty: number; returnedQty: number; priceCents: number };
export type ReturnableDelivery = { purchaseId: number; invRef: string; supplier: string; invType: string; boughtAt: number; lines: BoughtLine[] };
export type PurchaseReturnItem = { id: number; purchaseItemId: number; productId: number; sku: string; name: string; unit: string; qty: number; priceCents: number; amountCents: number };
export type PurchaseReturn = { id: number; refNo: string; purchaseId: number; invRef: string; supplier: string; reason: string; at: number; totalCents: number; lines: PurchaseReturnItem[] };
export type PurchaseReturnRow = { id: number; refNo: string; invRef: string; supplier: string; reason: string; at: number; totalCents: number; itemCount: number };
export type PurchaseReturnPage = { items: PurchaseReturnRow[]; total: number };
export const purchaseReturnsApi = {
  /** The delivery typed in Inv. Ref. No., with what can still go back of each line. */
  invoice: (invRef: string) => call<ReturnableDelivery>("purchase_return_invoice", { invRef }),
  nextRef: () => call<string>("purchase_return_next_ref"),
  save: (input: ReturnInput) => call<PurchaseReturn>("purchase_return_save", { input }),
  /** Paginated saved purchase returns, newest first. */
  list: (query: string, offset: number, limit: number) => call<PurchaseReturnPage>("purchase_return_list", { query, offset, limit }),
  /** By REF. NO (PRT12) or the delivery's Inv. Ref. No. */
  find: (no: string) => call<PurchaseReturn>("purchase_return_find", { no }),
  line: (itemId: number, qty: number, priceCents: number) => call<PurchaseReturn>("purchase_return_line", { itemId, qty, priceCents }),
  deleteLine: (itemId: number) => call<PurchaseReturn | null>("purchase_return_delete_line", { itemId }),
  deleteAll: (id: number) => call<void>("purchase_return_delete_all", { id }),
  header: (id: number, at: number, reason: string) => call<PurchaseReturn>("purchase_return_header", { id, at, reason }),
};

// ── Customers ───────────────────────────────────────────────────────────────
export type Customer = { name: string; address: string };

export const customersApi = {
  /** Known customers matching the typed name (A–Z), for suggestions in Customer Sales Entry. */
  search: (query: string, limit = 20) => call<Customer[]>("customers_search", { query, limit }),
};

// ── Selling ─────────────────────────────────────────────────────────────────
/** "Select Price" in Customer Sales Entry: Retail Price, Terms 30 Days (Credit), Terms 60 Days (Price A), Whole Sale (Price B). */
export type PriceLevel = "retail" | "terms30" | "terms60" | "wholesale";
/** `level` defaults to retail (the counter screen). */
export type Discount = { kind: "none" | "percent" | "amount"; value: number };
/** Override and discount typed in Customer Query Details (the backend checks them against the database). */
export type LineAdjust = {
  /** Unit price to charge instead of the list price. */
  overrideCents?: number | null;
  discount?: Discount;
  /** Why the price was changed (required with an override). */
  reason?: string;
  /** The encoder confirmed selling below the Unit Price (cost). */
  belowCostOk?: boolean;
  /** The override is the item's new Retail Price: saved into Product Entry and the price history on SAVE. */
  newRetailPrice?: boolean;
  /** With newRetailPrice: the item's new Unit Price (cost), saved with it. */
  newCostCents?: number;
};
export type CartLine = { productId: number; qty: number; level?: PriceLevel; adjust?: LineAdjust };
export type PaymentMethod = "Cash" | "GCash" | "Maya" | "Card" | "BankTransfer" | "Charge" | "MariBank" | "Cheque";
export type Payment = { method: PaymentMethod; tenderedCents: number; reference: string };

export type Totals = {
  subtotalCents: number;
  discountCents: number;
  totalCents: number;
  vatableCents: number;
  vatCents: number;
  /** False: rung up without VAT (12% taken out of each price; VATable and VAT are 0). */
  withVat: boolean;
};

export type QuoteLine = {
  productId: number;
  sku: string;
  name: string;
  unit: string;
  qty: number;
  /** Unit price charged (the override, else the list price). */
  priceCents: number;
  /** Price from the database for the chosen level. */
  listPriceCents: number;
  discountCents: number;
  /** price × qty − discount. */
  lineTotalCents: number;
  stock: number;
  level: PriceLevel;
  overrideReason: string;
};

export type Quote = { lines: QuoteLine[]; totals: Totals };

export type SaleItem = {
  sku: string;
  name: string;
  unit: string;
  qty: number;
  priceCents: number;
  lineTotalCents: number;
  priceLevel: PriceLevel;
  /** Price from the database when sold (differs from priceCents after an override). */
  listPriceCents: number;
  discountCents: number;
  overrideReason: string;
  /** This line's share of the discount on the whole sale. */
  saleDiscountCents: number;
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
  /** Customer Sales Entry details ("" for counter sales). */
  invRef: string;
  invType: "" | InvType;
  terms: string;
  poNumber: string;
  address: string;
  encodedBy: string;
};

export type InvType = "CASH" | "CHARGE";
/** The paper invoice typed in Customer Sales Entry. soldAt: the invoice date (null = now). */
export type InvoiceInput = { invRef: string; invType: InvType; terms: string; poNumber: string; address: string; encodedBy: string; soldAt: number | null };

export type Summary = {
  count: number;
  totalCents: number;
  vatCents: number;
  discountCents: number;
  byMethod: { method: PaymentMethod; count: number; totalCents: number }[];
};

/** `discountBelowCostOk`: the encoder confirmed a discount that sells the invoice below cost. */
/** `supervisor`: a cashier's override or discount, approved at SAVE by an encoder or the admin (8.1). */
export type CheckoutInput = {
  lines: CartLine[];
  discount: Discount;
  discountBelowCostOk?: boolean;
  payment: Payment;
  customer: string;
  withVat: boolean;
  invoice?: InvoiceInput;
  supervisor?: { username: string; password: string };
};

export type SalePage = { items: Sale[]; total: number };

/** One row of View Customer Sales Entry (one item line), in the old screen's columns. */
export type EntryRow = {
  saleId: number;
  soldAt: number;
  invNo: string;
  customer: string;
  description: string;
  qty: number;
  unitCostCents: number;
  priceCents: number;
  cashCents: number;
  creditCents: number;
  netCents: number;
  freightCents: number;
  cmCents: number;
  tcmCents: number;
  costCents: number;
  /** Mode of Payment as stored (Cash, GCash, MariBank, BankTransfer, Cheque, Charge…) and its Ref No. */
  paymentMethod: string;
  reference: string;
};
export type EntryTotals = { cashCents: number; costCents: number; creditCents: number; profitCents: number };
/** rows: at most 5,000; totals cover every line (totalRows). */
export type EntryPage = { rows: EntryRow[]; totalRows: number; totals: EntryTotals };

export const salesApi = {
  /** `pricesAt`: price as on that moment (an invoice encoded with an earlier Date). */
  quote: (lines: CartLine[], discount: Discount, withVat: boolean, discountBelowCostOk = false, pricesAt: number | null = null) =>
    call<Quote>("cart_quote", { lines, discount, withVat, discountBelowCostOk, pricesAt }),
  /** Whether a new sale starts with VAT: the same as the last completed sale. */
  vatDefault: () => call<boolean>("sale_vat_default"),
  checkout: (input: CheckoutInput) => call<Sale>("sale_checkout", { input }),
  get: (id: number) => call<Sale>("sale_get", { id }),
  /** Sales of a period, newest first, one page at a time, with the total for the pager. */
  list: (fromMs: number, toMs: number, offset = 0, limit = 50) => call<SalePage>("sales_list", { fromMs, toMs, offset, limit }),
  summary: (fromMs: number, toMs: number) => call<Summary>("sales_summary", { fromMs, toMs }),
  /** View Customer Sales Entry: lines from fromMs up to toMs, by Inv. no or by Description. */
  /** One page of lines (newest first) from `offset`; the totals cover every line of the range. */
  /** View Customer Sales-Agent (8.4): `who` keeps one SALES AGENT's or one ENCODER's lines. */
  entries: (fromMs: number, toMs: number, byDescription: boolean, offset = 0, limit = 200, who: Who = NOBODY) =>
    call<EntryPage>("sales_entries", { fromMs, toMs, tzOffsetMin: -new Date(fromMs).getTimezoneOffset(), byDescription, offset, limit, agent: who.agent, encoder: who.encoder }),
  /** The SALES AGENT and ENCODER names to pick from (staff and every name already on a sale). */
  people: () => call<People>("sales_people"),
};

/** View Customer Sales-Agent's filter: "" = everyone. */
export type Who = { agent: string; encoder: string };
export const NOBODY: Who = { agent: "", encoder: "" };
/** staff = who works here now; agents / encoders also hold every name on an old sale. */
export type People = { staff: string[]; agents: string[]; encoders: string[] };

// ── Reports ─────────────────────────────────────────────────────────────────
export type Period = "day" | "month" | "year";
/** Local start/end of the period (ms) and the computer's minutes ahead of UTC. */
export type ReportRange = { period: Period; fromMs: number; toMs: number; tzOffsetMin: number };
/** Hour 0–23 (day), day of month (month) or month 1–12 (year). */
export type Bucket = { key: number; totalCents: number; count: number };
export type ProductTotal = { sku: string; name: string; unit: string; qty: number; totalCents: number };
export type CategoryTotal = { category: string; totalCents: number };
export type Report = { summary: Summary; series: Bucket[]; topProducts: ProductTotal[]; byCategory: CategoryTotal[] };
export type ExportKind = "sales" | "items" | "expenses" | "salesEntry";

// ── Expenses ────────────────────────────────────────────────────────────────
/** The expense kind whose products bought are added to stock. */
export const STOCK_PURCHASE = "Stock purchase";

/** One product bought: give the cost of one (unitCostCents) or of the whole line (lineTotalCents). */
export type ExpenseItemInput = { productId: number; qty: number; unitCostCents: number; lineTotalCents: number | null };
export type LineCost = { unitCostCents: number; lineTotalCents: number };
/** Each line's costs (null while not filled in) and the running total. */
export type ItemsQuote = { lines: (LineCost | null)[]; totalCents: number };
export type ExpenseInput = {
  /** When it was paid (ms). */
  spentAt: number;
  category: string;
  note: string;
  /** Ignored when items are listed: the amount is then their total. */
  amountCents: number;
  items: ExpenseItemInput[];
};
export type ExpenseItem = { productId: number; sku: string; name: string; unit: string; qty: number; unitCostCents: number; lineTotalCents: number };
export type Expense = { id: number; spentAt: number; category: string; note: string; amountCents: number; items: ExpenseItem[] };
export type ExpensePage = { items: Expense[]; total: number; totalCents: number };
/** Money in and out for a period; netCents = sales minus expenses (can be below 0). */
export type CashFlow = { salesCount: number; salesCents: number; expenseCount: number; expenseCents: number; netCents: number };

export const expensesApi = {
  categories: () => call<string[]>("expense_categories"),
  /** Running total of the products in a stock purchase form. */
  itemsTotal: (items: ExpenseItemInput[]) => call<ItemsQuote>("expense_items_total", { items }),
  add: (input: ExpenseInput) => call<Expense>("expense_add", { input }),
  list: (fromMs: number, toMs: number, offset = 0, limit = 50) => call<ExpensePage>("expenses_list", { fromMs, toMs, offset, limit }),
  /** Delete one entered by mistake. A stock purchase takes its products back out of stock. */
  remove: (id: number) => call<void>("expense_delete", { id }),
  cashFlow: (fromMs: number, toMs: number) => call<CashFlow>("cash_flow", { fromMs, toMs }),
  /** Print Daily Expense → Edit: what the employee brought back of the Cash Out. */
  cashReturn: (id: number, cashReturnCents: number) => call<Expense>("expense_cash_return", { id, cashReturnCents }),
};

// ── Utility → Post Customer / Supplier Balance ──────────────────────────────
export type BalanceRow = { id: number; code: string; name: string; openingCents: number; asOfMs: number | null };
export type BalanceEntry = { partyId: number; amountCents: number };
export const balancesApi = {
  /** Customers (or suppliers) with their beginning balance, by name, a page at a time. */
  page: (party: Party, query: string, offset: number, limit: number) => call<{ items: BalanceRow[]; total: number }>("balances_page", { party, query, offset, limit }),
  /** Post Beg. Balance: every line in one go, dated asOfMs. */
  post: (party: Party, asOfMs: number, entries: BalanceEntry[]) => call<number>("balances_post", { party, asOfMs, entries }),
};

// ── Report → Statement of Account - Customer ───────────────────────────────
export type StatementLine = { saleId: number; at: number; invRef: string; dueAt: number; amountCents: number; paidCents: number; balanceCents: number; runningCents: number };
export type Statement = { name: string; address: string; lines: StatementLine[]; totalCents: number };
export type PaidLine = { at: number; invRef: string; amountCents: number; balanceCents: number; mode: string; paymentId: string; bank: string; checkNo: string; checkDate: number | null; orNo: string };
export const statementApi = {
  /** Compute: the statement of the picked invoices (oldest first) and PLEASE PAY THE AMOUNT OF. */
  compute: (customerId: number, saleIds: number[]) => call<Statement>("statement_compute", { customerId, saleIds }),
  /** Customer - Invoice Payment History of one invoice. */
  history: (saleId: number) => call<PaidLine[]>("statement_history", { saleId }),
};

// ── Report → Print Inventory by Location / Print Inv. Master List ──────────
export type InvListQuery = { location: string | null; ids: number[] | null; find?: string | null };
export type InvLine = {
  id: number;
  code: string;
  description: string;
  um: string;
  qty: number | null;
  priceCents: number;
  totalCents: number;
  location: string;
  costCents: number;
  creditCents: number;
  priceACents: number;
  priceBCents: number;
};
export type InvListPage = { items: InvLine[]; total: number; totalCents: number };
export type PriceEntry = { productId: number; costCents: number; cashCents: number; creditCents: number; priceACents: number; priceBCents: number };
export const pricelistApi = {
  /** Utility → Update Pricelist → POST: every item's new prices at once; returns how many items changed. */
  post: (dateLabel: string, entries: PriceEntry[]) => call<number>("pricelist_post", { dateLabel, entries }),
};
export const begInventoryApi = {
  /** Utility → Post Beg. Inventory: set each item's Stock on Hand to what was counted, at once. */
  post: (dateLabel: string, entries: { productId: number; qty: number }[]) => call<number>("beg_inventory_post", { dateLabel, entries }),
};
export const inventoryListApi = {
  /** One page of a Stante Location's items (or the picked ones), by description, with the count and grand Total. */
  page: (query: InvListQuery, offset: number, limit: number) => call<InvListPage>("inventory_list_page", { query, offset, limit }),
};

// ── Transaction → Expense Entry (their Voucher) ─────────────────────────────
export type VoucherInput = {
  at: number | null;
  refNo: string;
  expenseFor: string;
  receivedBy: string;
  amountCents: number;
  mode: "Cash" | "Check";
  checkNo: string;
  checkDate: number | null;
  bank: string;
  particulars: string;
};
export type Voucher = { id: number; at: number; refNo: string; expenseFor: string; receivedBy: string; amountCents: number; mode: string };
export const vouchersApi = {
  save: (input: VoucherInput) => call<Voucher>("voucher_save", { input }),
  /** Received by's choices: names on earlier vouchers. */
  receivedNames: () => call<string[]>("voucher_received_names"),
};

// ── Monitoring → AR Ledger ──────────────────────────────────────────────────
export type ArLedgerRow = {
  at: number;
  invNo: string;
  description: string;
  debitCents: number;
  creditCents: number;
  /** Avail Bal. after this line. */
  balanceCents: number;
  mode: string;
  bank: string;
  checkNo: string;
  checkDate: number | null;
  orNo: string;
};
export type ArLedger = { name: string; address: string; creditLimitCents: number; pdcCents: number; balanceCents: number; items: ArLedgerRow[]; total: number };
export const ledgerApi = {
  /** One page of a customer's / supplier's ledger, newest first. */
  page: (party: Party, partyId: number, offset: number, limit: number) => call<ArLedger>("ledger_page", { party, partyId, offset, limit }),
};

// ── Monitoring → the View screens ───────────────────────────────────────────
export type ViewKind =
  | "supplierPurchases"
  | "salesPerItem"
  | "transfers"
  | "salesReturns"
  | "purchaseReturns"
  | "expenseByDescription"
  | "supplierDue"
  | "supplierChecks"
  | "paidCustomer"
  | "unpaidCustomer"
  | "paidSupplier"
  | "unpaidSupplier"
  | "historyCustomer"
  | "historyCustomerItems"
  | "historySupplier"
  | "historySupplierItems"
  | "dailyExpense"
  | "checksByIssue"
  | "checksByCheckDate"
  | "checksByDueDate"
  | "deletedSales"
  | "deletedItems";
export type ViewSort = "date" | "description" | "ref";
export type ViewQuery = { kind: ViewKind; fromMs: number; toMs: number; sort: ViewSort; filter: string | null };
export type ViewColKind = "date" | "text" | "cents" | "qty" | "int";
export type ViewRow = { link: number | null; cells: (string | number | null)[] };
export type ViewPage = {
  columns: { label: string; kind: ViewColKind }[];
  rows: ViewRow[];
  totalRows: number;
  totals: { label: string; kind: ViewColKind; value: number }[];
  /** Whether From / To apply (View Deleted Items' item list has no dates). */
  dated: boolean;
};
export type ItemRank = {
  productId: number;
  sku: string;
  name: string;
  unit: string;
  qty: number;
  invoices: number;
  revenueCents: number;
  costCents: number;
  profitCents: number;
  marginPct: number;
  stock: number | null;
  reorderLevel: number;
};
export type RestockRank = {
  productId: number;
  sku: string;
  name: string;
  unit: string;
  deliveries: number;
  qtyReceived: number;
  spendCents: number;
  stock: number | null;
  reorderLevel: number;
};
export type CustomerRank = {
  customer: string;
  invoices: number;
  qty: number;
  revenueCents: number;
  profitCents: number;
};
export type InsightsSummary = {
  revenueCents: number;
  costCents: number;
  profitCents: number;
  marginPct: number;
  qtySold: number;
  invoicesCount: number;
  uniqueItemsSold: number;
  restockDeliveries: number;
};
export type ItemInsights = {
  summary: InsightsSummary;
  mostProfitable: ItemRank[];
  fastestMoving: ItemRank[];
  mostRestocked: RestockRank[];
  topCustomers: CustomerRank[];
  lowMargin: ItemRank[];
};
export type SupplierSpendRank = {
  supplierId: number;
  supplier: string;
  deliveries: number;
  cashCents: number;
  creditCents: number;
  spendCents: number;
  freightCents: number;
  sharePct: number;
};
export type CostHike = {
  productId: number;
  sku: string;
  name: string;
  unit: string;
  firstCostCents: number;
  lastCostCents: number;
  changePct: number;
  deliveries: number;
};
export type PurchaseInsightsSummary = {
  spendCents: number;
  cashCents: number;
  creditCents: number;
  freightCents: number;
  freightPct: number;
  deliveriesCount: number;
  qtyReceived: number;
  uniqueItems: number;
  suppliersCount: number;
};
export type PurchaseInsights = {
  summary: PurchaseInsightsSummary;
  topSuppliers: SupplierSpendRank[];
  topSpendItems: RestockRank[];
  mostRestocked: RestockRank[];
  topFreight: SupplierSpendRank[];
  costHikes: CostHike[];
};
export const viewsApi = {
  /** One page of a view (newest first), with the count and totals of the whole range. */
  page: (query: ViewQuery, offset: number, limit: number) => call<ViewPage>("view_page", { query, offset, limit }),
  /** The whole range as CSV in Downloads; returns where it went. */
  exportCsv: (query: ViewQuery, tzOffsetMin: number, label: string) => call<string>("view_export", { query, tzOffsetMin, label }),
  /** SQL-aggregated shop insights (most profitable, fastest moving, most restocked, top customers, low margin). */
  itemInsights: (fromMs: number, toMs: number, productId: number | null) =>
    call<ItemInsights>("view_item_insights", { fromMs, toMs, productId }),
  /** SQL-aggregated supplier purchase insights (top suppliers, biggest spend items, restocks, freight, cost hikes). */
  purchaseInsights: (fromMs: number, toMs: number, supplierId: number | null) =>
    call<PurchaseInsights>("view_purchase_insights", { fromMs, toMs, supplierId }),
};

export const reportsApi = {
  get: (range: ReportRange) => call<Report>("report_get", { range }),
  /** Saves a CSV in Downloads; returns the full path of the file. */
  exportCsv: (range: ReportRange, kind: ExportKind, label: string) => call<string>("report_export", { range, kind, label }),
};

// ── Price history (Product Entry → Price history) ──────────────────────────
export type PriceField = "cash" | "cost" | "credit" | "priceA" | "priceB";
export type PriceChange = {
  atMs: number;
  field: PriceField;
  /** null: the item's first price. */
  oldCents: number | null;
  newCents: number;
  changedBy: string;
  note: string;
};
/** A sale line of the item: the price it was really sold at. */
export type SoldAt = { atMs: number; invNo: string; customer: string; qty: number; priceCents: number; costCents: number; level: string };
export type PriceHistory = { changes: PriceChange[]; sold: SoldAt[]; soldTotal: number };
/** An item's prices on an earlier day (from its price history). */
export type DatedPrices = { productId: number; cashCents: number; costCents: number; creditCents: number; priceACents: number; priceBCents: number };
export type SimilarItem = { id: number; sku: string; name: string; priceCents: number };

/** An item's own terms price (Other terms in the Qty box), kept for its next sale. */
export type ItemTerms = { days: number; priceCents: number };
export const itemTermsApi = {
  list: (productId: number) => call<ItemTerms[]>("item_terms_list", { productId }),
  /** `from`: the days it had before the change; null = a new one. */
  save: (productId: number, from: number | null, days: number, cents: number) => call<ItemTerms[]>("item_terms_save", { productId, from, days, cents }),
  remove: (productId: number, days: number) => call<ItemTerms[]>("item_terms_remove", { productId, days }),
};

export const pricesApi = {
  history: (productId: number) => call<PriceHistory>("price_history", { productId }),
  /** Shown items whose description looks like `name` (the "same item?" hint). */
  similar: (name: string, exceptId: number | null) => call<SimilarItem[]>("products_similar", { name, exceptId }),
  /** The prices these items had at `atMs` (Customer Sales Entry with an earlier Date). */
  at: (productIds: number[], atMs: number) => call<DatedPrices[]>("products_prices_at", { productIds, atMs }),
  /** Change one price now (Customer Sales Entry's price list, after "Save this price?"). */
  set: (productId: number, field: "cash" | "cost" | "credit" | "priceA", cents: number) => call<void>("product_set_price", { productId, field, cents }),
};

// ── Export all data (Settings) ──────────────────────────────────────────────
export type ExportSummary = { path: string; tables: number; rows: number };
export const exportApi = {
  /** One .zip in Downloads: a copy of the database and every table as CSV, for the developer. */
  allData: () => call<ExportSummary>("export_all_data", { tzOffsetMin: -new Date().getTimezoneOffset() }),
  /** Export all data, show the .zip in its folder and open an email to the developer (staff attach it and send). */
  sendToDeveloper: () =>
    call<ExportSummary & { email: string }>("send_to_developer", { tzOffsetMin: -new Date().getTimezoneOffset() }),
};

// ── A file just saved in Downloads (the saved window's Open / Show in folder) ──
export const filesApi = {
  /** Open a saved .csv in the computer's program for it (Excel…). Only .csv / .zip files right in Downloads. */
  open: (path: string) => call<void>("file_open", { path }),
  /** Show Downloads with the saved file picked. */
  show: (path: string) => call<void>("file_show", { path }),
};

// ── Guide (top bar) ─────────────────────────────────────────────────────────
export const guideApi = {
  /** Open in web: keep the page in the cache folder and show it in the web browser. */
  openInWeb: (html: string) => call<void>("guide_open_in_web", { html }),
};

// ── Stock Movement (Monitoring → Stock Movement) ────────────────────────────
/** One line of an item's ledger, in the old screen's columns. */
export type LedgerRow = {
  atMs: number;
  /** Inv. No.: INV REF NO of a sale, "Expense #N" of a purchase; "Beg. Bal" on the first line. */
  reference: string;
  party: string;
  priceCents: number;
  qtyIn: number;
  qtyOut: number;
  /** Avail Bal. after this line. */
  balance: number;
  agent: string;
  secNo: string;
  encoder: string;
  /** SALES, Dlvry, Count… (extra column at the end). */
  kind: string;
  /** The "Beg. Bal" line. */
  opening: boolean;
};
export type StockLedger = {
  item: { id: number; sku: string; name: string; unit: string; stock: number; stockCounted: boolean; priceCents: number; costCents: number };
  rows: LedgerRow[];
  /** Lines in the period, also the ones not sent (the screen gets at most 5000). */
  totalRows: number;
  closing: number;
  /** Stock on Hand minus what every movement adds up to; null when they agree. */
  difference: number | null;
};

export const stockApi = {
  ledger: (productId: number, fromMs: number, toMs: number) => call<StockLedger>("stock_ledger", { productId, fromMs, toMs }),
  /** Saves the ledger as a CSV in Downloads; returns the full path of the file. */
  exportCsv: (productId: number, fromMs: number, toMs: number, tzOffsetMin: number) =>
    call<string>("stock_ledger_export", { productId, fromMs, toMs, tzOffsetMin }),
  /** Stock on Hand check: items whose stored stock differed from their history, biggest difference first. */
  checkList: (offset: number, limit: number) => call<StockCheckPage>("stock_check_list", { offset, limit }),
  /** Keep their figure (false) or use the history's number (true, a logged count). */
  checkDecide: (moveId: number, useHistory: boolean) => call<void>("stock_check_decide", { moveId, useHistory }),
};

/** One item of the Stock on Hand check: their figure vs what the history adds up to. */
export type StockCheckRow = {
  moveId: number;
  productId: number;
  sku: string;
  name: string;
  unit: string;
  stock: number;
  fromHistory: number;
};
export type StockCheckPage = { items: StockCheckRow[]; total: number };

// ── Import from the old system ──────────────────────────────────────────────
/** Text of the files exported from the old system: products (stock_mstr) and the category list. */
export type LegacyFiles = { stock: string; categories: string | null; customers?: string | null; suppliers?: string | null };
export type ImportProduct = {
  line: number;
  sku: string;
  name: string;
  category: string;
  unit: string;
  /** Their Cash Price. */
  priceCents: number;
  /** Their "Unit Price" (what the store paid). */
  costCents: number;
  /** Their Stock on Hand; 0 when it comes in as NaN (stockCounted false). */
  stock: number;
  stockCounted: boolean;
  active: boolean;
  /** Their Credit, Price A, Price B (0 = not set). */
  levels: PriceLevels;
  /** Their Stante Location ("" = none). */
  location: string;
};
export type IssueKind = "skipped" | "codeGiven" | "unitChanged" | "negativeStock" | "noPrice" | "badNumber" | "shortened";
export type ImportIssue = { line: number; kind: IssueKind; item: string; message: string };
export type LegacyPreview = {
  products: number;
  hidden: number;
  withStock: number;
  /** Items whose stock comes in as NaN (not counted yet): blank, unreadable or below zero in their data. */
  notCounted: number;
  /** Customers that would be added (0 without the c1 file). */
  customers: number;
  /** Suppliers that would be added (0 without the s1 file). */
  suppliers: number;
  categories: string[];
  sample: ImportProduct[];
  issueCounts: { kind: IssueKind; count: number }[];
  /** The first 500 issues; issuesTotal counts all of them. */
  issues: ImportIssue[];
  issuesTotal: number;
  /** What the store has now: the import only goes into an empty store. */
  storeProducts: number;
  storeSales: number;
};
export type ImportSummary = { products: number; hidden: number; categories: number; customers: number; suppliers: number };

export const legacyApi = {
  preview: (files: LegacyFiles) => call<LegacyPreview>("legacy_preview", { files }),
  /** All products in one go, or nothing. Refused unless the store is empty. */
  import: (files: LegacyFiles) => call<ImportSummary>("legacy_import", { files }),
};

// ── Development build only ──────────────────────────────────────────────────
export const devApi = {
  /** Sample products + ~13 months of sales into an empty store: [products, sales] added. Refused in release builds. */
  loadSampleData: () => call<[number, number]>("dev_load_sample_data", { tzOffsetMin: -new Date().getTimezoneOffset() }),
  /** Back to an empty store (products, sales, stock history gone; store details kept). Refused in release builds. */
  clearData: () => call<void>("dev_clear_data"),
};

// ── Store ───────────────────────────────────────────────────────────────────
export type StoreSettings = {
  storeName: string;
  address: string;
  tin: string;
  phone: string;
  receiptFooter: string;
  /** Where Send data to developer addresses the email; blank = not set. */
  developerEmail: string;
};

export const storeApi = {
  get: () => call<StoreSettings>("store_get"),
  set: (settings: StoreSettings) => call<StoreSettings>("store_set", { settings }),
};
