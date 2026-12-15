import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { SetupListScreen } from "./SetupListScreen";
import { categoriesApi, productsApi, setupListsApi } from "../../lib/api";

vi.mock("../../lib/api", () => ({
  setupListsApi: { list: vi.fn(), save: vi.fn(), hide: vi.fn() },
  categoriesApi: { list: vi.fn(), add: vi.fn() },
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

  it("Bank Name - Supplier: Start → Save, Edit → Update, Delete asks", async () => {
    lists.save.mockResolvedValue({ id: 2, name: "OTHER BANK", number: "500" });
    lists.hide.mockResolvedValue(undefined);
    render(<SetupListScreen which="bank_supplier" onExit={() => {}} />);
    expect(screen.getByRole("heading", { name: "Bank Name Entry" })).toBeTruthy();
    const grid = screen.getByRole("table", { name: "Bank Name" });
    expect(within(grid).getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["Bank Name", "Starting Bank Account No."]);
    await within(grid).findByText("TEST BANK");
    expect(lists.list).toHaveBeenCalledWith("bank_supplier", "", 0, 50);

    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Type the Bank Name.");
    fireEvent.change(screen.getByRole("textbox", { name: "Bank Name" }), { target: { value: "OTHER BANK" } });
    fireEvent.change(screen.getByLabelText("Starting Bank Account No."), { target: { value: "500" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect((await screen.findByRole("status")).textContent).toContain("OTHER BANK was saved.");
    expect(lists.save).toHaveBeenCalledWith("bank_supplier", null, "OTHER BANK", "500");

    fireEvent.click(within(grid).getByText("TEST BANK"));
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(screen.getByLabelText("Starting Bank Account No."), { target: { value: "0009" } });
    fireEvent.click(screen.getByRole("button", { name: "Update" }));
    await waitFor(() => expect(lists.save).toHaveBeenLastCalledWith("bank_supplier", 1, "TEST BANK", "0009"));

    fireEvent.click(within(grid).getByText("TEST BANK"));
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Yes" }));
    await waitFor(() => expect(lists.hide).toHaveBeenCalledWith("bank_supplier", 1));
  });

  it("Expense Header uses Remove and the Description box", async () => {
    render(<SetupListScreen which="expense" onExit={() => {}} />);
    expect(screen.getByRole("heading", { name: "Expense Header" })).toBeTruthy();
    expect(screen.getByLabelText("Description")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Remove" })).toBeTruthy();
    await waitFor(() => expect(lists.list).toHaveBeenCalledWith("expense", "", 0, 50));
  });

  it("Setup Location: Stante Location, Category (add only) and Unit Measurement (fixed)", async () => {
    cats.list.mockResolvedValue(["Lumber", "Tools"]);
    cats.add.mockResolvedValue("Glass");
    products.units.mockResolvedValue([["pc", false], ["bd ft", true]]);
    render(<SetupListScreen which="location" onExit={() => {}} />);
    expect(await within(screen.getByRole("table", { name: "Category" })).findByText("Tools")).toBeTruthy();
    expect(await within(screen.getByRole("table", { name: "Unit Measurement" })).findByText("bd ft")).toBeTruthy();
    expect(lists.list).toHaveBeenCalledWith("location", "", 0, 50);

    const category = screen.getByRole("table", { name: "Category" }).closest(".work") as HTMLElement;
    expect((within(category).getByRole("button", { name: "Edit (Soon)" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(within(category).getByRole("button", { name: "Start" }));
    fireEvent.change(within(category).getByRole("textbox", { name: "Category" }), { target: { value: "Glass" } });
    fireEvent.click(within(category).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(cats.add).toHaveBeenCalledWith("Glass"));

    const unit = screen.getByRole("table", { name: "Unit Measurement" }).closest(".work") as HTMLElement;
    expect((within(unit).getByRole("button", { name: "Start" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("Exit asks first while a box is being typed in; load errors can be retried", async () => {
    lists.list.mockRejectedValueOnce({ kind: "db", message: "Could not read the list." });
    const onExit = vi.fn();
    render(<SetupListScreen which="bank_customer" onExit={onExit} />);
    expect((await screen.findByRole("alert")).textContent).toContain("Could not read the list.");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("TEST BANK")).toBeTruthy();
    expect(screen.getByLabelText("Starting Check Account No.")).toBeTruthy();
    fireEvent.change(screen.getByRole("textbox", { name: "Bank Name" }), { target: { value: "HALF TYPED" } });
    fireEvent.click(screen.getByRole("button", { name: "Exit" }));
    expect(screen.getByRole("dialog").textContent).toContain("What you typed in the boxes will be lost.");
    fireEvent.click(screen.getByRole("button", { name: "Exit without saving" }));
    expect(onExit).toHaveBeenCalledOnce();
  });

  it("the boxes are open right away; a button that can't do anything yet says what to do", async () => {
    lists.save.mockResolvedValue({ id: 2, name: "OTHER BANK", number: "" });
    render(<SetupListScreen which="bank_supplier" onExit={() => {}} />);
    await screen.findByText("TEST BANK");
    for (const name of ["Edit", "Update", "Delete"]) {
      fireEvent.click(screen.getByRole("button", { name }));
      expect(screen.getByRole("alert").textContent).toBe("Click one in the list first.");
    }
    const box = screen.getByRole("textbox", { name: "Bank Name" }) as HTMLInputElement;
    fireEvent.change(box, { target: { value: "OTHER BANK" } });
    fireEvent.click(screen.getByText("TEST BANK"));
    fireEvent.click(screen.getByRole("button", { name: "Keep working" }));
    expect(box.value).toBe("OTHER BANK");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await screen.findByText("OTHER BANK was saved.");
    expect(box.value).toBe("");
  });
});
