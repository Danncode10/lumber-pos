import { beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ProductForm } from "./ProductForm";
import { categoriesApi, pricesApi, productsApi, type Product } from "../../lib/api";

const NO_LEVELS = { creditCents: 0, priceACents: 0, priceBCents: 0 };

vi.mock("../../lib/api", () => ({
  productsApi: { save: vi.fn(), suggestSku: vi.fn(), lumberQuote: vi.fn(), pricePreview: vi.fn(), locations: vi.fn() },
  categoriesApi: { list: vi.fn(), add: vi.fn() },
  pricesApi: { similar: vi.fn() },
}));

const products = vi.mocked(productsApi);
const categories = vi.mocked(categoriesApi);
const prices = vi.mocked(pricesApi);

const saved: Product = {
  id: 1, sku: "GA-0001", name: "Clear glass 1/4", category: "Glass & Aluminum", unit: "pc",
  priceCents: 50_000, priceHasVat: true, typedPriceCents: 50_000, costCents: 0, stock: 0, reorderLevel: 0, lumber: null, active: true, lowStock: true, levels: NO_LEVELS, typedLevels: NO_LEVELS, location: "", stockCounted: true, reorderSet: true
};

const hammer: Product = {
  id: 3, sku: "TOO-0001", name: "Claw hammer 16oz", category: "Tools", unit: "pc", priceCents: 35_000, priceHasVat: true, typedPriceCents: 35_000,
  costCents: 27_300, stock: 65, reorderLevel: 20, lumber: null, active: true, lowStock: false, levels: NO_LEVELS, typedLevels: NO_LEVELS, location: "", stockCounted: true, reorderSet: true
};

function renderForm(onSaved = vi.fn()) {
  render(<ProductForm product={null} units={["pc", "sack"]} onSaved={onSaved} onClose={() => {}} />);
  return onSaved;
}

