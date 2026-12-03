import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ProductForm } from "./ProductForm";
import { categoriesApi, productsApi, type Product } from "../../lib/api";

vi.mock("../../lib/api", () => ({
  productsApi: { save: vi.fn(), suggestSku: vi.fn(), lumberQuote: vi.fn(), pricePreview: vi.fn() },
  categoriesApi: { list: vi.fn(), add: vi.fn() },
}));

const products = vi.mocked(productsApi);
const categories = vi.mocked(categoriesApi);

const saved: Product = {
  id: 1, sku: "GA-0001", name: "Clear glass 1/4", category: "Glass & Aluminum", unit: "pc",
  priceCents: 50_000, priceHasVat: true, typedPriceCents: 50_000, costCents: 0, stock: 0, reorderLevel: 0, lumber: null, active: true, lowStock: true,
};

const hammer: Product = {
  id: 3, sku: "TOO-0001", name: "Claw hammer 16oz", category: "Tools", unit: "pc", priceCents: 35_000, priceHasVat: true, typedPriceCents: 35_000,
  costCents: 27_300, stock: 65, reorderLevel: 20, lumber: null, active: true, lowStock: false,
};

function renderForm(onSaved = vi.fn()) {
  render(<ProductForm product={null} units={["pc", "sack"]} onSaved={onSaved} onClose={() => {}} />);
  return onSaved;
}

