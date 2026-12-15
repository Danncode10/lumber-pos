import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { SetupListScreen } from "./SetupListScreen";
import { categoriesApi, productsApi, setupListsApi } from "../../lib/api";

vi.mock("../../lib/api", () => ({
  setupListsApi: { list: vi.fn(), save: vi.fn(), hide: vi.fn() },
  categoriesApi: { list: vi.fn(), add: vi.fn(), rename: vi.fn(), remove: vi.fn() },
  productsApi: { units: vi.fn() },
}));
const lists = vi.mocked(setupListsApi);
const cats = vi.mocked(categoriesApi);
const products = vi.mocked(productsApi);

// Made-up names (never real store data).
describe("SetupListScreen (Setup → Bank Name, Setup Location, Expense Description)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    lists.list.mockResolvedValue({ items: [{ id: 1, name: "TEST BANK", number: "0001" }], total: 1 });
  });

  it("Bank Name - Supplier: Add New → Save, the pencil → Save, Delete asks", async () => {
    lists.save.mockResolvedValue({ id: 2, name: "OTHER BANK", number: "500", items: 0 });
    lists.hide.mockResolvedValue(undefined);
    render(<SetupListScreen which="bank_supplier" onExit={() => {}} />);
    expect(screen.getByRole("heading", { name: "Bank Name Entry" })).toBeTruthy();
    const grid = screen.getByRole("table", { name: "Bank Name" });
    expect(within(grid).getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["Bank Name", "Starting Bank Account No.", "Edit"]);
    await within(grid).findByText("TEST BANK");
    expect(lists.list).toHaveBeenCalledWith("bank_supplier", "", 0, 50);

    fireEvent.click(screen.getByRole("button", { name: "Add New" }));
    expect(screen.getByRole("dialog", { name: "Add New Bank Name" })).toBeTruthy(); // a window; the list stays as it was
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Type the Bank Name.");
    const box = () => screen.getByRole("textbox", { name: "Bank Name" }) as HTMLInputElement;
    fireEvent.change(box(), { target: { value: "OTHER BANK" } });
    fireEvent.change(screen.getByLabelText("Starting Bank Account No."), { target: { value: "500" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect((await screen.findByRole("status")).textContent).toBe("OTHER BANK was saved.");
    expect(lists.save).toHaveBeenCalledWith("bank_supplier", null, "OTHER BANK", "500");
    expect(screen.queryByRole("dialog")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Edit TEST BANK" }));
    expect(screen.getByRole("dialog", { name: "Edit Bank Name" })).toBeTruthy();
    expect(box().value).toBe("TEST BANK");
    fireEvent.change(screen.getByLabelText("Starting Bank Account No."), { target: { value: "0009" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(lists.save).toHaveBeenLastCalledWith("bank_supplier", 1, "TEST BANK", "0009"));
    await waitFor(() => expect(screen.queryByRole("textbox", { name: "Bank Name" })).toBeNull());

    fireEvent.click(await within(grid).findByText("TEST BANK")); // the row works like its pencil
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Yes" }));
    await waitFor(() => expect(lists.hide).toHaveBeenCalledWith("bank_supplier", 1));
  });

  it("Expense Header uses Remove and the Description box", async () => {
    render(<SetupListScreen which="expense" onExit={() => {}} />);
    expect(screen.getByRole("heading", { name: "Expense Header" })).toBeTruthy();
    fireEvent.click(await screen.findByRole("button", { name: "Edit TEST BANK" }));
    expect(screen.getByRole("textbox", { name: "Description" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Remove" })).toBeTruthy();
    expect(lists.list).toHaveBeenCalledWith("expense", "", 0, 50);
  });

  it("Setup Location: Stante and Category are added to and changed, with their items; Unit Measurement is view only", async () => {
    lists.list.mockResolvedValue({ items: [{ id: 5, name: "RACK1", number: "" }], total: 1 });
    lists.save.mockResolvedValue({ id: 5, name: "RACK2", number: "", items: 12 });
    cats.list.mockResolvedValue(["Lumber", "Tools"]);
    cats.add.mockResolvedValue("Glass");
    cats.rename.mockRejectedValueOnce({ kind: "invalid", message: "Category Lumber is already in the list." });
    cats.rename.mockResolvedValue({ name: "Hand Tools", items: 1 });
    cats.remove.mockRejectedValue({ kind: "invalid", message: "1 item is in Tools." });
    products.units.mockResolvedValue([["pc", false], ["bd ft", true]]);
    render(<SetupListScreen which="location" onExit={() => {}} />);
    const card = (name: string) => within(screen.getByRole("table", { name }).closest(".work") as HTMLElement);
    const [stante, category, unit] = [card("Stante Location"), card("Category"), card("Unit Measurement")];
    await unit.findByText("bd ft");
    expect(unit.queryAllByRole("button")).toEqual([]);
    expect(unit.getByText("View only")).toBeTruthy();

    fireEvent.click(await stante.findByRole("button", { name: "Edit RACK1" }));
    fireEvent.change(stante.getByRole("textbox", { name: "Stante Location" }), { target: { value: "rack2" } });
    fireEvent.click(stante.getByRole("button", { name: "Save" }));
    expect((await screen.findByText(/was updated/)).textContent).toBe("RACK2 was updated. 12 items moved with it.");
    expect(lists.save).toHaveBeenCalledWith("location", 5, "rack2", "");

    fireEvent.click(category.getByRole("button", { name: "Add New" }));
    fireEvent.change(category.getByRole("textbox", { name: "Category" }), { target: { value: "Glass" } });
    fireEvent.click(category.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(cats.add).toHaveBeenCalledWith("Glass"));
    await screen.findByText("Glass was saved.");

    fireEvent.click(category.getByRole("button", { name: "Edit Tools" }));
    const box = category.getByRole("textbox", { name: "Category" }) as HTMLInputElement;
    fireEvent.change(box, { target: { value: "Lumber" } });
    fireEvent.click(category.getByRole("button", { name: "Save" }));
    expect((await category.findByRole("alert")).textContent).toBe("Category Lumber is already in the list.");
    expect(box.value).toBe("Lumber"); // still open, to type another
    fireEvent.change(box, { target: { value: "Hand Tools" } });
    fireEvent.click(category.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Hand Tools was updated. 1 item moved with it.")).toBeTruthy();
    expect(cats.rename).toHaveBeenLastCalledWith("Tools", "Hand Tools");

    fireEvent.click(category.getByRole("button", { name: "Edit Tools" }));
    fireEvent.click(category.getByRole("button", { name: "Delete" }));
    fireEvent.click(screen.getByRole("button", { name: "Yes" }));
    expect((await category.findByRole("alert")).textContent).toBe("1 item is in Tools.");
    expect((category.getByRole("textbox", { name: "Category" }) as HTMLInputElement).value).toBe("Tools");
  });

  it("Exit asks first while a box is being typed in; load errors can be retried", async () => {
    lists.list.mockRejectedValueOnce({ kind: "db", message: "Could not read the list." });
    const onExit = vi.fn();
    render(<SetupListScreen which="bank_customer" onExit={onExit} />);
    expect((await screen.findByRole("alert")).textContent).toContain("Could not read the list.");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("TEST BANK")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Add New" }));
    expect(screen.getByLabelText("Starting Check Account No.")).toBeTruthy();
    fireEvent.change(screen.getByRole("textbox", { name: "Bank Name" }), { target: { value: "HALF TYPED" } });
    fireEvent.click(screen.getByRole("button", { name: "Exit" }));
    expect(screen.getByRole("dialog", { name: "Exit without saving?" }).textContent).toContain("What you typed in the boxes will be lost.");
    fireEvent.click(screen.getByRole("button", { name: "Exit without saving" }));
    expect(onExit).toHaveBeenCalledOnce();
  });

  it("nothing typed is lost without asking; Esc closes a window that wasn't changed", async () => {
    render(<SetupListScreen which="bank_supplier" onExit={() => {}} />);
    fireEvent.click(await screen.findByRole("button", { name: "Edit TEST BANK" }));
    const box = () => screen.queryByRole("textbox", { name: "Bank Name" }) as HTMLInputElement | null;
    fireEvent.keyDown(box()!, { key: "Escape" });
    expect(box()).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Add New" }));
    fireEvent.change(box()!, { target: { value: "OTHER BANK" } });
    fireEvent.keyDown(box()!, { key: "Escape" });
    expect(box()).toBeNull(); // the question takes the window's place
    fireEvent.click(screen.getByRole("button", { name: "Keep working" }));
    expect(box()!.value).toBe("OTHER BANK");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    fireEvent.click(screen.getByRole("button", { name: "Leave without saving" }));
    expect(box()).toBeNull();
  });
});
