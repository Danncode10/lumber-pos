import { purchaseReturnsApi, salesReturnsApi, type PurchaseReturn, type ReturnInput, type SalesReturn } from "../../lib/api";

/** One line of the invoice (or delivery) that items come back from. */
export type SourceLine = { itemId: number; sku: string; name: string; unit: string; qty: number; backQty: number; priceCents: number };
export type Source = { id: number; invRef: string; party: string; invType: string; at: number; lines: SourceLine[] };
export type SavedLine = { id: number; itemId: number; sku: string; name: string; unit: string; qty: number; priceCents: number; amountCents: number };
export type Saved = { id: number; refNo: string; invRef: string; party: string; reason: string; at: number; totalCents: number; lines: SavedLine[] };
export type SavedRow = { id: number; refNo: string; invRef: string; party: string; reason: string; at: number; totalCents: number; itemCount: number };
export type SavedPage = { items: SavedRow[]; total: number };

/** What the Return screens need: their words, and the calls of one kind of return. */
export type ReturnAdapter = {
  title: string;
  editTitle: string;
  /** "Customer" or "Supplier". */
  partyLabel: string;
  /** "sold" or "delivered". */
  verb: string;
  /** "invoice" or "delivery". */
  doc: string;
  /** "come back" or "go back". */
  canBack: string;
  /** "came back" or "went back". */
  wentBack: string;
  editMenu: string;
  source: (invRef: string) => Promise<Source>;
  nextRef: () => Promise<string>;
  save: (input: ReturnInput) => Promise<Saved>;
  list: (query: string, offset: number, limit: number) => Promise<SavedPage>;
  find: (no: string) => Promise<Saved>;
  line: (itemId: number, qty: number, priceCents: number) => Promise<Saved>;
  deleteLine: (itemId: number) => Promise<Saved | null>;
  deleteAll: (id: number) => Promise<void>;
  header: (id: number, at: number, reason: string) => Promise<Saved>;
};

const fromSales = (r: SalesReturn): Saved => ({
  id: r.id,
  refNo: r.refNo,
  invRef: r.invRef,
  party: r.customer,
  reason: r.reason,
  at: r.at,
  totalCents: r.totalCents,
  lines: r.lines.map((l) => ({ id: l.id, itemId: l.saleItemId, sku: l.sku, name: l.name, unit: l.unit, qty: l.qty, priceCents: l.priceCents, amountCents: l.amountCents })),
});

export const salesAdapter: ReturnAdapter = {
  title: "Sales Return",
  editTitle: "Edit Delete Sales Return",
  partyLabel: "Customer",
  verb: "sold",
  doc: "invoice",
  canBack: "come back",
  wentBack: "came back",
  editMenu: "Edit Delete Sales Return",
  source: async (invRef) => {
    const inv = await salesReturnsApi.invoice(invRef);
    return {
      id: inv.saleId,
      invRef: inv.invRef,
      party: inv.customer,
      invType: inv.invType,
      at: inv.soldAt,
      lines: inv.lines.map((l) => ({ itemId: l.saleItemId, sku: l.sku, name: l.name, unit: l.unit, qty: l.soldQty, backQty: l.returnedQty, priceCents: l.priceCents })),
    };
  },
  nextRef: () => salesReturnsApi.nextRef(),
  save: async (input) => fromSales(await salesReturnsApi.save(input)),
  list: async (query, offset, limit) => {
    const p = await salesReturnsApi.list(query, offset, limit);
    return {
      total: p.total,
      items: p.items.map((r) => ({ id: r.id, refNo: r.refNo, invRef: r.invRef, party: r.customer, reason: r.reason, at: r.at, totalCents: r.totalCents, itemCount: r.itemCount })),
    };
  },
  find: async (no) => fromSales(await salesReturnsApi.find(no)),
  line: async (itemId, qty, price) => fromSales(await salesReturnsApi.line(itemId, qty, price)),
  deleteLine: async (itemId) => {
    const r = await salesReturnsApi.deleteLine(itemId);
    return r ? fromSales(r) : null;
  },
  deleteAll: (id) => salesReturnsApi.deleteAll(id),
  header: async (id, at, reason) => fromSales(await salesReturnsApi.header(id, at, reason)),
};

const fromPurchase = (r: PurchaseReturn): Saved => ({
  id: r.id,
  refNo: r.refNo,
  invRef: r.invRef,
  party: r.supplier,
  reason: r.reason,
  at: r.at,
  totalCents: r.totalCents,
  lines: r.lines.map((l) => ({ id: l.id, itemId: l.purchaseItemId, sku: l.sku, name: l.name, unit: l.unit, qty: l.qty, priceCents: l.priceCents, amountCents: l.amountCents })),
});

export const purchaseAdapter: ReturnAdapter = {
  title: "Purchase Return",
  editTitle: "Edit Delete Purchase Return",
  partyLabel: "Supplier",
  verb: "delivered",
  doc: "delivery",
  canBack: "go back",
  wentBack: "went back",
  editMenu: "Edit Delete Purchase Return",
  source: async (invRef) => {
    const d = await purchaseReturnsApi.invoice(invRef);
    return {
      id: d.purchaseId,
      invRef: d.invRef,
      party: d.supplier,
      invType: d.invType,
      at: d.boughtAt,
      lines: d.lines.map((l) => ({ itemId: l.purchaseItemId, sku: l.sku, name: l.name, unit: l.unit, qty: l.boughtQty, backQty: l.returnedQty, priceCents: l.priceCents })),
    };
  },
  nextRef: () => purchaseReturnsApi.nextRef(),
  save: async (input) => fromPurchase(await purchaseReturnsApi.save(input)),
  list: async (query, offset, limit) => {
    const p = await purchaseReturnsApi.list(query, offset, limit);
    return {
      total: p.total,
      items: p.items.map((r) => ({ id: r.id, refNo: r.refNo, invRef: r.invRef, party: r.supplier, reason: r.reason, at: r.at, totalCents: r.totalCents, itemCount: r.itemCount })),
    };
  },
  find: async (no) => fromPurchase(await purchaseReturnsApi.find(no)),
  line: async (itemId, qty, price) => fromPurchase(await purchaseReturnsApi.line(itemId, qty, price)),
  deleteLine: async (itemId) => {
    const r = await purchaseReturnsApi.deleteLine(itemId);
    return r ? fromPurchase(r) : null;
  },
  deleteAll: (id) => purchaseReturnsApi.deleteAll(id),
  header: async (id, at, reason) => fromPurchase(await purchaseReturnsApi.header(id, at, reason)),
};