describe("ProductForm", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    localStorage.clear();
    products.pricePreview.mockImplementation(async (cents, inc) => {
      const shelf = inc ? cents : Math.round(cents * 1.12);
      const vatable = Math.round(shelf / 1.12);
      return { shelfCents: shelf, vatableCents: vatable, vatCents: shelf - vatable };
    });
    categories.list.mockResolvedValue(["Cement & Aggregates", "Electrical", "Lumber"]);
    products.lumberQuote.mockResolvedValue({ boardFeet: 6.67, piecePriceCents: 36_685 });
  });

  async function pickCategory(name: string) {
    const select = await screen.findByLabelText("Category");
    await waitFor(() => expect((select as HTMLSelectElement).disabled).toBe(false));
    fireEvent.change(select, { target: { value: name } });
  }

  it("board-foot pricing is only offered for Lumber, and is on by default there", async () => {
    renderForm();
    await pickCategory("Electrical");
    expect(screen.queryByLabelText(/Price by board foot/)).toBeNull();
    expect(screen.getByLabelText("Selling price (₱)")).toBeTruthy();

    await pickCategory("Lumber");
    const box = screen.getByLabelText(/Price by board foot/) as HTMLInputElement;
    expect(box.checked).toBe(true);
    expect(screen.getByLabelText("Thickness (in)")).toBeTruthy();

    await pickCategory("Electrical");
    expect(screen.queryByLabelText(/Price by board foot/)).toBeNull();
    expect(screen.queryByLabelText("Thickness (in)")).toBeNull();
  });

  it("a generated code follows a category change, a typed one is kept", async () => {
    products.suggestSku.mockImplementation(async (c) => (c === "Lumber" ? "LUM-0001" : c === "Electrical" ? "ELE-0001" : "ITM-0001"));
    renderForm();
    await screen.findByRole("option", { name: "Lumber" });
    fireEvent.click(screen.getByRole("button", { name: "Generate" }));
    const code = screen.getByLabelText("Item code") as HTMLInputElement;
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
    await waitFor(() => expect((screen.getByLabelText("Item code") as HTMLInputElement).value).toBe("LUM-0004"));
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

    fireEvent.change(screen.getByLabelText("Item code"), { target: { value: "GA-0001" } });
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Clear glass 1/4" } });
    fireEvent.change(screen.getByLabelText("Selling price (₱)"), { target: { value: "500" } });
    fireEvent.click(screen.getByRole("button", { name: "Save product" }));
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
    fireEvent.change(screen.getByLabelText("Item code"), { target: { value: "X-1" } });
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Thing" } });
    fireEvent.change(screen.getByLabelText("Selling price (₱)"), { target: { value: "5" } });
    fireEvent.submit(screen.getByRole("button", { name: "Save product" }).closest("form")!);
    expect((await screen.findByRole("alert")).textContent).toContain("Choose a category");
    expect(products.save).not.toHaveBeenCalled();
  });

  it("editing shows the stock on hand, and a changed number is saved with the product", async () => {
    products.save.mockResolvedValue({ ...hammer, stock: 40 });
    const onSaved = vi.fn();
    render(<ProductForm product={hammer} units={["pc"]} onSaved={onSaved} onClose={() => {}} />);
    await screen.findByRole("option", { name: "Lumber" });
    const stock = screen.getByLabelText("Stock on hand now (pc)") as HTMLInputElement;
    expect(stock.value).toBe("65");
    fireEvent.change(stock, { target: { value: "40" } });
    fireEvent.click(screen.getByRole("button", { name: "Save product" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(products.save.mock.calls[0]?.[0]).toMatchObject({ id: 3, stockCount: 40, initialStock: 0 });
  });

  it("editing without touching the stock leaves it alone", async () => {
    products.save.mockResolvedValue(hammer);
    render(<ProductForm product={hammer} units={["pc"]} onSaved={vi.fn()} onClose={() => {}} />);
    await screen.findByRole("option", { name: "Lumber" });
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Claw hammer 16 oz" } });
    fireEvent.click(screen.getByRole("button", { name: "Save product" }));
    await waitFor(() => expect(products.save).toHaveBeenCalled());
    expect(products.save.mock.calls[0]?.[0].stockCount).toBeNull();
  });

  it("a blank stock is caught before saving", async () => {
    render(<ProductForm product={hammer} units={["pc"]} onSaved={vi.fn()} onClose={() => {}} />);
    await screen.findByRole("option", { name: "Lumber" });
    fireEvent.change(screen.getByLabelText("Stock on hand now (pc)"), { target: { value: " " } });
    fireEvent.click(screen.getByRole("button", { name: "Save product" }));
    expect((await screen.findByRole("alert")).textContent).toContain("stock on hand");
    expect(products.save).not.toHaveBeenCalled();
  });

  it("a new product starts with empty number boxes, and a blank stock saves as 0", async () => {
    products.save.mockResolvedValue(saved);
    renderForm();
    await pickCategory("Electrical");
    for (const label of ["Selling price (₱)", "Warn when stock is at or below", "Stock on hand now (pc)"]) {
      expect((screen.getByLabelText(label) as HTMLInputElement).value).toBe("");
    }
    fireEvent.change(screen.getByLabelText("Item code"), { target: { value: "ELE-0001" } });
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Wire" } });
    fireEvent.change(screen.getByLabelText("Selling price (₱)"), { target: { value: "50" } });
    fireEvent.click(screen.getByRole("button", { name: "Save product" }));
    await waitFor(() => expect(products.save).toHaveBeenCalled());
    expect(products.save.mock.calls[0]?.[0]).toMatchObject({ initialStock: 0, reorderLevel: 0, priceCents: 5_000, priceIncludesVat: true });
  });

  it("a price typed without vat shows what customers pay, and the choice is remembered", async () => {
    products.save.mockResolvedValue(saved);
    renderForm();
    await pickCategory("Electrical");
    fireEvent.change(screen.getByLabelText("Selling price (₱)"), { target: { value: "100" } });
    fireEvent.click(screen.getByLabelText("Price includes VAT (12%)"));
    expect((await screen.findByText(/12% VAT is added: customers pay ₱112\.00/)).textContent).toContain("₱12.00 VAT");
    fireEvent.change(screen.getByLabelText("Item code"), { target: { value: "ELE-0002" } });
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Switch" } });
    fireEvent.click(screen.getByRole("button", { name: "Save product" }));
    await waitFor(() => expect(products.save).toHaveBeenCalled());
    expect(products.save.mock.calls[0]?.[0]).toMatchObject({ priceCents: 10_000, priceIncludesVat: false });
    expect(localStorage.getItem("lumber-pos.priceHasVat")).toBe("no");
  });

  it("editing a product typed without vat shows the price the way it was typed", async () => {
    render(<ProductForm product={{ ...hammer, priceCents: 11_200, priceHasVat: false, typedPriceCents: 10_000 }} units={["pc"]} onSaved={vi.fn()} onClose={() => {}} />);
    await screen.findByRole("option", { name: "Lumber" });
    expect((screen.getByLabelText("Selling price (₱)") as HTMLInputElement).value).toBe("100.00");
    expect((screen.getByLabelText("Price includes VAT (12%)") as HTMLInputElement).checked).toBe(false);
  });
});
