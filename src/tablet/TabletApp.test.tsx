import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { TabletApp } from "./TabletApp";
import { today } from "../lib/format";
import { addDays } from "../lib/terms";
import { lastInvRef } from "../lib/lastInvRef";

// Made-up store data (never real store data).
const me = { user: { id: 2, username: "ana", staffName: "Sample Ana", level: "cashier" }, storeName: "Sample Store" };
const coupling = { id: 1, sku: "PLU-1", name: "TEST COUPLING 1", unit: "pc", priceCents: 2_500, costCents: 1_800, stock: 10, stockCounted: true, active: true, lowStock: false, reorderSet: true, reorderLevel: 2, location: "", levels: { creditCents: 0, priceACents: 0, priceBCents: 0 } };
const nails = { ...coupling, id: 2, sku: "NAI-2", name: "TEST NAILS", unit: "kg", stock: 1, lowStock: true, reorderLevel: 5 };
const quote = {
  lines: [{ productId: 1, sku: "PLU-1", name: "TEST COUPLING 1", unit: "pc", qty: 2, priceCents: 2_500, listPriceCents: 2_500, discountCents: 0, lineTotalCents: 5_000 }],
  totals: { subtotalCents: 5_000, totalCents: 5_000 },
};

type Route = (body: unknown) => { status: number; json?: unknown };
let routes: Record<string, Route>;
const calls: { path: string; body: unknown }[] = [];

