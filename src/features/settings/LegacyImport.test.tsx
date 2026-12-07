import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { LegacyImport, sortFiles } from "./LegacyImport";
import { legacyApi, type LegacyPreview } from "../../lib/api";

vi.mock("../../lib/api", () => ({
  legacyApi: { preview: vi.fn(), import: vi.fn() },
}));

const api = vi.mocked(legacyApi);
const file = (name: string, text = "A1|ITEM|TOO|PCS|1|1|2|0|0|0|0||Y\n") => new File([text], name, { type: "text/plain" });

const preview = (over: Partial<LegacyPreview> = {}): LegacyPreview => ({
  products: 2377,
  hidden: 12,
  withStock: 1203,
  notCounted: 0,
  customers: 0,
  suppliers: 0,
  categories: ["TOOLS", "PAINTS"],
  sample: [
    { line: 1, sku: "TOO25661", name: "CLAW HAMMER", category: "TOOLS", unit: "pc", priceCents: 25050, costCents: 18000, stock: 12, active: true, levels: { creditCents: 0, priceACents: 0, priceBCents: 0 }, location: "FRONT001", stockCounted: true },
  ],
  issueCounts: [
    { kind: "codeGiven", count: 1 },
    { kind: "noPrice", count: 40 },
  ],
  issues: [{ line: 7, kind: "codeGiven", item: "NO CODE", message: "No item code: given OLD-0001." }],
  issuesTotal: 41,
  storeProducts: 0,
  storeSales: 0,
  ...over,
});

const choose = (...files: File[]) => fireEvent.change(screen.getByLabelText("Export files"), { target: { files } });

describe("sortFiles", () => {
  it("finds the products export and the category list by name", () => {
    const s = file("STOCK_MSTR.txt");
    const c = file("category.txt");
    expect(sortFiles([c, s])).toEqual({ stock: s, categories: c, customers: null, suppliers: null });
    expect(sortFiles([c])).toEqual({ stock: null, categories: c, customers: null, suppliers: null });
    const cust = file("dbo.c1.txt");
    expect(sortFiles([cust, c, s])).toEqual({ stock: s, categories: c, customers: cust, suppliers: null });
    const sup = file("dbo.s1.txt");
    expect(sortFiles([sup, cust, s])).toEqual({ stock: s, categories: null, customers: cust, suppliers: sup });
    const one = file("products.txt");
    expect(sortFiles([one])).toEqual({ stock: one, categories: null, customers: null, suppliers: null });
  });
});

describe("LegacyImport", () => {
  beforeEach(() => vi.resetAllMocks());

  it("brings in the customers too when dbo.c1.txt is chosen", async () => {
    api.preview.mockResolvedValue(preview({ customers: 4 }));
    api.import.mockResolvedValue({ products: 2377, hidden: 12, categories: 40, customers: 4, suppliers: 0 });
    render(<LegacyImport />);
    choose(file("stock_mstr.txt"), file("dbo.c1.txt", "1|~|SAMPLE BUILDERS|~|0|~||~||~||~|0|~|0|~||~|Y|~~|"));
    expect(await screen.findByText(/4 customers for the CUSTOMER box/)).toBeTruthy();
    expect(api.preview).toHaveBeenCalledWith(expect.objectContaining({ customers: expect.stringContaining("SAMPLE BUILDERS") }));
    fireEvent.click(screen.getByRole("button", { name: /^Import/ }));
    expect(await screen.findByText(/and 4 customers/)).toBeTruthy();
  });

  it("brings in the suppliers when dbo.s1.txt is chosen", async () => {
    api.preview.mockResolvedValue(preview({ suppliers: 3 }));
    api.import.mockResolvedValue({ products: 2377, hidden: 12, categories: 40, customers: 0, suppliers: 3 });
    render(<LegacyImport />);
    choose(file("stock_mstr.txt"), file("dbo.s1.txt", "S01|~|TEST STEEL SUPPLY|~|0|~||~||~||~|0|~|0|~||~|Y|~~|"));
    expect(await screen.findByText(/; 3 suppliers/)).toBeTruthy();
    expect(api.preview).toHaveBeenCalledWith(expect.objectContaining({ suppliers: expect.stringContaining("TEST STEEL SUPPLY") }));
    fireEvent.click(screen.getByRole("button", { name: /^Import/ }));
    expect(await screen.findByText(/and 3 suppliers/)).toBeTruthy();
  });

  it("previews first, then imports the same files and says what was added", async () => {
    api.preview.mockResolvedValue(preview());
    api.import.mockResolvedValue({ products: 2377, hidden: 12, categories: 40, customers: 0, suppliers: 0 });
    render(<LegacyImport />);
    choose(file("stock_mstr.txt"), file("category.txt", "TOO|TOOLS\n"));

    expect(await screen.findByText("2,377 products")).toBeTruthy();
    expect(screen.getByText(/in stock_mstr.txt and category.txt, 12 of them hidden/)).toBeTruthy();
    expect(screen.getByText("Check these first (41)")).toBeTruthy();
    expect(screen.getByText("Given a new item code")).toBeTruthy();
    expect(screen.getByText("No item code: given OLD-0001.")).toBeTruthy();
    expect(screen.getByText("TOO25661")).toBeTruthy();
    expect(screen.getByText("FRONT001")).toBeTruthy();
    expect(screen.getByText("Showing the first 1 of 41.")).toBeTruthy();
    expect(api.preview).toHaveBeenCalledWith({ stock: "A1|ITEM|TOO|PCS|1|1|2|0|0|0|0||Y\n", categories: "TOO|TOOLS\n", customers: null, suppliers: null });
    expect(api.import).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Import 2,377 products" }));
    expect((await screen.findByRole("status")).textContent).toContain("Imported 2,377 products (12 hidden) and 40 new categories");
    expect(api.import).toHaveBeenCalledWith(api.preview.mock.calls[0]?.[0]);
    expect(screen.getByRole("button", { name: "Choose export files…" })).toBeTruthy();
  });

  it("keeps Import off when the store already has products or sales", async () => {
    api.preview.mockResolvedValue(preview({ storeProducts: 33, storeSales: 4012 }));
    render(<LegacyImport />);
    choose(file("stock_mstr.txt"));
    expect((await screen.findByRole("alert")).textContent).toContain("already has 33 products and 4,012 sales");
    expect((screen.getByRole("button", { name: "Import 2,377 products" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("asks for the products file when only the category list was chosen", async () => {
    render(<LegacyImport />);
    choose(file("category.txt"));
    expect((await screen.findByRole("alert")).textContent).toContain("Choose stock_mstr.txt too");
    expect(api.preview).not.toHaveBeenCalled();
  });

  it("shows a preview error with Try again", async () => {
    api.preview.mockRejectedValueOnce({ kind: "invalid", message: "That file has no products in it." });
    api.preview.mockResolvedValueOnce(preview());
    render(<LegacyImport />);
    choose(file("stock_mstr.txt"));
    expect((await screen.findByRole("alert")).textContent).toContain("no products in it");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("2,377 products")).toBeTruthy();
    await waitFor(() => expect(api.preview).toHaveBeenCalledTimes(2));
  });

  it("Cancel goes back without importing", async () => {
    api.preview.mockResolvedValue(preview());
    render(<LegacyImport />);
    choose(file("stock_mstr.txt"));
    await screen.findByText("2,377 products");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByText("2,377 products")).toBeNull();
    expect(api.import).not.toHaveBeenCalled();
  });
});
