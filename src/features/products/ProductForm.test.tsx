import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ProductForm } from "./ProductForm";
import { categoriesApi, productsApi, type Product } from "../../lib/api";

vi.mock("../../lib/api", () => ({
  productsApi: { save: vi.fn(), suggestSku: vi.fn(), lumberQuote: vi.fn() },
  categoriesApi: { list: vi.fn(), add: vi.fn() },
}));

const products = vi.mocked(productsApi);
const categories = vi.mocked(categoriesApi);

const saved: Product = {
  id: 1, sku: "GA-0001", name: "Clear glass 1/4", category: "Glass & Aluminum", unit: "pc",
  priceCents: 50_000, costCents: 0, stock: 0, reorderLevel: 0, lumber: null, active: true, lowStock: true,
};

function renderForm(onSaved = vi.fn()) {
  render(<ProductForm product={null} units={["pc", "sack"]} onSaved={onSaved} onClose={() => {}} />);
  return onSaved;
}

describe("ProductForm", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    categories.list.mockResolvedValue(["Cement & Aggregates", "Lumber"]);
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
    fireEvent.change(screen.getByLabelText("Selling price (₱, VAT incl.)"), { target: { value: "500" } });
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
    fireEvent.change(screen.getByLabelText("Selling price (₱, VAT incl.)"), { target: { value: "5" } });
    fireEvent.submit(screen.getByRole("button", { name: "Save product" }).closest("form")!);
    expect((await screen.findByRole("alert")).textContent).toContain("Choose a category");
    expect(products.save).not.toHaveBeenCalled();
  });
});
