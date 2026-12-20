import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { UserContext } from "../auth/AuthGate";
import { BillingScreen } from "./BillingScreen";
import { lastInvRef } from "../../lib/lastInvRef";
import { bookletsApi, invRefApi, itemTermsApi, customersApi, pricesApi, productsApi, salesApi, type Discount, type LineAdjust, type Product, type Quote, type Sale } from "../../lib/api";

vi.mock("../../lib/api", () => ({
  customersApi: { search: vi.fn() },
  productsApi: { list: vi.fn() },
  salesApi: { quote: vi.fn(), checkout: vi.fn() },
  stockApi: { ledger: vi.fn(), exportCsv: vi.fn() },
  pricesApi: { history: vi.fn(), at: vi.fn(), set: vi.fn() },
  bookletsApi: { of: vi.fn() },
  invRefApi: { next: vi.fn(), help: vi.fn() },
  itemTermsApi: { list: vi.fn(), save: vi.fn(), remove: vi.fn() },
}));
const customers = vi.mocked(customersApi);
const products = vi.mocked(productsApi);
const sales = vi.mocked(salesApi);

// Made-up items (never real store data).
const NO_LEVELS = { creditCents: 0, priceACents: 0, priceBCents: 0 };
const coupling: Product = {
  id: 1, sku: "TST001", name: "TEST COUPLING 1", category: "Plumbing", unit: "pc", priceCents: 2_500, priceHasVat: true,
  typedPriceCents: 2_500, costCents: 700, stock: 12, reorderLevel: 0, lumber: null, active: true, lowStock: false,
  levels: { creditCents: 2_750, priceACents: 2_600, priceBCents: 0 }, typedLevels: NO_LEVELS, location: "FRONT001", stockCounted: true, reorderSet: true,
};
const elbow: Product = { ...coupling, id: 2, sku: "TST002", name: "TEST ELBOW 1", priceCents: 1_800, levels: NO_LEVELS, location: "", stockCounted: true, reorderSet: true };

const PRICE = { retail: (p: Product) => p.priceCents, terms30: (p: Product) => p.levels.creditCents, terms60: (p: Product) => p.levels.priceACents, wholesale: () => 0 };

function quoteOf(lines: { productId: number; qty: number; level?: keyof typeof PRICE; adjust?: LineAdjust }[], discount?: Discount): Quote {
  const out = lines.map((l) => {
    const p = l.productId === 1 ? coupling : elbow;
    const list = PRICE[l.level ?? "retail"](p);
    const price = l.adjust?.overrideCents ?? list;
    const gross = Math.round(price * l.qty);
    const d = l.adjust?.discount;
    const disc = !d || d.kind === "none" ? 0 : d.kind === "percent" ? Math.round((gross * d.value) / 100) : d.value;
    return {
      productId: p.id, sku: p.sku, name: p.name, unit: p.unit, qty: l.qty, priceCents: price, listPriceCents: list, discountCents: disc,
      lineTotalCents: gross - disc, stock: p.stock, level: l.level ?? "retail", overrideReason: l.adjust?.reason ?? "",
    };
  });
  const sub = out.reduce((s, l) => s + l.lineTotalCents, 0);
  const off = !discount || discount.kind === "none" ? 0 : discount.kind === "percent" ? Math.round((sub * discount.value) / 100) : discount.value;
  return { lines: out, totals: { subtotalCents: sub, discountCents: off, totalCents: sub - off, vatableCents: 0, vatCents: 0, withVat: true } };
}

const saved = (over: Partial<Sale> = {}): Sale => ({
  id: 1, receiptNo: "00000001", createdAt: Date.now(), customer: "Cash / Walk-in", totals: quoteOf([{ productId: 1, qty: 3, level: "terms30" }]).totals,
  paymentMethod: "Cash", tenderedCents: 8_250, changeCents: 0, reference: "", itemCount: 1,
  items: [{ sku: "TST001", name: "TEST COUPLING 1", unit: "pc", qty: 3, priceCents: 2_750, lineTotalCents: 8_250, priceLevel: "terms30", listPriceCents: 2_750, discountCents: 0, overrideReason: "", saleDiscountCents: 0 }],
  invRef: "T-100", invType: "CASH", terms: "CASH", poNumber: "", address: "", encodedBy: "", ...over,
});

/** What a row shows: the text of each cell, or what is in its box (Qty, Uprc and Discount are typed in). */
const cellsOf = (row: HTMLElement) => within(row).getAllByRole("cell").map((c) => c.querySelector("input")?.value ?? c.textContent);
const firstLine = () => within(screen.getByRole("table", { name: "Customer Query Details" })).getAllByRole("row")[1]!;

/** Type in a cell of Customer Query Details and press Enter, like staff do. */
function typeCell(label: string, value: string) {
  const box = screen.getByLabelText(label) as HTMLInputElement;
  box.focus();
  fireEvent.change(box, { target: { value } });
  fireEvent.keyDown(box, { key: "Enter" });
}

/** Type the INV REF NO, Enter to the search, pick the item and enter its Qty and price like the old keyboard flow. */
async function addLine(qty: string, choice?: RegExp) {
  const search = screen.getByLabelText("Search Stock Description");
  fireEvent.change(search, { target: { value: "test" } });
  await waitFor(() => expect(products.list).toHaveBeenLastCalledWith(expect.objectContaining({ query: "TEST" })));
  fireEvent.keyDown(search, { key: "Enter" });
  const box = await screen.findByRole("dialog", { name: "TEST COUPLING 1" });
  fireEvent.change(within(box).getByLabelText("Qty"), { target: { value: qty } });
  if (choice) fireEvent.click(within(box).getByRole("radio", { name: choice }));
  fireEvent.click(within(box).getByRole("button", { name: "Accept" }));
}