beforeEach(() => {
  lastInvRef.set("");
  calls.length = 0;
  routes = {
    "GET /api/me": () => ({ status: 401, json: { kind: "logged_off", message: "Log on first." } }),
    "POST /api/logon": (b) => ((b as { password: string }).password === "1234" ? { status: 200, json: me } : { status: 400, json: { kind: "invalid", message: "Wrong Username or Password." } }),
    "GET /api/products": () => ({ status: 200, json: { items: [coupling, nails], total: 2 } }),
    "POST /api/cmd/cart_quote": () => ({ status: 200, json: quote }),
    "POST /api/cmd/item_terms_list": () => ({ status: 200, json: [] }),
    "POST /api/checkout": () => ({ status: 200, json: { invRef: "T-501", totals: { totalCents: 5_000 } } }),
    "GET /api/customers/past": () => ({
      status: 200,
      json: [
        { name: "SAMPLE BUILDER", address: "Sample St.", lastSaleMs: Date.UTC(2026, 11, 17) },
        { name: "SAMPLE NEVER", address: "", lastSaleMs: null },
      ],
    }),
  };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: { method?: string; body?: string }) => {
      const path = url.split("?")[0]!;
      const body = init?.body ? JSON.parse(init.body) : undefined;
      calls.push({ path, body });
      const r = routes[`${init?.method ?? "GET"} ${path}`]?.(body) ?? { status: 404, json: { kind: "not_found", message: "?" } };
      return { ok: r.status < 300, status: r.status, json: async () => r.json };
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());

describe("cashier tablet (8.2)", () => {
  it("logs on, adds an item twice, and saves the invoice on the PC", async () => {
    render(<TabletApp />);
    fireEvent.change(await screen.findByLabelText("Username"), { target: { value: "ana" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "nope" } });
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    expect(await screen.findByText("Wrong Username or Password.")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "1234" } });
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    const item = await screen.findByRole("button", { name: /TEST COUPLING 1/ });
    fireEvent.click(item);
    // The PC's Qty box in simple tablet mode: Qty and Unit side by side, pencil beside Price; extras behind More options.
    const qty = screen.getByRole("dialog", { name: "TEST COUPLING 1" });
    expect((within(qty).getByLabelText("Unit") as HTMLInputElement).value).toBe("pc");
    expect(within(qty).getByRole("button", { name: "Change the price" })).toBeTruthy();
    expect(within(qty).queryByRole("button", { name: /Price history/ })).toBeNull();
    fireEvent.click(within(qty).getByRole("button", { name: /More options/ }));
    expect(within(qty).getByRole("button", { name: /Price history/ })).toBeTruthy();
    fireEvent.change(within(qty).getByLabelText("Qty"), { target: { value: "2" } });
    fireEvent.click(within(qty).getByRole("button", { name: "Accept" }));
    expect(await screen.findByLabelText("TOTAL DUE")).toBeTruthy();
    await vi.waitFor(() => expect(screen.getByLabelText("TOTAL DUE").textContent).toBe("₱50.00"));
    fireEvent.change(screen.getByLabelText("INV REF NO"), { target: { value: "T-501" } });
    fireEvent.click(screen.getByRole("button", { name: "SAVE" }));
    fireEvent.click(within(screen.getByRole("dialog", { name: "Billing" })).getByRole("button", { name: "Yes" }));
    expect(await screen.findByText(/Saved INV REF NO T-501 · ₱50.00/)).toBeTruthy();
    const saved = calls.find((c) => c.path === "/api/checkout")!.body as { lines: unknown; invoice: { invRef: string; invType: string } };
    expect(saved.lines).toEqual([{ productId: 1, qty: 2, level: "retail" }]);
    expect(saved.invoice).toMatchObject({ invRef: "T-501", invType: "CASH" });
  });

  it("every item shows UM, Unit Price, Retail and Stock on Hand, and warns when low", async () => {
    routes["GET /api/me"] = () => ({ status: 200, json: me });
    render(<TabletApp />);
    const nail = await screen.findByRole("button", { name: /TEST NAILS/ });
    expect(nail.textContent).toContain("kg");
    expect(nail.textContent).toContain("₱18.00");
    expect(nail.textContent).toContain("₱25.00");
    expect(nail.textContent).toContain("Low · warn at 5");
    expect(screen.getByRole("button", { name: /TEST COUPLING 1/ }).textContent).not.toContain("Low");
  });

  it("Stock: a cashier types a new count, and the PC saves it", async () => {
    routes["GET /api/me"] = () => ({ status: 200, json: me });
    routes["GET /api/moves"] = () => ({ status: 200, json: { item: {}, rows: [], totalRows: 0, closing: 10, difference: null } });
    routes["POST /api/stock"] = (b) => ({ status: 200, json: { ...coupling, stock: (b as { qty: number }).qty } });
    render(<TabletApp />);
    fireEvent.click(await screen.findByRole("button", { name: "Stock" }));
    fireEvent.click(await screen.findByRole("button", { name: "Stock of TEST COUPLING 1" }));
    const sheet = screen.getByRole("dialog", { name: "Count TEST COUPLING 1" });
    fireEvent.change(within(sheet).getByPlaceholderText("Type the count"), { target: { value: "7" } });
    fireEvent.click(within(sheet).getByRole("button", { name: "Save count" }));
    expect(await within(sheet).findByText(/Stock on Hand 10 → 7 pc/)).toBeTruthy();
    expect(calls.find((c) => c.path === "/api/stock")!.body).toEqual({ id: 1, qty: 7, note: "" });
  });

  it("Receive: a delivery from a supplier adds stock", async () => {
    routes["GET /api/me"] = () => ({ status: 200, json: me });
    routes["GET /api/suppliers"] = () => ({ status: 200, json: { items: [{ id: 3, name: "SAMPLE SUPPLY", code: "1" }], total: 1 } });
    routes["POST /api/purchase"] = () => ({ status: 200, json: { invRef: "DR-7", supplier: "SAMPLE SUPPLY", items: [{}] } });
    render(<TabletApp />);
    fireEvent.click(await screen.findByRole("button", { name: "Receive" }));
    fireEvent.click(await screen.findByRole("button", { name: "Receive TEST COUPLING 1" }));
    // A real list of suppliers to tap (phones don't show browser suggestion lists).
    fireEvent.click(screen.getByRole("button", { name: /SUPPLIER/ }));
    fireEvent.click(await within(screen.getByRole("dialog", { name: "Suppliers" })).findByRole("button", { name: "SAMPLE SUPPLY" }));
    expect(screen.queryByRole("dialog", { name: "Suppliers" })).toBeNull();
    fireEvent.change(screen.getByLabelText("INV REF NO"), { target: { value: "DR-7" } });
    fireEvent.change(screen.getByLabelText("Qty of TEST COUPLING 1"), { target: { value: "12" } });
    await vi.waitFor(() => expect(screen.getByRole("button", { name: "SAVE" })).toHaveProperty("disabled", false));
    fireEvent.click(screen.getByRole("button", { name: "SAVE" }));
    fireEvent.click(within(screen.getByRole("dialog", { name: "Save delivery" })).getByRole("button", { name: "Yes" }));
    expect(await screen.findByText(/Saved delivery DR-7 from SAMPLE SUPPLY/)).toBeTruthy();
    expect(calls.find((c) => c.path === "/api/purchase")!.body).toMatchObject({
      supplier: "SAMPLE SUPPLY",
      invRef: "DR-7",
      lines: [{ productId: 1, qty: 12, costCents: 1_800, retailCents: 2_500, freightCents: 0 }],
    });
  });

  it("Receive: + Add supplier saves a new one and picks it", async () => {
    routes["GET /api/me"] = () => ({ status: 200, json: me });
    routes["GET /api/suppliers"] = () => ({ status: 200, json: { items: [], total: 0 } });
    routes["POST /api/suppliers"] = (b) => ({ status: 200, json: { id: 4, name: (b as { name: string }).name, code: "2" } });
    render(<TabletApp />);
    fireEvent.click(await screen.findByRole("button", { name: "Receive" }));
    fireEvent.click(await screen.findByRole("button", { name: "Receive TEST COUPLING 1" }));
    fireEvent.click(screen.getByRole("button", { name: /SUPPLIER/ }));
    const picker = screen.getByRole("dialog", { name: "Suppliers" });
    expect(await within(picker).findByText(/No suppliers yet/)).toBeTruthy();
    fireEvent.change(within(picker).getByLabelText("Search suppliers"), { target: { value: "NEW  HARDWARE" } });
    fireEvent.click(await within(picker).findByRole("button", { name: /\+ Add supplier: NEW HARDWARE/ }));
    await vi.waitFor(() => expect(screen.queryByRole("dialog", { name: "Suppliers" })).toBeNull());
    expect(calls.find((c) => c.path === "/api/suppliers" && c.body)!.body).toEqual({ name: "NEW HARDWARE" });
    expect(screen.getByRole("button", { name: /SUPPLIER/ }).textContent).toContain("NEW HARDWARE");
  });

  it("Sell: INV REF NO takes letters, a used one is saved with a mark, and the next one follows it", async () => {
    routes["GET /api/me"] = () => ({ status: 200, json: me });
    routes["POST /api/cmd/inv_ref_next"] = (b) => ({ status: 200, json: (b as { last: string }).last === "ALEX 01/" ? "ALEX 02/" : "" });
    routes["POST /api/checkout"] = (b) => ({ status: 200, json: { invRef: (b as { invoice: { invRef: string } }).invoice.invRef, totals: { totalCents: 5_000 } } });
    routes["POST /api/cmd/inv_ref_help"] = (b) =>
      (b as { typed: string }).typed === "ALEX 01" ? { status: 200, json: { taken: true, free: ["ALEX 01/", "ALEX 01//"] } } : { status: 200, json: { taken: false, free: [] } };
    render(<TabletApp />);
    fireEvent.click(await screen.findByRole("button", { name: /TEST COUPLING 1/ }));
    fireEvent.click(within(screen.getByRole("dialog", { name: "TEST COUPLING 1" })).getByRole("button", { name: "Accept" }));
    const ref = screen.getByLabelText("INV REF NO") as HTMLInputElement;
    expect(ref.value).toBe("");
    expect(calls.some((c) => c.path === "/api/cmd/inv_ref_next")).toBe(false);
    expect(ref.getAttribute("inputmode")).toBeNull();
    fireEvent.change(ref, { target: { value: "ALEX 01" } });
    const note = await screen.findByRole("status", { name: "INV REF NO already used" });
    expect(note.textContent).toContain("SAVE will use ALEX 01/");
    await vi.waitFor(() => expect(screen.getByRole("button", { name: "SAVE" })).toHaveProperty("disabled", false));
    fireEvent.click(screen.getByRole("button", { name: "SAVE" }));
    const ask = screen.getByRole("dialog", { name: "Billing" });
    expect(ask.textContent).toContain("INV REF NO ALEX 01/ (ALEX 01 is already used)");
    fireEvent.click(within(ask).getByRole("button", { name: "Yes" }));
    await vi.waitFor(() => expect(calls.some((c) => c.path === "/api/checkout")).toBe(true));
    expect((calls.find((c) => c.path === "/api/checkout")!.body as { invoice: { invRef: string } }).invoice.invRef).toBe("ALEX 01/");
    await vi.waitFor(() => expect((screen.getByLabelText("INV REF NO") as HTMLInputElement).value).toBe("ALEX 02/"));
  });

  it("CHARGE needs the customer and terms before SAVE", async () => {
    routes["GET /api/me"] = () => ({ status: 200, json: me });
    render(<TabletApp />);
    fireEvent.click(await screen.findByRole("button", { name: /TEST COUPLING 1/ }));
    fireEvent.click(within(screen.getByRole("dialog", { name: "TEST COUPLING 1" })).getByRole("button", { name: "Accept" }));
    fireEvent.change(screen.getByLabelText("INV REF NO"), { target: { value: "T-502" } });
    fireEvent.click(screen.getByRole("radio", { name: "CHARGE" }));
    expect(screen.getByText("A CHARGE invoice needs the CUSTOMER.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "SAVE" })).toHaveProperty("disabled", true);

    // CUSTOMER: the past customers, newest buyer first; picking one fills the ADDRESS.
    fireEvent.click(screen.getByRole("button", { name: /CUSTOMER/ }));
    const picker = screen.getByRole("dialog", { name: "Past customers" });
    expect(await within(picker).findByText("SAMPLE BUILDER")).toBeTruthy();
    expect(within(picker).getByText(/Last bought/)).toBeTruthy();
    expect(within(picker).getByText("No invoice yet")).toBeTruthy();
    fireEvent.click(within(picker).getByText("SAMPLE BUILDER"));
    expect((screen.getByLabelText("ADDRESS") as HTMLInputElement).value).toBe("Sample St.");
    fireEvent.change(screen.getByLabelText("TERMS"), { target: { value: "30_DAYS" } });
    expect(screen.getByLabelText("Encode by:")).toHaveProperty("value", "ana");
    fireEvent.click(screen.getByRole("button", { name: "SAVE" }));
    fireEvent.click(within(screen.getByRole("dialog", { name: "Billing" })).getByRole("button", { name: "Yes" }));
    await vi.waitFor(() => expect(calls.some((c) => c.path === "/api/checkout")).toBe(true));
    expect(calls.find((c) => c.path === "/api/checkout")!.body).toMatchObject({
      customer: "SAMPLE BUILDER",
      payment: { method: "Charge" },
      invoice: { invRef: "T-502", invType: "CHARGE", terms: "30_DAYS", address: "Sample St." },
    });
  });

  it("a cashier fixes the Qty of an item on a saved invoice", async () => {
    routes["GET /api/me"] = () => ({ status: 200, json: me });
    const inv = (qty: number) => ({
      saleId: 9,
      invRef: "T-501",
      soldAt: Date.UTC(2026, 11, 18, 2),
      customer: "SAMPLE BUILDER",
      address: "",
      invType: "CHARGE",
      terms: "30_DAYS",
      encodedBy: "ana",
      agent: "",
      discountCents: 0,
      totalCents: qty * 26_500,
      lines: [{ id: 77, productId: 1, sku: "CEM-1", name: "SAMPLE CEMENT 40KG", unit: "bag", qty, priceCents: 26_500, discountCents: 0, amountCents: qty * 26_500 }],
    });
    routes["GET /api/invoices"] = () => ({
      status: 200,
      json: { items: [{ id: 9, invRef: "T-501", createdAt: Date.UTC(2026, 11, 18, 2), customer: "SAMPLE BUILDER", invType: "CHARGE", encodedBy: "ana", totals: { totalCents: 318_000 } }], total: 1 },
    });
    routes["GET /api/invoice"] = () => ({ status: 200, json: inv(12) });
    routes["POST /api/invoice/line"] = () => ({ status: 200, json: inv(10) });
    render(<TabletApp />);
    fireEvent.click(await screen.findByRole("button", { name: "Invoices" }));
    fireEvent.click(await screen.findByRole("button", { name: "Invoice T-501" }));
    const sheet = await screen.findByRole("dialog", { name: "INV REF NO T-501" });
    fireEvent.click(within(sheet).getByRole("row", { name: "Fix SAMPLE CEMENT 40KG" }));
    const qty = screen.getByRole("dialog", { name: "Qty of SAMPLE CEMENT 40KG" });
    expect((within(qty).getByLabelText("Unit") as HTMLInputElement).value).toBe("bag");
    fireEvent.click(within(qty).getByRole("button", { name: "One less" }));
    fireEvent.click(within(qty).getByRole("button", { name: "One less" }));
    expect((within(qty).getByLabelText("Qty") as HTMLInputElement).value).toBe("10");
    fireEvent.click(within(qty).getByRole("button", { name: "Update" }));
    expect(await within(sheet).findByText(/Qty 12 → 10 bag/)).toBeTruthy();
    expect(calls.find((c) => c.path === "/api/invoice/line")!.body).toEqual({ lineId: 77, qty: 10, priceCents: 26_500 });
  });

  it("To do shows how many to count and how many are low", async () => {
    routes["GET /api/me"] = () => ({ status: 200, json: me });
    routes["GET /api/low"] = () => ({ status: 200, json: { items: [nails], total: 1, notCounted: 7 } });
    routes["GET /api/tocount"] = () => ({ status: 200, json: { items: [{ ...coupling, stockCounted: false }], total: 7 } });
    render(<TabletApp />);
    fireEvent.click(await screen.findByRole("button", { name: "To do" }));
    expect(await screen.findByRole("radio", { name: /7\s*to count/ })).toBeTruthy();
    expect(screen.getByRole("radio", { name: /1\s*low on stock/ })).toBeTruthy();
    expect(await screen.findByRole("button", { name: "Stock of TEST COUPLING 1" })).toBeTruthy();
    fireEvent.click(screen.getByRole("radio", { name: /low on stock/ }));
    expect(await screen.findByRole("button", { name: "Stock of TEST NAILS" })).toBeTruthy();
  });

  it("Clear asks first, and No keeps the invoice", async () => {
    routes["GET /api/me"] = () => ({ status: 200, json: me });
    render(<TabletApp />);
    fireEvent.click(await screen.findByRole("button", { name: /TEST COUPLING 1/ }));
    fireEvent.click(within(screen.getByRole("dialog", { name: "TEST COUPLING 1" })).getByRole("button", { name: "Accept" }));
    fireEvent.click(screen.getAllByRole("button", { name: "Clear" })[0]!);
    const ask = screen.getByRole("dialog", { name: "Clear" });
    expect(within(ask).getByText("Are you sure?")).toBeTruthy();
    fireEvent.click(within(ask).getByRole("button", { name: "No, keep it" }));
    expect(screen.getByRole("row", { name: "Change TEST COUPLING 1" })).toBeTruthy();
    fireEvent.click(screen.getAllByRole("button", { name: "Clear" })[0]!);
    fireEvent.click(within(screen.getByRole("dialog", { name: "Clear" })).getByRole("button", { name: "Yes, clear" }));
    expect(screen.queryByRole("row", { name: "Change TEST COUPLING 1" })).toBeNull();
  });

  it("an encoder adds a new item on the tablet, and is told the rest is on the PC", async () => {
    const enc = { ...me, user: { ...me.user, username: "eli", staffName: "Sample Eli", level: "encoder" } };
    routes["GET /api/me"] = () => ({ status: 200, json: enc });
    routes["GET /api/item/lists"] = () => ({ status: 200, json: { categories: ["PLUMBING"], units: [["pc", false], ["kg", true]] } });
    routes["GET /api/item/code"] = () => ({ status: 200, json: "PLU-7" });
    routes["POST /api/item"] = (b) => ({ status: 200, json: { ...coupling, id: 9, name: (b as { name: string }).name, sku: "PLU-7" } });
    sessionStorage.clear();
    render(<TabletApp />);
    // Right after log on: a window says the encoder's level has more on the PC.
    const more = await screen.findByRole("dialog", { name: "More on the PC" });
    expect(within(more).getByText(/You are an encoder/)).toBeTruthy();
    fireEvent.click(within(more).getByRole("button", { name: "OK" }));
    expect(screen.queryByRole("dialog", { name: "More on the PC" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Stock" }));
    fireEvent.click(await screen.findByRole("button", { name: "New item" }));
    const form = screen.getByRole("dialog", { name: "New item" });
    fireEvent.change(within(form).getByLabelText("Description"), { target: { value: "sample elbow 1/2" } });
    await within(form).findByRole("option", { name: "PLUMBING" });
    fireEvent.change(within(form).getByLabelText("Category"), { target: { value: "PLUMBING" } });
    await vi.waitFor(() => expect((within(form).getByLabelText("Item Code") as HTMLInputElement).value).toBe("PLU-7"));
    fireEvent.change(within(form).getByLabelText("Retail Price"), { target: { value: "45" } });
    fireEvent.click(within(form).getByRole("button", { name: "Add item" }));
    await vi.waitFor(() => expect(calls.some((c) => c.path === "/api/item")).toBe(true));
    expect(calls.find((c) => c.path === "/api/item")!.body).toMatchObject({ id: null, name: "SAMPLE ELBOW 1/2", sku: "PLU-7", category: "PLUMBING", priceCents: 4_500, reorderLevel: null });
  });

  it("a cashier sees no New item", async () => {
    routes["GET /api/me"] = () => ({ status: 200, json: me });
    render(<TabletApp />);
    fireEvent.click(await screen.findByRole("button", { name: "Stock" }));
    await screen.findByRole("button", { name: "Stock of TEST COUPLING 1" });
    expect(screen.queryByRole("button", { name: "New item" })).toBeNull();
    expect(screen.queryByText(/You are an/)).toBeNull();
  });

  it("the ? opens the tablet guide", async () => {
    routes["GET /api/me"] = () => ({ status: 200, json: me });
    render(<TabletApp />);
    fireEvent.click(await screen.findByRole("button", { name: "Guide" }));
    const guide = screen.getByRole("dialog", { name: "Guide" });
    expect(within(guide).getByText("Lesson 11: The tablet")).toBeTruthy();
    expect(within(guide).getByText(/logged on as a cashier/)).toBeTruthy();
  });

  it("a cashier saves an override and whole-invoice discount without a supervisor popup", async () => {
    routes["GET /api/me"] = () => ({ status: 200, json: me });
    render(<TabletApp />);
    fireEvent.click(await screen.findByRole("button", { name: /TEST COUPLING 1/ }));
    const box = screen.getByRole("dialog", { name: "TEST COUPLING 1" });
    fireEvent.change(within(box).getByLabelText("Price"), { target: { value: "22" } });
    fireEvent.change(within(box).getByLabelText(/Reason/), { target: { value: "suki" } });
    fireEvent.change(within(box).getByLabelText("Discount"), { target: { value: "5%" } });
    fireEvent.click(within(box).getByRole("button", { name: "Accept" }));
    fireEvent.click(await screen.findByRole("button", { name: "Discount on the whole invoice" }));
    const disc = screen.getByRole("dialog", { name: "Discount on the invoice" });
    fireEvent.change(within(disc).getByLabelText("Discount"), { target: { value: "10" } });
    fireEvent.click(within(disc).getByRole("button", { name: "Accept" }));
    fireEvent.change(screen.getByLabelText("INV REF NO"), { target: { value: "T-504" } });
    fireEvent.click(screen.getByRole("button", { name: "SAVE" }));
    const ask = screen.getByRole("dialog", { name: "Billing" });
    expect(within(ask).queryByLabelText("Supervisor Username")).toBeNull();
    expect(within(ask).getByRole("button", { name: "Yes" })).toHaveProperty("disabled", false);
    fireEvent.click(within(ask).getByRole("button", { name: "Yes" }));
    await vi.waitFor(() => expect(calls.some((c) => c.path === "/api/checkout")).toBe(true));
    expect(calls.find((c) => c.path === "/api/checkout")!.body).toMatchObject({
      lines: [{ productId: 1, qty: 1, level: "retail", adjust: { overrideCents: 2_200, reason: "suki", discount: { kind: "percent", value: 5 } } }],
      discount: { kind: "amount", value: 1_000 },
    });
    expect(calls.some((c) => c.path === "/api/cmd/cart_quote")).toBe(true);
  });

  it("+ New customer can add their address and contact no. first", async () => {
    routes["GET /api/me"] = () => ({ status: 200, json: me });
    routes["POST /api/customers/new"] = (b) => ({ status: 200, json: { id: 9, code: "C-9", name: (b as { name: string }).name, address: "Sample Road", contact: "0900" } });
    render(<TabletApp />);
    fireEvent.click(await screen.findByRole("button", { name: /TEST COUPLING 1/ }));
    fireEvent.click(within(screen.getByRole("dialog", { name: "TEST COUPLING 1" })).getByRole("button", { name: "Accept" }));
    fireEvent.click(screen.getByRole("radio", { name: "CHARGE" }));
    fireEvent.click(screen.getByRole("button", { name: /CUSTOMER/ }));
    fireEvent.change(await screen.findByLabelText("Search customers"), { target: { value: "sample new buyer" } });
    fireEvent.click(await screen.findByRole("button", { name: /New customer: SAMPLE NEW BUYER/ }));
    const form = screen.getByRole("dialog", { name: "Add a customer" });
    fireEvent.change(within(form).getByLabelText("Address"), { target: { value: "Sample Road" } });
    fireEvent.change(within(form).getByLabelText("Contact no."), { target: { value: "0900" } });
    fireEvent.click(within(form).getByRole("button", { name: "Add customer" }));
    await vi.waitFor(() => expect((screen.getByLabelText("ADDRESS") as HTMLInputElement).value).toBe("Sample Road"));
    expect(calls.find((c) => c.path === "/api/customers/new")!.body).toEqual({ name: "SAMPLE NEW BUYER", address: "Sample Road", contact: "0900" });
  });

  it("TERMS takes any number of days or a due date", async () => {
    routes["GET /api/me"] = () => ({ status: 200, json: me });
    render(<TabletApp />);
    fireEvent.click(await screen.findByRole("button", { name: /TEST COUPLING 1/ }));
    fireEvent.click(within(screen.getByRole("dialog", { name: "TEST COUPLING 1" })).getByRole("button", { name: "Accept" }));
    fireEvent.click(screen.getByRole("radio", { name: "CHARGE" }));
    fireEvent.change(screen.getByLabelText("TERMS"), { target: { value: "__other" } });
    fireEvent.change(screen.getByLabelText("Days to pay"), { target: { value: "40" } });
    expect(screen.getByText(/Due .* \(40 days\)/)).toBeTruthy();
    expect((screen.getByLabelText("Days to pay") as HTMLInputElement).value).toBe("40");
    fireEvent.change(screen.getByLabelText("or Due date"), { target: { value: addDays(today(), 10) } });
    expect(screen.getByText(/\(10 days\)/)).toBeTruthy();
  });

  it("a CASH sale paid by GCash needs its REF NO.", async () => {
    routes["GET /api/me"] = () => ({ status: 200, json: me });
    render(<TabletApp />);
    fireEvent.click(await screen.findByRole("button", { name: /TEST COUPLING 1/ }));
    fireEvent.click(within(screen.getByRole("dialog", { name: "TEST COUPLING 1" })).getByRole("button", { name: "Accept" }));
    fireEvent.change(screen.getByLabelText("INV REF NO"), { target: { value: "T-503" } });
    fireEvent.change(screen.getByLabelText("MODE OF PAYMENT"), { target: { value: "GCash" } });
    expect(screen.getByText("Type the REF NO. of the GCash payment.")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("REF NO."), { target: { value: "GC-1" } });
    expect(screen.getByRole("button", { name: "SAVE" })).toHaveProperty("disabled", false);
  });

  it("Receive and Sell have inline − / + qty steppers right while choosing items", async () => {
    routes["GET /api/me"] = () => ({ status: 200, json: me });
    render(<TabletApp />);
    // Sell: quick + 1 adds 1, then + / − adjust right on the list, down to 0 removes it.
    const quickAdds = await screen.findAllByRole("button", { name: "Add 1 to invoice" });
    fireEvent.click(quickAdds[0]!);
    expect(screen.getByRole("button", { name: "Edit qty of TEST COUPLING 1" }).textContent).toContain("1");
    fireEvent.click(screen.getByRole("button", { name: "One more TEST COUPLING 1" }));
    expect(screen.getByRole("button", { name: "Edit qty of TEST COUPLING 1" }).textContent).toContain("2");
    fireEvent.click(screen.getByRole("button", { name: "One less TEST COUPLING 1" }));
    expect(screen.getByRole("button", { name: "Edit qty of TEST COUPLING 1" }).textContent).toContain("1");
    fireEvent.click(screen.getByRole("button", { name: "One less TEST COUPLING 1" }));
    expect(screen.queryByRole("button", { name: "Edit qty of TEST COUPLING 1" })).toBeNull();

    // Receive: tap item adds 1, then + / − adjust qty right on the list, down to 0 removes it.
    fireEvent.click(screen.getByRole("button", { name: "Receive" }));
    fireEvent.click(await screen.findByRole("button", { name: "Receive TEST COUPLING 1" }));
    expect((screen.getByLabelText("Choose qty of TEST COUPLING 1") as HTMLInputElement).value).toBe("1");
    fireEvent.click(screen.getByRole("button", { name: "One more TEST COUPLING 1" }));
    fireEvent.click(screen.getByRole("button", { name: "One more TEST COUPLING 1" }));
    expect((screen.getByLabelText("Choose qty of TEST COUPLING 1") as HTMLInputElement).value).toBe("3");
    fireEvent.click(screen.getByRole("button", { name: "One less TEST COUPLING 1" }));
    expect((screen.getByLabelText("Choose qty of TEST COUPLING 1") as HTMLInputElement).value).toBe("2");
    fireEvent.click(screen.getByRole("button", { name: "One less TEST COUPLING 1" }));
    fireEvent.click(screen.getByRole("button", { name: "One less TEST COUPLING 1" }));
    expect(screen.queryByLabelText("Choose qty of TEST COUPLING 1")).toBeNull();
    expect(screen.getByRole("button", { name: "Receive TEST COUPLING 1" })).toBeTruthy();
  });
});