describe("ProductForm", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    products.pricePreview.mockImplementation(async (cents, inc) => {
      const shelf = inc ? cents : Math.round(cents * 1.12);
      const vatable = Math.round(shelf / 1.12);
      return { shelfCents: shelf, vatableCents: vatable, vatCents: shelf - vatable };
    });
    categories.list.mockResolvedValue(["Cement & Aggregates", "Electrical", "Lumber"]);
    prices.similar.mockResolvedValue([]);
    products.lumberQuote.mockResolvedValue({ boardFeet: 6.67, piecePriceCents: 36_685 });
    products.locations.mockResolvedValue(["DISPLAY", "FRONT001"]);
  });

  /** A new item starts with no Um and no Unit Price; both are required. */
  function umAndCost() {
    fireEvent.change(screen.getByLabelText("Um (sold per)"), { target: { value: "pc" } });
    fireEvent.change(screen.getByLabelText("Unit Price (cost per pc, ₱)"), { target: { value: "40" } });
  }

  async function pickCategory(name: string) {
    const select = await screen.findByLabelText("Category");
    await waitFor(() => expect((select as HTMLSelectElement).disabled).toBe(false));
    fireEvent.change(select, { target: { value: name } });
  }

  it("board-foot pricing is only offered for Lumber, and is on by default there", async () => {
    renderForm();
    await pickCategory("Electrical");
    expect(screen.queryByLabelText(/Price by board foot/)).toBeNull();
    expect(screen.getByLabelText("Cash Price (₱)")).toBeTruthy();

    await pickCategory("Lumber");
    const box = screen.getByLabelText(/Price by board foot/) as HTMLInputElement;
    expect(box.checked).toBe(true);
    expect(screen.getByLabelText("Thickness (in)")).toBeTruthy();

    await pickCategory("Electrical");
    expect(screen.queryByLabelText(/Price by board foot/)).toBeNull();
    expect(screen.queryByLabelText("Thickness (in)")).toBeNull();
  });

  it.each(["GOOD LUMBER", "Coco Lumber"])("board-foot pricing is offered for %s too", async (name) => {
    categories.list.mockResolvedValue([name, "PLYWOOD"]);
    renderForm();
    await pickCategory(name);
    expect((screen.getByLabelText(/Price by board foot/) as HTMLInputElement).checked).toBe(true);
    expect(screen.getByLabelText("Thickness (in)")).toBeTruthy();
    await pickCategory("PLYWOOD");
    expect(screen.queryByLabelText(/Price by board foot/)).toBeNull();
  });

  it("a generated code follows a category change, a typed one is kept", async () => {
    products.suggestSku.mockImplementation(async (c) => (c === "Lumber" ? "LUM-0001" : c === "Electrical" ? "ELE-0001" : "ITM-0001"));
    renderForm();
    await screen.findByRole("option", { name: "Lumber" });
    fireEvent.click(screen.getByRole("button", { name: "Generate" }));
    const code = screen.getByLabelText("Stock Code") as HTMLInputElement;
    await waitFor(() => expect(code.value).toBe("ITM-0001"));
    await pickCategory("Electrical");
    await waitFor(() => expect(code.value).toBe("ELE-0001"));

    fireEvent.change(code, { target: { value: "MY-CODE" } });
    await pickCategory("Lumber");
    await waitFor(() => expect((screen.getByLabelText("Category") as HTMLSelectElement).value).toBe("Lumber"));
    expect(code.value).toBe("MY-CODE");
  });

  it("Generate fills a free item code for the chosen category", async () => {
    products.suggestSku.mockResolvedValue("LUM-0004");
    renderForm();
    const select = await screen.findByLabelText("Category");
    await waitFor(() => expect((select as HTMLSelectElement).disabled).toBe(false));
    fireEvent.change(select, { target: { value: "Lumber" } });
    fireEvent.click(screen.getByRole("button", { name: "Generate" }));
    await waitFor(() => expect((screen.getByLabelText("Stock Code") as HTMLInputElement).value).toBe("LUM-0004"));
    expect(products.suggestSku).toHaveBeenCalledWith("Lumber");
  });

  it("a new category can be added and is picked for the product", async () => {
    categories.add.mockResolvedValue("Glass & Aluminum");
    products.save.mockResolvedValue(saved);
    const onSaved = renderForm();
    const select = await screen.findByLabelText("Category");
    await waitFor(() => expect((select as HTMLSelectElement).disabled).toBe(false));
    fireEvent.change(select, { target: { value: "__new__" } });

    const box = screen.getByLabelText("New category name");
    fireEvent.change(box, { target: { value: "Glass & Aluminum" } });
    fireEvent.keyDown(box, { key: "Enter" }); // adds the category, does not save the product
    await waitFor(() => expect((screen.getByLabelText("Category") as HTMLSelectElement).value).toBe("Glass & Aluminum"));
    expect(categories.add).toHaveBeenCalledWith("Glass & Aluminum");
    expect(products.save).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Stock Code"), { target: { value: "GA-0001" } });
    fireEvent.change(screen.getByLabelText("Description"), { target: { value: "Clear glass 1/4" } });
    umAndCost();
    fireEvent.change(screen.getByLabelText("Cash Price (₱)"), { target: { value: "500" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(saved));
    expect(products.save.mock.calls[0]?.[0]).toMatchObject({ category: "Glass & Aluminum", priceCents: 50_000 });
  });

  it("a refused category keeps what was typed and shows why", async () => {
    categories.add.mockRejectedValue({ kind: "invalid", message: "Category must be at most 40 characters." });
    renderForm();
    const select = await screen.findByLabelText("Category");
    await waitFor(() => expect((select as HTMLSelectElement).disabled).toBe(false));
    fireEvent.change(select, { target: { value: "__new__" } });
    fireEvent.change(screen.getByLabelText("New category name"), { target: { value: "Too long" } });
    fireEvent.click(screen.getByRole("button", { name: "Add category" }));
    expect((await screen.findByRole("alert")).textContent).toContain("at most 40");
    expect((screen.getByLabelText("New category name") as HTMLInputElement).value).toBe("Too long");
  });

  it("categories that fail to load can be retried", async () => {
    categories.list.mockRejectedValueOnce({ kind: "db", message: "Your data couldn't be read." });
    renderForm();
    expect((await screen.findByRole("alert")).textContent).toContain("couldn't be read");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
    expect(screen.getByRole("option", { name: "Lumber" })).toBeTruthy();
  });

  it("saving without a category asks for one", async () => {
    renderForm();
    await screen.findByRole("option", { name: "Lumber" });
    fireEvent.change(screen.getByLabelText("Stock Code"), { target: { value: "X-1" } });
    fireEvent.change(screen.getByLabelText("Description"), { target: { value: "Thing" } });
    umAndCost();
    fireEvent.change(screen.getByLabelText("Cash Price (₱)"), { target: { value: "5" } });
    fireEvent.submit(screen.getByRole("button", { name: "Save" }).closest("form")!);
    expect((await screen.findByRole("alert")).textContent).toContain("Choose a category");
    expect(products.save).not.toHaveBeenCalled();
  });

  it("Save says under each empty box what is missing, goes to the first, and saves nothing", async () => {
    renderForm();
    await screen.findByRole("option", { name: "Lumber" });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getAllByRole("alert").map((a) => a.textContent)).toEqual([
      "Choose a category.",
      "Type the Stock Code, or press Generate.",
      "Type the Description.",
      "Choose the Um.",
      "Type the Cash Price.",
      "Type the Unit Price: what one costs the store.",
    ]);
    expect(document.activeElement).toBe(screen.getByLabelText("Category"));
    fireEvent.change(screen.getByLabelText("Description"), { target: { value: "Wire" } });
    expect(screen.queryByText("Type the Description.")).toBeNull(); // gone as soon as it is typed in
    expect(products.save).not.toHaveBeenCalled();
  });

  it.each([
    ["Stock Code", "Type the Stock Code, or press Generate."],
    ["Description", "Type the Description."],
    ["Unit Price (cost per pc, ₱)", "Type the Unit Price: what one costs the store."],
  ])("editing: %s can't be emptied", async (label, message) => {
    render(<ProductForm product={hammer} units={["pc"]} onSaved={vi.fn()} onClose={() => {}} />);
    await screen.findByRole("option", { name: "Lumber" });
    fireEvent.change(screen.getByLabelText(label), { target: { value: " " } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByRole("alert").textContent).toBe(message);
    expect(document.activeElement).toBe(screen.getByLabelText(label));
    expect(products.save).not.toHaveBeenCalled();
  });

  it("editing shows the stock on hand, and a changed number is saved with the product", async () => {
    products.save.mockResolvedValue({ ...hammer, stock: 40 });
    const onSaved = vi.fn();
    render(<ProductForm product={hammer} units={["pc"]} onSaved={onSaved} onClose={() => {}} />);
    await screen.findByRole("option", { name: "Lumber" });
    const stock = screen.getByLabelText("Stock on Hand (pc)") as HTMLInputElement;
    expect(stock.value).toBe("65");
    fireEvent.change(stock, { target: { value: "40" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(products.save.mock.calls[0]?.[0]).toMatchObject({ id: 3, stockCount: 40, initialStock: 0 });
  });

  it("editing without touching the stock leaves it alone", async () => {
    products.save.mockResolvedValue(hammer);
    render(<ProductForm product={hammer} units={["pc"]} onSaved={vi.fn()} onClose={() => {}} />);
    await screen.findByRole("option", { name: "Lumber" });
    fireEvent.change(screen.getByLabelText("Description"), { target: { value: "Claw hammer 16 oz" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(products.save).toHaveBeenCalled());
    expect(products.save.mock.calls[0]?.[0].stockCount).toBeNull();
  });

  it("a NaN item (not counted yet) starts blank; saving without a count leaves it NaN, a typed count is saved", async () => {
    const nan = { ...hammer, stock: 0, stockCounted: false };
    products.save.mockResolvedValue(nan);
    const { unmount } = render(<ProductForm product={nan} units={["pc"]} onSaved={vi.fn()} onClose={() => {}} />);
    await screen.findByRole("option", { name: "Lumber" });
    const stock = screen.getByLabelText("Stock on Hand (pc)") as HTMLInputElement;
    expect(stock.value).toBe("");
    expect(stock.placeholder).toBe("NaN: type the count");
    expect(screen.getByText(/Not counted yet. Count it in the shop/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(products.save).toHaveBeenCalled());
    expect(products.save.mock.calls[0]?.[0].stockCount).toBeNull();
    unmount();

    products.save.mockClear();
    render(<ProductForm product={nan} units={["pc"]} onSaved={vi.fn()} onClose={() => {}} />);
    await screen.findByRole("option", { name: "Lumber" });
    fireEvent.change(screen.getByLabelText("Stock on Hand (pc)"), { target: { value: "0" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(products.save).toHaveBeenCalled());
    expect(products.save.mock.calls[0]?.[0].stockCount).toBe(0);
  });

  it("a blank stock is caught before saving", async () => {
    render(<ProductForm product={hammer} units={["pc"]} onSaved={vi.fn()} onClose={() => {}} />);
    await screen.findByRole("option", { name: "Lumber" });
    fireEvent.change(screen.getByLabelText("Stock on Hand (pc)"), { target: { value: " " } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect((await screen.findByRole("alert")).textContent).toContain("stock on hand");
    expect(products.save).not.toHaveBeenCalled();
  });

  it("a new product starts with empty number boxes, and a blank stock saves as 0", async () => {
    products.save.mockResolvedValue(saved);
    renderForm();
    await pickCategory("Electrical");
    for (const label of ["Cash Price (₱)", "Warn when stock is at or below", "Stock on Hand", "Unit Price (cost, ₱)", "Um (sold per)"]) {
      expect((screen.getByLabelText(label) as HTMLInputElement).value).toBe("");
    }
    fireEvent.change(screen.getByLabelText("Stock Code"), { target: { value: "ELE-0001" } });
    fireEvent.change(screen.getByLabelText("Description"), { target: { value: "Wire" } });
    umAndCost();
    fireEvent.change(screen.getByLabelText("Cash Price (₱)"), { target: { value: "50" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(products.save).toHaveBeenCalled());
    expect(products.save.mock.calls[0]?.[0]).toMatchObject({ initialStock: 0, reorderLevel: null, priceCents: 5_000, priceIncludesVat: true });
  });

  it("a price typed without vat shows what customers pay; the next new item starts ticked again", async () => {
    products.save.mockResolvedValue(saved);
    renderForm();
    await pickCategory("Electrical");
    fireEvent.change(screen.getByLabelText("Cash Price (₱)"), { target: { value: "100" } });
    fireEvent.click(screen.getByLabelText("Price includes VAT (12%)"));
    expect((await screen.findByText(/12% VAT is added: customers pay ₱112\.00/)).textContent).toContain("₱12.00 VAT");
    fireEvent.change(screen.getByLabelText("Stock Code"), { target: { value: "ELE-0002" } });
    fireEvent.change(screen.getByLabelText("Description"), { target: { value: "Switch" } });
    umAndCost();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(products.save).toHaveBeenCalled());
    expect(products.save.mock.calls[0]?.[0]).toMatchObject({ priceCents: 10_000, priceIncludesVat: false });
    cleanup();
    renderForm();
    expect((screen.getByLabelText("Price includes VAT (12%)") as HTMLInputElement).checked).toBe(true);
  });

  it("picking a category fills a free item code for a new product", async () => {
    products.suggestSku.mockResolvedValue("ELE-0007");
    renderForm();
    await pickCategory("Electrical");
    await waitFor(() => expect((screen.getByLabelText("Stock Code") as HTMLInputElement).value).toBe("ELE-0007"));
  });

  it("saves Credit, Price A, Price B and the Stante, and shows them back when editing", async () => {
    products.save.mockResolvedValue(saved);
    renderForm();
    await pickCategory("Electrical");
    fireEvent.change(screen.getByLabelText("Stock Code"), { target: { value: "ELE-0003" } });
    fireEvent.change(screen.getByLabelText("Description"), { target: { value: "Outlet" } });
    umAndCost();
    fireEvent.change(screen.getByLabelText("Cash Price (₱)"), { target: { value: "100" } });
    fireEvent.change(screen.getByLabelText("Credit (₱)"), { target: { value: "110" } });
    fireEvent.change(screen.getByLabelText("Price B (₱)"), { target: { value: "95.50" } });
    fireEvent.change(screen.getByLabelText("Stante Location"), { target: { value: "front001" } });
    expect(document.querySelectorAll("#p-loc-list option")).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(products.save).toHaveBeenCalled());
    expect(products.save.mock.calls[0]?.[0]).toMatchObject({
      levels: { creditCents: 11_000, priceACents: 0, priceBCents: 9_550 },
      location: "front001",
    });
  });

  it("a Credit price that isn't a number is caught before saving", async () => {
    render(<ProductForm product={hammer} units={["pc"]} onSaved={vi.fn()} onClose={() => {}} />);
    await screen.findByRole("option", { name: "Lumber" });
    fireEvent.change(screen.getByLabelText("Credit (₱)"), { target: { value: "abc" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Credit must be a peso amount");
    expect(products.save).not.toHaveBeenCalled();
  });

  it("editing shows the other prices as typed and the Stante", async () => {
    const levels = { creditCents: 39_200, priceACents: 0, priceBCents: 0 };
    render(<ProductForm product={{ ...hammer, levels, typedLevels: levels, location: "DISPLAY" }} units={["pc"]} onSaved={vi.fn()} onClose={() => {}} />);
    await screen.findByRole("option", { name: "Lumber" });
    expect((screen.getByLabelText("Credit (₱)") as HTMLInputElement).value).toBe("392.00");
    expect((screen.getByLabelText("Price A (₱)") as HTMLInputElement).value).toBe("");
    expect((screen.getByLabelText("Stante Location") as HTMLInputElement).value).toBe("DISPLAY");
  });

  it("editing a product typed without vat shows the price the way it was typed", async () => {
    render(<ProductForm product={{ ...hammer, priceCents: 11_200, priceHasVat: false, typedPriceCents: 10_000 }} units={["pc"]} onSaved={vi.fn()} onClose={() => {}} />);
    await screen.findByRole("option", { name: "Lumber" });
    expect((screen.getByLabelText("Cash Price (₱)") as HTMLInputElement).value).toBe("100.00");
    expect((screen.getByLabelText("Price includes VAT (12%)") as HTMLInputElement).checked).toBe(false);
  });

  it("warns when a new item's description looks like an existing one (same item? change its price instead)", async () => {
    prices.similar.mockResolvedValue([{ id: 3, sku: "TOO-0001", name: "Claw hammer 16oz", priceCents: 35_000 }]);
    renderForm();
    fireEvent.change(screen.getByLabelText("Description"), { target: { value: "claw hamer 16oz" } });
    const hint = await screen.findByRole("note");
    expect(hint.textContent).toContain("Same item?");
    expect(hint.textContent).toContain("Claw hammer 16oz (TOO-0001)");
    expect(prices.similar).toHaveBeenLastCalledWith("claw hamer 16oz", null);
  });

  it("editing: no hint until the description is changed, and never the item itself", async () => {
    render(<ProductForm product={hammer} units={["pc"]} onSaved={vi.fn()} onClose={() => {}} />);
    await new Promise((r) => setTimeout(r, 350));
    expect(prices.similar).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("Description"), { target: { value: "Claw hammer 16 oz" } });
    await waitFor(() => expect(prices.similar).toHaveBeenCalledWith("Claw hammer 16 oz", 3));
    expect(screen.queryByRole("note")).toBeNull();
  });
});