describe("BillingScreen (Customer Query & Billing Window)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    customers.search.mockResolvedValue([]);
    vi.mocked(bookletsApi).of.mockResolvedValue({ controlNo: null, outside: false });
    vi.mocked(invRefApi).next.mockResolvedValue("");
    lastInvRef.set("");
    vi.mocked(invRefApi).help.mockResolvedValue({ taken: false, free: [] });
    products.list.mockResolvedValue({ items: [coupling, elbow], total: 2 });
    sales.quote.mockImplementation(async (lines, discount) => quoteOf(lines as never, discount));
    vi.mocked(pricesApi.at).mockResolvedValue([]);
    vi.mocked(itemTermsApi.list).mockResolvedValue([]);
  });

  it("INV REF NO starts blank, offers free marked ones when used, and after SAVE follows the saved one's pattern", async () => {
    vi.mocked(invRefApi).next.mockImplementation(async (last: string) => (last === "19103dr//" ? "19104dr//" : ""));
    vi.mocked(invRefApi).help.mockImplementation(async (typed: string) =>
      typed === "19103" ? { taken: true, free: ["19103dr", "19103dr//"] } : { taken: false, free: [] },
    );
    sales.checkout.mockResolvedValue(saved({ invRef: "19103dr//" }));
    render(<BillingScreen store={null} onClose={() => {}} />);
    await screen.findByText("TEST COUPLING 1");
    const box = screen.getByLabelText("INV REF NO") as HTMLInputElement;
    // No pattern yet since the app opened: blank, nothing guessed from old invoices.
    expect(box.value).toBe("");
    expect(vi.mocked(invRefApi).next).not.toHaveBeenCalled();
    fireEvent.change(box, { target: { value: "19103" } });
    const note = await screen.findByRole("status", { name: "INV REF NO already used" });
    expect(note.textContent).toContain("19103 is already used");
    expect(note.textContent).toContain("SAVE will add a mark: 19103dr");
    fireEvent.click(within(note).getByRole("button", { name: "19103dr//" }));
    expect(box.value).toBe("19103dr//");
    await addLine("1");
    fireEvent.click(screen.getByRole("button", { name: "SAVE" }));
    fireEvent.click(within(await screen.findByRole("dialog", { name: "Billing" })).getByRole("button", { name: "Yes" }));
    fireEvent.click(await screen.findByRole("button", { name: "Next invoice" }));
    await waitFor(() => expect((screen.getByLabelText("INV REF NO") as HTMLInputElement).value).toBe("19104dr//"));
    expect(vi.mocked(invRefApi).next).toHaveBeenCalledWith("19103dr//");
  });

  it("SAVE keeps a used INV REF NO by adding the first free mark after it", async () => {
    vi.mocked(invRefApi).help.mockImplementation(async (typed: string) =>
      typed === "ALEX 01" ? { taken: true, free: ["ALEX 01/", "ALEX 01//"] } : { taken: false, free: [] },
    );
    render(<BillingScreen store={null} onClose={() => {}} />);
    await screen.findByText("TEST COUPLING 1");
    fireEvent.change(screen.getByLabelText("INV REF NO"), { target: { value: "ALEX 01" } });
    await addLine("1");
    fireEvent.click(screen.getByRole("button", { name: "SAVE" }));
    const ask = await screen.findByRole("dialog", { name: "Billing" });
    await waitFor(() => expect(ask.textContent).toContain("ALEX 01 is already used: this invoice is saved as ALEX 01/"));
    fireEvent.click(within(ask).getByRole("button", { name: "Yes" }));
    await waitFor(() => expect(sales.checkout).toHaveBeenCalled());
    expect(sales.checkout.mock.calls[0]![0].invoice?.invRef).toBe("ALEX 01/");
  });

  it("has the old window's columns, fields and buttons", async () => {
    render(<BillingScreen store={null} onClose={() => {}} />);
    await screen.findByText("TEST COUPLING 1");
    const headers = screen.getAllByRole("columnheader").map((h) => h.textContent);
    expect(headers.slice(0, 9)).toEqual(["Decription", "Um", "Code", "Stock on Hand", "Unit Price", "Retail Price", "Credit Price", "Freight", "Stante"]);
    expect(headers.slice(9)).toEqual(["Qty", "Unit", "Sdesc", "Uprc", "Tamount", "Discount"]);
    const row = screen.getByText("TEST COUPLING 1").closest("tr")!;
    expect(within(row).getAllByRole("cell").map((c) => c.textContent)).toEqual(["TEST COUPLING 1", "PC", "TST001", "12", "₱7.00", "₱25.00", "₱27.50", "₱0.00", "FRONT001"]);
    for (const name of ["REFRESH", "REMOVE DETAIL", "SAVE", "CLOSE", "Adjust Retail Price"]) expect(screen.getByRole("button", { name })).toBeTruthy();
    for (const label of ["INV TYPE", "INV REF NO", "TERMS", "P. O. Number", "CUSTOMER", "ADDRESS", "Encode by:", "Date"]) expect(screen.getByLabelText(label)).toBeTruthy();
    expect((screen.getByLabelText("CUSTOMER") as HTMLInputElement).value).toBe("Cash / Walk-in");
    expect((screen.getByLabelText("TERMS") as HTMLSelectElement).disabled).toBe(true);
    // Encode by is whoever is logged on (8.1): shown, not typed.
    const encode = screen.getByLabelText("Encode by:") as HTMLInputElement;
    expect(encode.readOnly).toBe(true);
    expect(screen.getByText(/Whoever is logged on/)).toBeTruthy();
    // Starts on INV REF NO; Enter moves to the search like the old screen.
    expect(document.activeElement).toBe(screen.getByLabelText("INV REF NO"));
    fireEvent.keyDown(screen.getByLabelText("INV REF NO"), { key: "Enter" });
    expect(document.activeElement).toBe(screen.getByLabelText("Search Stock Description"));
  });

  it("picks an item with the arrow keys and Enter, and the Qty box offers their price choices", async () => {
    render(<BillingScreen store={null} onClose={() => {}} />);
    const search = screen.getByLabelText("Search Stock Description");
    await screen.findByText("TEST ELBOW 1");
    fireEvent.keyDown(search, { key: "ArrowDown" });
    // The picked item's description shows in the search box, like the old screen, without re-filtering.
    expect((search as HTMLInputElement).value).toBe("TEST ELBOW 1");
    await new Promise((r) => setTimeout(r, 200));
    expect(products.list).not.toHaveBeenCalledWith(expect.objectContaining({ query: "TEST ELBOW 1" }));
    expect(screen.getByText("TEST COUPLING 1")).toBeTruthy();
    fireEvent.keyDown(search, { key: "Enter" });
    const box = await screen.findByRole("dialog", { name: "TEST ELBOW 1" });
    const choices = within(box).getAllByRole("radio").map((r) => r.closest("label")!.textContent);
    expect(choices).toEqual(["Retail Price₱18.00", "Terms 30 DaysSet price", "Terms 60 DaysSet price", "Other termsdays and price", "Overridetype the price"]);
    fireEvent.click(within(box).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("adds a line at Terms 30 Days and shows the TOTAL DUE from the database prices", async () => {
    render(<BillingScreen store={null} onClose={() => {}} />);
    await screen.findByText("TEST COUPLING 1");
    await addLine("3", /Terms 30 Days/);
    await waitFor(() => expect(screen.getByLabelText("TOTAL DUE").textContent).toBe("₱82.50"));
    expect(sales.quote).toHaveBeenLastCalledWith([{ productId: 1, qty: 3, level: "terms30" }], { kind: "none", value: 0 }, true, false);
    expect(cellsOf(firstLine())).toEqual(["3", "pc", "TEST COUPLING 1 · Terms 30 Days", "₱27.50", "₱82.50", "₱0.00"]);
    expect(document.activeElement).toBe(screen.getByLabelText("Search Stock Description"));
  });

  it("clicking an item fills the search and opens the Qty box; SAVE says what is missing", async () => {
    render(<BillingScreen store={null} onClose={() => {}} />);
    await screen.findByText("TEST ELBOW 1");
    fireEvent.click(screen.getByRole("button", { name: "SAVE" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Add an item first");
    fireEvent.click(screen.getByText("TEST ELBOW 1"));
    expect((screen.getByLabelText("Search Stock Description") as HTMLInputElement).value).toBe("TEST ELBOW 1");
    const box = await screen.findByRole("dialog", { name: "TEST ELBOW 1" });
    fireEvent.change(within(box).getByLabelText("Qty"), { target: { value: "2" } });
    fireEvent.click(within(box).getByRole("button", { name: "Accept" }));
    const details = screen.getByRole("table", { name: "Customer Query Details" });
    await waitFor(() => expect(within(details).getAllByRole("row")).toHaveLength(2));
    await waitFor(() => expect(screen.getByLabelText("TOTAL DUE").textContent).toBe("₱36.00"));
  });

  it("refuses SAVE without the INV REF NO, then confirms and saves the invoice", async () => {
    sales.checkout.mockResolvedValue(saved());
    render(<BillingScreen store={null} onClose={() => {}} />);
    await screen.findByText("TEST COUPLING 1");
    await addLine("3", /Terms 30 Days/);
    await waitFor(() => expect(screen.getByLabelText("TOTAL DUE").textContent).toBe("₱82.50"));
    // A terms price is paid later: CHARGE and its TERMS fill in by themselves; only the CUSTOMER is left.
    expect((screen.getByLabelText("INV TYPE") as HTMLSelectElement).value).toBe("CHARGE");
    expect((screen.getByLabelText("TERMS") as HTMLSelectElement).value).toBe("30_DAYS");
    expect((screen.getByLabelText("CUSTOMER") as HTMLInputElement).value).toBe("");
    fireEvent.change(screen.getByLabelText("CUSTOMER"), { target: { value: "TEST BUILDERS" } });
    fireEvent.click(screen.getByRole("button", { name: "SAVE" }));
    expect((await screen.findByRole("alert")).textContent).toContain("INV REF NO");
    expect(sales.checkout).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("INV REF NO"), { target: { value: "T-100" } });
    fireEvent.change(screen.getByLabelText("P. O. Number"), { target: { value: "PO-9" } });
    fireEvent.click(screen.getByRole("button", { name: "SAVE" }));
    const ask = await screen.findByRole("dialog", { name: "Billing" });
    expect(ask.textContent).toContain("Are you sure all detail are correct and final");
    fireEvent.click(within(ask).getByRole("button", { name: "Yes" }));
    await screen.findByRole("dialog", { name: "Saved: INV REF NO T-100" });
    expect(sales.checkout).toHaveBeenCalledWith(
      expect.objectContaining({
        lines: [{ productId: 1, qty: 3, level: "terms30" }],
        customer: "TEST BUILDERS",
        invoice: expect.objectContaining({ invRef: "T-100", invType: "CHARGE", terms: "30_DAYS", poNumber: "PO-9", soldAt: null }),
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Next invoice" }));
    expect(screen.queryAllByRole("row").some((r) => r.textContent?.includes("Terms 30 Days"))).toBe(false);
    expect((screen.getByLabelText("INV REF NO") as HTMLInputElement).value).toBe("");
  });

  it("the save dialog names the invoice booklet, and warns when the number is in none", async () => {
    render(<BillingScreen store={null} onClose={() => {}} />);
    await screen.findByText("TEST COUPLING 1");
    await addLine("3");
    vi.mocked(bookletsApi).of.mockResolvedValueOnce({ controlNo: 13, outside: false });
    fireEvent.change(screen.getByLabelText("INV REF NO"), { target: { value: "20605" } });
    fireEvent.click(screen.getByRole("button", { name: "SAVE" }));
    const ask = await screen.findByRole("dialog", { name: "Billing" });
    await waitFor(() => expect(ask.textContent).toContain("INV REF NO 20605 (Booklet 13)"));
    expect(vi.mocked(bookletsApi).of).toHaveBeenCalledWith("20605");
    fireEvent.click(within(ask).getByRole("button", { name: "No" }));

    vi.mocked(bookletsApi).of.mockResolvedValueOnce({ controlNo: null, outside: true });
    fireEvent.change(screen.getByLabelText("INV REF NO"), { target: { value: "99999" } });
    fireEvent.click(screen.getByRole("button", { name: "SAVE" }));
    expect((await screen.findByRole("note")).textContent).toContain("INV REF NO 99999 is not in any invoice booklet");
  });

  it("Mode of Payment: GCash needs its Ref No., the confirm says it, SAVE sends it; CHARGE is paid later", async () => {
    sales.checkout.mockResolvedValue(saved());
    render(<BillingScreen store={null} onClose={() => {}} />);
    await screen.findByText("TEST COUPLING 1");
    const mop = screen.getByLabelText("MODE OF PAYMENT") as HTMLSelectElement;
    expect(Array.from(mop.options).map((o) => o.text)).toEqual(["Cash", "GCash", "MariBank", "Bank transfer", "Cheque"]);
    expect((screen.getByLabelText("REF NO.") as HTMLInputElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("INV REF NO"), { target: { value: "T-300" } });
    await addLine("1");
    await waitFor(() => expect(screen.getByLabelText("TOTAL DUE").textContent).toBe("₱25.00"));
    fireEvent.change(mop, { target: { value: "GCash" } });
    fireEvent.click(screen.getByRole("button", { name: "SAVE" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Ref No. of the GCash payment");
    expect(sales.checkout).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("REF NO."), { target: { value: "1029384756" } });
    fireEvent.click(screen.getByRole("button", { name: "SAVE" }));
    const ask = await screen.findByRole("dialog", { name: "Billing" });
    expect(ask.textContent).toContain("GCash Ref No. 1029384756");
    fireEvent.click(within(ask).getByRole("button", { name: "Yes" }));
    await waitFor(() => expect(sales.checkout).toHaveBeenCalled());
    expect(sales.checkout.mock.calls[0]![0].payment).toEqual({ method: "GCash", tenderedCents: 0, reference: "1029384756" });
    fireEvent.click(await screen.findByRole("button", { name: "Next invoice" }));
    expect((screen.getByLabelText("MODE OF PAYMENT") as HTMLSelectElement).value).toBe("Cash");
    expect((screen.getByLabelText("REF NO.") as HTMLInputElement).value).toBe("");

    fireEvent.change(screen.getByLabelText("INV TYPE"), { target: { value: "CHARGE" } });
    const charged = screen.getByLabelText("MODE OF PAYMENT") as HTMLSelectElement;
    expect(charged.disabled).toBe(true);
    expect(charged.options[0]!.text).toBe("Paid later (CHARGE)");
  });

  it("an item not counted yet shows NaN in the list and the Qty box says it can still be sold", async () => {
    products.list.mockResolvedValue({ items: [{ ...coupling, stock: 0, stockCounted: false }], total: 1 });
    render(<BillingScreen store={null} onClose={() => {}} />);
    const row = (await screen.findByText("TEST COUPLING 1")).closest("tr")!;
    expect(within(row).getByText("NaN")).toBeTruthy();
    fireEvent.click(row);
    expect((await screen.findByRole("note")).textContent).toContain("Stock on Hand is NaN");
  });

  it("Cheque asks for the cheque number", async () => {
    render(<BillingScreen store={null} onClose={() => {}} />);
    await screen.findByText("TEST COUPLING 1");
    fireEvent.change(screen.getByLabelText("INV REF NO"), { target: { value: "T-301" } });
    await addLine("1");
    fireEvent.change(screen.getByLabelText("MODE OF PAYMENT"), { target: { value: "Cheque" } });
    expect(screen.getByLabelText("REF NO. (Cheque no.)")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "SAVE" }));
    expect((await screen.findByRole("alert")).textContent).toContain("cheque number");
  });

  it("an earlier Date is warned about, asked in the confirm, and kept for the next invoice", async () => {
    sales.checkout.mockResolvedValue(saved());
    render(<BillingScreen store={null} onClose={() => {}} />);
    await screen.findByText("TEST COUPLING 1");
    const dateBox = screen.getByLabelText("Date") as HTMLInputElement;
    const earlier = new Date(Date.now() - 86_400_000);
    const ymd = `${earlier.getFullYear()}-${String(earlier.getMonth() + 1).padStart(2, "0")}-${String(earlier.getDate()).padStart(2, "0")}`;
    // That day the coupling was ₱20.00 (cost ₱6.00): the grid shows the prices on that day.
    vi.mocked(pricesApi.at).mockResolvedValue([{ productId: 1, cashCents: 2_000, costCents: 600, creditCents: 2_200, priceACents: 0, priceBCents: 0 }]);
    fireEvent.change(dateBox, { target: { value: ymd } });
    expect(screen.getByRole("note").textContent).toContain("not today");
    expect(screen.getByRole("note").textContent).toContain("The prices shown are the prices on that day");
    const atNoon = new Date(`${ymd}T12:00:00`).getTime();
    await waitFor(() => expect(pricesApi.at).toHaveBeenCalledWith([1, 2], atNoon));
    await waitFor(() => expect(cellsOf(screen.getByText("TEST COUPLING 1").closest("tr")!)).toContain("₱20.00"));
    expect(cellsOf(screen.getByText("TEST ELBOW 1").closest("tr")!)).toContain("₱18.00");
    fireEvent.change(screen.getByLabelText("INV REF NO"), { target: { value: "T-100" } });
    await addLine("1");
    // The quote is asked at that day's prices (the database prices it, like SAVE).
    await waitFor(() => expect(sales.quote).toHaveBeenLastCalledWith(expect.any(Array), { kind: "none", value: 0 }, true, false, atNoon));
    fireEvent.click(screen.getByRole("button", { name: "SAVE" }));
    const ask = await screen.findByRole("dialog", { name: "Billing" });
    expect(ask.textContent).toContain("This is for Date:");
    expect(ask.textContent).toContain("(not today)");
    fireEvent.click(within(ask).getByRole("button", { name: "Yes" }));
    await screen.findByRole("dialog", { name: /Saved/ });
    expect(sales.checkout).toHaveBeenCalledWith(expect.objectContaining({ invoice: expect.objectContaining({ soldAt: new Date(`${ymd}T12:00:00`).getTime() }) }));
    fireEvent.click(screen.getByRole("button", { name: "Next invoice" }));
    expect((screen.getByLabelText("Date") as HTMLInputElement).value).toBe(ymd);
  });

  it("CHARGE opens TERMS and CUSTOMER; a save error from the database is shown", async () => {
    sales.checkout.mockRejectedValue({ kind: "invalid", message: "INV REF NO T-1 already exists." });
    render(<BillingScreen store={null} onClose={() => {}} />);
    await screen.findByText("TEST COUPLING 1");
    fireEvent.change(screen.getByLabelText("INV TYPE"), { target: { value: "CHARGE" } });
    const terms = screen.getByLabelText("TERMS") as HTMLSelectElement;
    expect(terms.disabled).toBe(false);
    expect((screen.getByLabelText("CUSTOMER") as HTMLInputElement).value).toBe("");
    fireEvent.change(terms, { target: { value: "30_DAYS" } });
    fireEvent.change(screen.getByLabelText("CUSTOMER"), { target: { value: "Sample Builders" } });
    fireEvent.change(screen.getByLabelText("INV REF NO"), { target: { value: "T-1" } });
    await addLine("1");
    await waitFor(() => expect(screen.getByLabelText("TOTAL DUE").textContent).toBe("₱25.00"));
    fireEvent.click(screen.getByRole("button", { name: "SAVE" }));
    fireEvent.click(within(await screen.findByRole("dialog", { name: "Billing" })).getByRole("button", { name: "Yes" }));
    expect((await screen.findByRole("alert")).textContent).toContain("already exists");
    expect(sales.checkout).toHaveBeenCalledWith(expect.objectContaining({ customer: "Sample Builders", invoice: expect.objectContaining({ invType: "CHARGE", terms: "30_DAYS" }) }));
  });

  it("REMOVE DETAIL and Adjust Retail Price work on the selected line; CLOSE asks before losing lines", async () => {
    const onClose = vi.fn();
    render(<BillingScreen store={null} onClose={onClose} />);
    await screen.findByText("TEST COUPLING 1");
    await addLine("2");
    const details = screen.getByRole("table", { name: "Customer Query Details" });
    fireEvent.click(within(details).getAllByRole("row")[1]!);
    fireEvent.click(screen.getByRole("button", { name: "Adjust Retail Price" }));
    const box = await screen.findByRole("dialog", { name: "TEST COUPLING 1" });
    expect((within(box).getByLabelText("Qty") as HTMLInputElement).value).toBe("2");
    fireEvent.click(within(box).getByRole("radio", { name: /Terms 60 Days/ }));
    fireEvent.click(within(box).getByRole("button", { name: "Accept" }));
    await waitFor(() => expect(screen.getByLabelText("TOTAL DUE").textContent).toBe("₱52.00"));

    fireEvent.click(screen.getByRole("button", { name: "CLOSE" }));
    fireEvent.click(within(await screen.findByRole("dialog", { name: "Close without saving?" })).getByRole("button", { name: "Keep working" }));
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.click(within(details).getAllByRole("row")[1]!);
    fireEvent.click(screen.getByRole("button", { name: "REMOVE DETAIL" }));
    expect(within(details).getAllByRole("row")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "CLOSE" }));
    expect(onClose).toHaveBeenCalled();
  });

  it("allows typing CUSTOMER on CASH, shows suggestions, and fills ADDRESS when empty", async () => {
    customers.search.mockImplementation(async (q) =>
      q.toLowerCase().includes("juan")
        ? [{ name: "Juan Dela Cruz", address: "123 Rizal St" }]
        : [{ name: "Sample Builders", address: "99 Main Ave" }],
    );
    sales.checkout.mockResolvedValue(saved({ invRef: "T-200", customer: "Juan Dela Cruz", address: "123 Rizal St" }));
    render(<BillingScreen store={null} onClose={() => {}} />);
    await screen.findByText("TEST COUPLING 1");

    const customerBox = screen.getByLabelText("CUSTOMER") as HTMLInputElement;
    const addressBox = screen.getByLabelText("ADDRESS") as HTMLInputElement;
    expect(customerBox.disabled).toBe(false);
    expect(customerBox.value).toBe("Cash / Walk-in");

    // Typing filters customer suggestions.
    fireEvent.change(customerBox, { target: { value: "juan" } });
    await waitFor(() => expect(customers.search).toHaveBeenCalledWith("juan", 20));
    const listId = customerBox.getAttribute("list");
    expect(listId).toBeTruthy();
    await waitFor(() => {
      const option = document.querySelector(`#${listId} option[value="Juan Dela Cruz"]`);
      expect(option).toBeTruthy();
    });

    // Picking a known customer fills ADDRESS when ADDRESS is empty.
    fireEvent.change(customerBox, { target: { value: "Juan Dela Cruz" } });
    expect(addressBox.value).toBe("123 Rizal St");

    // Picking another known customer does NOT overwrite an ADDRESS the staff already typed.
    fireEvent.change(addressBox, { target: { value: "Custom Site" } });
    fireEvent.change(customerBox, { target: { value: "" } });
    await waitFor(() => {
      const option = document.querySelector(`#${listId} option[value="Sample Builders"]`);
      expect(option).toBeTruthy();
    });
    fireEvent.change(customerBox, { target: { value: "Sample Builders" } });
    expect(addressBox.value).toBe("Custom Site");

    // Typed CASH customer is sent on SAVE.
    fireEvent.change(customerBox, { target: { value: "Juan Dela Cruz" } });
    fireEvent.change(screen.getByLabelText("INV REF NO"), { target: { value: "T-200" } });
    await addLine("1");
    await waitFor(() => expect(screen.getByLabelText("TOTAL DUE").textContent).toBe("₱25.00"));
    fireEvent.click(screen.getByRole("button", { name: "SAVE" }));
    fireEvent.click(within(await screen.findByRole("dialog", { name: "Billing" })).getByRole("button", { name: "Yes" }));
    await screen.findByRole("dialog", { name: "Saved: INV REF NO T-200" });
    expect(sales.checkout).toHaveBeenCalledWith(
      expect.objectContaining({
        customer: "Juan Dela Cruz",
        invoice: expect.objectContaining({ invType: "CASH", address: "Custom Site" }),
      }),
    );
  });

  it("Qty, Uprc and Discount are typed right in Customer Query Details; a new price asks its reason; SAVE sends it all", async () => {
    sales.checkout.mockResolvedValue(saved());
    render(<BillingScreen store={null} onClose={() => {}} />);
    await screen.findByText("TEST COUPLING 1");
    await addLine("2");
    await waitFor(() => expect(screen.getByLabelText("TOTAL DUE").textContent).toBe("₱50.00"));

    // Qty: half and quarter quantities are fine (half a kilo of nails).
    typeCell("Qty of TEST COUPLING 1", "2.5");
    await waitFor(() => expect(screen.getByLabelText("TOTAL DUE").textContent).toBe("₱62.50"));
    typeCell("Qty of TEST COUPLING 1", "0");
    expect(screen.getByRole("alert").textContent).toMatch(/Qty: type a number above 0/);
    typeCell("Qty of TEST COUPLING 1", "2");
    await waitFor(() => expect(screen.getByLabelText("TOTAL DUE").textContent).toBe("₱50.00"));

    // Uprc: another price needs a reason, so the Change price box opens with the cursor in Reason.
    typeCell("Uprc of TEST COUPLING 1", "22");
    const box = await screen.findByRole("dialog", { name: "Change price" });
    expect((within(box).getByLabelText("Uprc (price to charge)") as HTMLInputElement).value).toBe("22.00");
    expect(document.activeElement).toBe(within(box).getByLabelText("Reason for the new price"));
    fireEvent.change(within(box).getByLabelText("Reason for the new price"), { target: { value: "suki" } });
    fireEvent.click(within(box).getByRole("button", { name: "Accept" }));
    await waitFor(() => expect(screen.getByLabelText("TOTAL DUE").textContent).toBe("₱44.00"));

    // With its reason given, a second price goes straight in; Discount takes pesos or a percent.
    typeCell("Uprc of TEST COUPLING 1", "21");
    await waitFor(() => expect(screen.getByLabelText("TOTAL DUE").textContent).toBe("₱42.00"));
    typeCell("Discount of TEST COUPLING 1", "10%");
    await waitFor(() => expect(screen.getByLabelText("TOTAL DUE").textContent).toBe("₱37.80"));
    expect(cellsOf(firstLine())).toEqual(["2", "pc", "TEST COUPLING 1", "₱21.00", "₱37.80", "10%"]);

    fireEvent.change(screen.getByLabelText("INV REF NO"), { target: { value: "T-300" } });
    fireEvent.click(screen.getByRole("button", { name: "SAVE" }));
    fireEvent.click(await screen.findByRole("button", { name: "Yes" }));
    await waitFor(() => expect(sales.checkout).toHaveBeenCalled());
    expect(sales.checkout.mock.calls[0]![0].lines).toEqual([
      { productId: 1, qty: 2, level: "retail", adjust: { overrideCents: 2_100, discount: { kind: "percent", value: 10 }, reason: "suki", belowCostOk: false } },
    ]);
  });

  it("a cashier saves a discounted invoice directly without a supervisor popup", async () => {
    sales.checkout.mockResolvedValue(saved());
    const cashier = { id: 2, username: "ana", staffName: "Sample Ana", level: "cashier" as const };
    render(
      <UserContext.Provider value={cashier}>
        <BillingScreen store={null} onClose={() => {}} />
      </UserContext.Provider>,
    );
    await screen.findByText("TEST COUPLING 1");
    expect((screen.getByLabelText("Encode by:") as HTMLInputElement).value).toBe("ana");
    await addLine("2");
    typeCell("Discount of TEST COUPLING 1", "10%");
    await waitFor(() => expect(screen.getByLabelText("TOTAL DUE").textContent).toBe("₱45.00"));
    fireEvent.change(screen.getByLabelText("INV REF NO"), { target: { value: "T-301" } });
    fireEvent.click(screen.getByRole("button", { name: "SAVE" }));
    const yes = await screen.findByRole("button", { name: "Yes" });
    expect(screen.queryByLabelText("Supervisor Username")).toBeNull();
    expect(yes).toHaveProperty("disabled", false);
    fireEvent.click(yes);
    await waitFor(() => expect(sales.checkout).toHaveBeenCalled());
  });

  it("a discount typed below the Unit Price (cost) asks for the tick; Esc puts a cell back; Back to list price undoes it", async () => {
    render(<BillingScreen store={null} onClose={() => {}} />);
    await screen.findByText("TEST COUPLING 1");
    await addLine("1"); // ₱25.00, cost ₱7.00
    await waitFor(() => expect(screen.getByLabelText("TOTAL DUE").textContent).toBe("₱25.00"));
    const quotes = sales.quote.mock.calls.length;

    const disc = screen.getByLabelText("Discount of TEST COUPLING 1") as HTMLInputElement;
    disc.focus();
    fireEvent.change(disc, { target: { value: "3" } });
    fireEvent.keyDown(disc, { key: "Escape" });
    expect(disc.value).toBe("₱0.00");
    expect(sales.quote.mock.calls.length).toBe(quotes);

    typeCell("Discount of TEST COUPLING 1", "30");
    expect(screen.getByRole("alert").textContent).toMatch(/more than the line/);
    typeCell("Discount of TEST COUPLING 1", "20");
    let box = await screen.findByRole("dialog", { name: "Change price" });
    expect(document.activeElement).toBe(within(box).getByLabelText("Discount"));
    fireEvent.click(within(box).getByRole("button", { name: "Accept" }));
    expect(within(box).getByRole("alert").textContent).toMatch(/below the Unit Price/);
    fireEvent.click(within(box).getByRole("checkbox"));
    fireEvent.click(within(box).getByRole("button", { name: "Accept" }));
    await waitFor(() => expect(screen.getByLabelText("TOTAL DUE").textContent).toBe("₱5.00"));

    // A small discount that stays above cost goes straight in, without the box.
    typeCell("Discount of TEST COUPLING 1", "2");
    await waitFor(() => expect(screen.getByLabelText("TOTAL DUE").textContent).toBe("₱23.00"));
    expect(screen.queryByRole("dialog")).toBeNull();
    typeCell("Uprc of TEST COUPLING 1", "5");
    box = await screen.findByRole("dialog", { name: "Change price" });
    fireEvent.click(within(box).getByRole("button", { name: "Back to list price" }));
    await waitFor(() => expect(screen.getByLabelText("TOTAL DUE").textContent).toBe("₱25.00"));
  });

  it("typing a price in the Qty box picks Override; it needs a reason, and below cost needs the tick", async () => {
    render(<BillingScreen store={null} onClose={() => {}} />);
    await screen.findByText("TEST COUPLING 1");
    const search = screen.getByLabelText("Search Stock Description");
    fireEvent.change(search, { target: { value: "test" } });
    await waitFor(() => expect(products.list).toHaveBeenLastCalledWith(expect.objectContaining({ query: "TEST" })));
    fireEvent.keyDown(search, { key: "Enter" });
    const box = await screen.findByRole("dialog", { name: "TEST COUPLING 1" });
    fireEvent.change(within(box).getByLabelText("Qty"), { target: { value: "2" } });
    const price = within(box).getByLabelText("Price") as HTMLInputElement;
    expect(price.disabled).toBe(false);
    expect((within(box).getByRole("radio", { name: /^Retail Price/ }) as HTMLInputElement).checked).toBe(true);
    fireEvent.change(price, { target: { value: "6" } });
    expect((within(box).getByRole("radio", { name: /Override/ }) as HTMLInputElement).checked).toBe(true);
    expect((within(box).getByLabelText("Total") as HTMLInputElement).value).toBe("₱12.00");
    fireEvent.click(within(box).getByRole("button", { name: "Accept" }));
    expect(within(box).getByRole("alert").textContent).toMatch(/Say why/);
    fireEvent.change(within(box).getByLabelText("Reason for the new price"), { target: { value: "damaged" } });
    fireEvent.click(within(box).getByRole("button", { name: "Accept" }));
    expect(within(box).getByRole("alert").textContent).toMatch(/below the Unit Price/);
    fireEvent.click(within(box).getByRole("checkbox"));
    fireEvent.click(within(box).getByRole("button", { name: "Accept" }));
    await waitFor(() => expect(screen.getByLabelText("TOTAL DUE").textContent).toBe("₱12.00"));
    expect(sales.quote).toHaveBeenLastCalledWith(
      [{ productId: 1, qty: 2, level: "retail", adjust: { overrideCents: 600, discount: { kind: "none", value: 0 }, reason: "damaged", belowCostOk: true } }],
      { kind: "none", value: 0 },
      true,
      false,
    );

    // Adjust Retail Price reopens it on Override; picking Retail Price again goes back to the list price.
    fireEvent.click(firstLine());
    fireEvent.click(screen.getByRole("button", { name: "Adjust Retail Price" }));
    const again = await screen.findByRole("dialog", { name: "TEST COUPLING 1" });
    expect((within(again).getByRole("radio", { name: /Override/ }) as HTMLInputElement).checked).toBe(true);
    fireEvent.click(within(again).getByRole("radio", { name: /^Retail Price/ }));
    fireEvent.click(within(again).getByRole("button", { name: "Accept" }));
    await waitFor(() => expect(screen.getByLabelText("TOTAL DUE").textContent).toBe("₱50.00"));
  });

  it("Discount under TOTAL DUE takes a discount off the whole invoice; SAVE sends it", async () => {
    sales.checkout.mockResolvedValue(saved());
    render(<BillingScreen store={null} onClose={() => {}} />);
    await screen.findByText("TEST COUPLING 1");
    const disc = screen.getByRole("button", { name: "Discount on the invoice" }) as HTMLButtonElement;
    expect(disc.disabled).toBe(true);
    await addLine("2");
    await waitFor(() => expect(screen.getByLabelText("TOTAL DUE").textContent).toBe("₱50.00"));
    fireEvent.click(disc);
    const box = await screen.findByRole("dialog", { name: "Discount on the invoice" });
    fireEvent.click(within(box).getByRole("radio", { name: /percent/ }));
    fireEvent.change(within(box).getByLabelText("Discount"), { target: { value: "10" } });
    fireEvent.click(within(box).getByRole("button", { name: "Accept" }));
    await waitFor(() => expect(screen.getByLabelText("TOTAL DUE").textContent).toBe("₱45.00"));
    expect(disc.textContent).toBe("Discount ₱5.00 · Change");
    expect(screen.getByText(/Subtotal ₱50.00/)).toBeTruthy();
    expect(sales.quote).toHaveBeenLastCalledWith(expect.any(Array), { kind: "percent", value: 10 }, true, false);

    fireEvent.change(screen.getByLabelText("INV REF NO"), { target: { value: "T-400" } });
    fireEvent.click(screen.getByRole("button", { name: "SAVE" }));
    const ask = await screen.findByRole("dialog", { name: "Billing" });
    expect(ask.textContent).toContain("less Discount ₱5.00");
    fireEvent.click(within(ask).getByRole("button", { name: "Yes" }));
    await waitFor(() => expect(sales.checkout).toHaveBeenCalled());
    expect(sales.checkout.mock.calls[0]![0]).toEqual(expect.objectContaining({ discount: { kind: "percent", value: 10 }, discountBelowCostOk: false }));
  });

  it("a below-cost invoice discount is asked again after the lines change", async () => {
    render(<BillingScreen store={null} onClose={() => {}} />);
    await screen.findByText("TEST COUPLING 1");
    await addLine("1"); // 25.00, cost 7.00
    fireEvent.click(await screen.findByRole("button", { name: "Discount on the invoice" }));
    const box = await screen.findByRole("dialog", { name: "Discount on the invoice" });
    fireEvent.change(within(box).getByLabelText("Discount"), { target: { value: "20" } });
    fireEvent.click(within(box).getByRole("checkbox"));
    fireEvent.click(within(box).getByRole("button", { name: "Accept" }));
    await waitFor(() => expect(sales.quote).toHaveBeenLastCalledWith(expect.any(Array), { kind: "amount", value: 2_000 }, true, true));
    await addLine("1");
    await waitFor(() => expect(sales.quote).toHaveBeenLastCalledWith(expect.any(Array), { kind: "amount", value: 2_000 }, true, false));
  });

  it("tells the window when it has unsaved items, so leaving through a menu asks first", async () => {
    const onDirty = vi.fn();
    const { unmount } = render(<BillingScreen store={null} onClose={() => {}} onDirty={onDirty} />);
    await screen.findByText("TEST COUPLING 1");
    expect(onDirty).toHaveBeenLastCalledWith(false);
    await addLine("1");
    await waitFor(() => expect(onDirty).toHaveBeenLastCalledWith(true));
    unmount();
    expect(onDirty).toHaveBeenLastCalledWith(false);
  });

  it("the blue Stock Movement link opens the picked item's ledger on top, and Exit keeps the invoice", async () => {
    const { stockApi } = await import("../../lib/api");
    vi.mocked(stockApi.ledger).mockResolvedValue({
      item: { id: 1, sku: "TST001", name: "TEST COUPLING 1", unit: "pc", stock: 12, stockCounted: true, priceCents: 5_000, costCents: 4_000 }, rows: [], totalRows: 0, closing: 12, difference: null,
    });
    render(<BillingScreen store={null} onClose={() => {}} />);
    await screen.findByText("TEST COUPLING 1");
    await addLine("2");
    fireEvent.click(screen.getByRole("button", { name: "Stock Movement" }));
    const over = await screen.findByRole("dialog", { name: "Stock Movement" });
    await waitFor(() => expect(stockApi.ledger).toHaveBeenCalledWith(1, 0, expect.any(Number)));
    fireEvent.click(within(over).getByRole("button", { name: "Exit" }));
    expect(screen.queryByRole("dialog", { name: "Stock Movement" })).toBeNull();
    expect(within(screen.getByRole("table", { name: "Customer Query Details" })).getAllByRole("row")).toHaveLength(2);
  });

  it("a price typed in the Qty box can be the item's New Retail Price: no reason needed, sent for SAVE", async () => {
    render(<BillingScreen store={null} onClose={() => {}} />);
    await screen.findByText("TEST COUPLING 1");
    const search = screen.getByLabelText("Search Stock Description");
    fireEvent.change(search, { target: { value: "test" } });
    await waitFor(() => expect(products.list).toHaveBeenLastCalledWith(expect.objectContaining({ query: "TEST" })));
    fireEvent.keyDown(search, { key: "Enter" });
    const box = await screen.findByRole("dialog", { name: "TEST COUPLING 1" });
    fireEvent.change(within(box).getByLabelText("Qty"), { target: { value: "1" } });
    fireEvent.change(within(box).getByLabelText("Price"), { target: { value: "30" } });
    // Default: a price for this invoice only, which needs its reason.
    expect((within(box).getByRole("radio", { name: /Only this invoice/ }) as HTMLInputElement).checked).toBe(true);
    expect(within(box).getByLabelText("Reason for the new price")).toBeTruthy();
    fireEvent.click(within(box).getByRole("radio", { name: /New Retail Price of this item/ }));
    expect(within(box).queryByLabelText("Reason for the new price")).toBeNull();
    expect(within(box).getByText(/Saved in Product Entry and Price history when you SAVE/)).toBeTruthy();
    fireEvent.click(within(box).getByRole("button", { name: "Accept" }));
    await waitFor(() =>
      expect(sales.quote).toHaveBeenLastCalledWith(
        [{ productId: 1, qty: 1, level: "retail", adjust: { overrideCents: 3_000, discount: { kind: "none", value: 0 }, reason: "", belowCostOk: false, newRetailPrice: true } }],
        { kind: "none", value: 0 },
        true,
        false,
      ),
    );
    expect(firstLine().textContent).toContain("New Retail Price");
  });

  it("Price history in the Qty box shows the item's price changes, and closing it keeps what was typed", async () => {
    const { pricesApi } = await import("../../lib/api");
    vi.mocked(pricesApi.history).mockResolvedValue({
      changes: [{ atMs: new Date(2026, 10, 1).getTime(), field: "cash", oldCents: null, newCents: 2_500, changedBy: "", note: "New item" }],
      sold: [],
      soldTotal: 0,
    });
    render(<BillingScreen store={null} onClose={() => {}} />);
    await screen.findByText("TEST COUPLING 1");
    fireEvent.click(screen.getByText("TEST COUPLING 1"));
    let box = await screen.findByRole("dialog", { name: "TEST COUPLING 1" });
    fireEvent.change(within(box).getByLabelText("Qty"), { target: { value: "4" } });
    fireEvent.click(within(box).getByRole("button", { name: "Price history" }));
    await waitFor(() => expect(pricesApi.history).toHaveBeenCalledWith(1));
    const hist = await screen.findByRole("table", { name: "Price changes" });
    expect(hist.textContent).toContain("₱25.00");
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    box = await screen.findByRole("dialog", { name: "TEST COUPLING 1" });
    expect((within(box).getByLabelText("Qty") as HTMLInputElement).value).toBe("4");
  });


  it("the Qty box has a Discount box: pesos or percent, Total follows, and it goes on the line", async () => {
    render(<BillingScreen store={null} onClose={() => {}} />);
    await screen.findByText("TEST COUPLING 1");
    fireEvent.click(screen.getByText("TEST COUPLING 1"));
    const box = await screen.findByRole("dialog", { name: "TEST COUPLING 1" });
    fireEvent.change(within(box).getByLabelText("Qty"), { target: { value: "2" } });
    fireEvent.change(within(box).getByLabelText("Discount"), { target: { value: "10%" } });
    expect((within(box).getByLabelText("Total") as HTMLInputElement).value).toBe("₱45.00");
    fireEvent.change(within(box).getByLabelText("Discount"), { target: { value: "abc" } });
    fireEvent.click(within(box).getByRole("button", { name: "Accept" }));
    expect(within(box).getByRole("alert").textContent).toBe("Discount: pesos (e.g. 50) or a whole percent (e.g. 5%).");
    fireEvent.change(within(box).getByLabelText("Discount"), { target: { value: "5" } });
    fireEvent.click(within(box).getByRole("button", { name: "Accept" }));
    await waitFor(() =>
      expect(sales.quote).toHaveBeenLastCalledWith(
        [{ productId: 1, qty: 2, level: "retail", adjust: { overrideCents: null, discount: { kind: "amount", value: 500 }, reason: "", belowCostOk: false } }],
        { kind: "none", value: 0 },
        true,
        false,
      ),
    );
  });


  it("the pencil on a price in the list asks first; Cancel changes nothing, Save price saves it", async () => {
    vi.mocked(pricesApi.set).mockResolvedValue(undefined);
    render(<BillingScreen store={null} onClose={() => {}} />);
    await screen.findByText("TEST COUPLING 1");
    fireEvent.click(screen.getByRole("button", { name: "Change Retail Price of TEST COUPLING 1" }));
    let box = await screen.findByRole("dialog", { name: "Change Retail Price" });
    // The pencil doesn't open the Qty box.
    expect(screen.queryByRole("dialog", { name: "TEST COUPLING 1" })).toBeNull();
    expect(box.textContent).toContain("Product Entry and Price history right away");
    fireEvent.change(within(box).getByLabelText("New Retail Price"), { target: { value: "27" } });
    fireEvent.click(within(box).getByRole("button", { name: "Cancel" }));
    expect(pricesApi.set).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Change Unit Price of TEST COUPLING 1" }));
    box = await screen.findByRole("dialog", { name: "Change Unit Price" });
    fireEvent.change(within(box).getByLabelText("New Unit Price"), { target: { value: "9.50" } });
    fireEvent.click(within(box).getByRole("button", { name: "Save price" }));
    await waitFor(() => expect(pricesApi.set).toHaveBeenCalledWith(1, "cost", 950));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Change Unit Price" })).toBeNull());
    expect(cellsOf(screen.getByText("TEST COUPLING 1").closest("tr")!)).toContain("₱9.50");
  });

  it("with a New Retail Price the Qty box can set a new Unit Price (cost) too", async () => {
    render(<BillingScreen store={null} onClose={() => {}} />);
    await screen.findByText("TEST COUPLING 1");
    fireEvent.click(screen.getByText("TEST COUPLING 1"));
    const box = await screen.findByRole("dialog", { name: "TEST COUPLING 1" });
    fireEvent.change(within(box).getByLabelText("Qty"), { target: { value: "1" } });
    fireEvent.change(within(box).getByLabelText("Price"), { target: { value: "30" } });
    fireEvent.click(within(box).getByRole("radio", { name: /New Retail Price of this item/ }));
    fireEvent.change(within(box).getByLabelText("New Unit Price (cost)"), { target: { value: "12" } });
    fireEvent.click(within(box).getByRole("button", { name: "Accept" }));
    await waitFor(() =>
      expect(sales.quote).toHaveBeenLastCalledWith(
        [{ productId: 1, qty: 1, level: "retail", adjust: expect.objectContaining({ overrideCents: 3_000, newRetailPrice: true, newCostCents: 1_200 }) }],
        { kind: "none", value: 0 },
        true,
        false,
      ),
    );
  });

});
