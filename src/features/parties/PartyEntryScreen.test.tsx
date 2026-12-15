import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { PartyEntryScreen } from "./PartyEntryScreen";
import { partiesApi, type PartyRow } from "../../lib/api";

vi.mock("../../lib/api", () => ({ partiesApi: { list: vi.fn(), nextCode: vi.fn(), save: vi.fn(), hide: vi.fn() } }));
const api = vi.mocked(partiesApi);

// Made-up names (never real store data).
const steel: PartyRow = { id: 1, code: "359", name: "TEST STEEL SUPPLY", address: "Port Area", contact: "8123-4567", creditLimitCents: 0, balanceCents: 0, pdcCents: 0 };
const builders: PartyRow = { id: 2, code: "12", name: "SAMPLE BUILDERS", address: "Test St.", contact: "0917", creditLimitCents: 500_000, balanceCents: 123_450, pdcCents: 50_000 };

describe("PartyEntryScreen (Setup → Supplier / Customer)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    api.list.mockResolvedValue({ items: [steel], total: 1 });
  });

  it("Supplier's Entry: the old columns and buttons; a picked row fills the boxes", async () => {
    render(<PartyEntryScreen party="supplier" onExit={() => {}} />);
    expect(screen.getByRole("heading", { name: "Supplier's Entry" })).toBeTruthy();
    const grid = screen.getByRole("table", { name: "Suppliers" });
    expect(within(grid).getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["Supplier", "Code", "Address", "Contact No."]);
    expect(screen.getAllByRole("button").map((b) => b.textContent).slice(-7)).toEqual(["Add New", "Cancel", "Save", "Edit", "Update", "Delete", "Exit"]);
    fireEvent.click(await within(grid).findByText("TEST STEEL SUPPLY"));
    expect((screen.getByLabelText("Code") as HTMLInputElement).value).toBe("359");
    expect((screen.getByLabelText("Company") as HTMLInputElement).value).toBe("TEST STEEL SUPPLY");
    expect(screen.queryByLabelText("Credit Limit")).toBeNull();
  });

  it("Add New → Save asks \"Save new Suppliers Name?\" and adds it", async () => {
    api.save.mockResolvedValue({ ...steel, id: 9, code: "360", name: "NEW SUPPLY" });
    render(<PartyEntryScreen party="supplier" onExit={() => {}} />);
    await screen.findByText("TEST STEEL SUPPLY");
    fireEvent.click(screen.getByRole("button", { name: "Add New" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Type the Company name.");
    fireEvent.change(screen.getByLabelText("Company"), { target: { value: "NEW SUPPLY" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    const dialog = screen.getByRole("dialog");
    expect(dialog.textContent).toContain("Save new Suppliers Name?");
    fireEvent.click(within(dialog).getByRole("button", { name: "Yes" }));
    expect((await screen.findByRole("status")).textContent).toContain("NEW SUPPLY was added (Code 360).");
    expect(api.save).toHaveBeenCalledWith("supplier", { id: null, code: "", name: "NEW SUPPLY", address: "", contact: "", creditLimitCents: 0 });
  });

  it("Customer's Entry: Credit Limit box and column; Edit → Update saves it, Delete hides after asking", async () => {
    api.list.mockResolvedValue({ items: [builders], total: 1 });
    api.save.mockResolvedValue({ ...builders, creditLimitCents: 750_000 });
    api.hide.mockResolvedValue(undefined);
    render(<PartyEntryScreen party="customer" onExit={() => {}} />);
    const grid = screen.getByRole("table", { name: "Customers" });
    expect(within(grid).getAllByRole("columnheader").map((h) => h.textContent)).toEqual([
      "Customer", "Code", "Address", "Avail. Balance", "PDC", "Credit Limit",
    ]);
    fireEvent.click(await within(grid).findByText("SAMPLE BUILDERS"));
    const row = within(grid).getByRole("row", { name: /SAMPLE BUILDERS/ });
    expect(within(row).getAllByRole("cell").map((c) => c.textContent).slice(3)).toEqual(["₱1,234.50", "₱500.00", "₱5,000.00"]);
    expect((screen.getByLabelText("Credit Limit") as HTMLInputElement).value).toBe("5000.00");
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(screen.getByLabelText("Credit Limit"), { target: { value: "7,500" } });
    fireEvent.click(screen.getByRole("button", { name: "Update" }));
    expect(screen.getByRole("dialog").textContent).toContain("Are you sure you want to Update this Customers Name?");
    fireEvent.click(screen.getByRole("button", { name: "Yes" }));
    await waitFor(() => expect(api.save).toHaveBeenCalledWith("customer", expect.objectContaining({ id: 2, creditLimitCents: 750_000 })));

    fireEvent.click(await screen.findByRole("button", { name: "Delete" }));
    expect(screen.getByRole("dialog").textContent).toContain("Are you sure you want to Delete this Customers Name?");
    fireEvent.click(screen.getByRole("button", { name: "Yes" }));
    await waitFor(() => expect(api.hide).toHaveBeenCalledWith("customer", 2));
  });

  it("Exit while adding asks first; leaving through a menu is guarded too", async () => {
    const onExit = vi.fn();
    const onDirty = vi.fn();
    render(<PartyEntryScreen party="supplier" onExit={onExit} onDirty={onDirty} />);
    await screen.findByText("TEST STEEL SUPPLY");
    fireEvent.change(screen.getByLabelText("Company"), { target: { value: "NEW SUPPLY" } });
    expect(onDirty).toHaveBeenLastCalledWith(true);
    fireEvent.click(screen.getByRole("button", { name: "Exit" }));
    fireEvent.click(screen.getByRole("button", { name: "Keep working" }));
    expect(onExit).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Exit" }));
    fireEvent.click(screen.getByRole("button", { name: "Exit without saving" }));
    expect(onExit).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onDirty).toHaveBeenLastCalledWith(false);
  });

  it("the boxes are open right away; after Save they are empty for the next one", async () => {
    api.save.mockResolvedValue({ ...steel, id: 9, code: "360", name: "NEW SUPPLY" });
    render(<PartyEntryScreen party="supplier" onExit={() => {}} />);
    await screen.findByText("TEST STEEL SUPPLY");
    for (const label of ["Code", "Company", "Address", "Contact no."]) expect(screen.getByLabelText(label)).toHaveProperty("readOnly", false);
    fireEvent.change(screen.getByLabelText("Company"), { target: { value: "NEW SUPPLY" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    fireEvent.click(screen.getByRole("button", { name: "Yes" }));
    await screen.findByText("NEW SUPPLY was added (Code 360).");
    expect((screen.getByLabelText("Company") as HTMLInputElement).value).toBe("");
  });

  it("a button that can't do anything yet says what to do; picking another row asks before losing what was typed", async () => {
    render(<PartyEntryScreen party="supplier" onExit={() => {}} />);
    await screen.findByText("TEST STEEL SUPPLY");
    for (const name of ["Edit", "Update", "Delete"]) {
      fireEvent.click(screen.getByRole("button", { name }));
      expect(screen.getByRole("alert").textContent).toBe("Click a supplier in the list first.");
    }
    fireEvent.change(screen.getByLabelText("Company"), { target: { value: "HALF TYPED" } });
    fireEvent.click(screen.getByRole("button", { name: "Update" }));
    expect(screen.getByRole("alert").textContent).toBe("This is a new supplier: press Save.");
    fireEvent.click(screen.getByText("TEST STEEL SUPPLY"));
    fireEvent.click(screen.getByRole("button", { name: "Keep working" }));
    expect((screen.getByLabelText("Company") as HTMLInputElement).value).toBe("HALF TYPED");
    fireEvent.click(screen.getByText("TEST STEEL SUPPLY"));
    fireEvent.click(screen.getByRole("button", { name: "Leave without saving" }));
    expect((screen.getByLabelText("Company") as HTMLInputElement).value).toBe("TEST STEEL SUPPLY");
  });

  it("the Code can be typed for a new one and changed for a picked one, but not emptied", async () => {
    api.save.mockResolvedValue({ ...steel, code: "777" });
    render(<PartyEntryScreen party="supplier" onExit={() => {}} />);
    fireEvent.click(await screen.findByText("TEST STEEL SUPPLY"));
    fireEvent.change(screen.getByLabelText("Code"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Update" }));
    expect(screen.getByRole("alert").textContent).toBe("Type the Code.");
    expect(document.activeElement).toBe(screen.getByLabelText("Code"));
    fireEvent.change(screen.getByLabelText("Code"), { target: { value: "777" } });
    fireEvent.click(screen.getByRole("button", { name: "Update" }));
    fireEvent.click(screen.getByRole("button", { name: "Yes" }));
    await waitFor(() => expect(api.save).toHaveBeenCalledWith("supplier", expect.objectContaining({ id: 1, code: "777" })));
    expect(await screen.findByText("TEST STEEL SUPPLY was updated.")).toBeTruthy();
    expect((screen.getByLabelText("Code") as HTMLInputElement).value).toBe("777");
  });

  it("the sparkle gives the next free code; a taken code turns its box red", async () => {
    api.nextCode.mockResolvedValue("596");
    api.save.mockRejectedValueOnce({ kind: "invalid", message: "Code 359 is already used by TEST STEEL SUPPLY. Type another one." });
    render(<PartyEntryScreen party="supplier" onExit={() => {}} />);
    await screen.findByText("TEST STEEL SUPPLY");
    const code = screen.getByLabelText("Code") as HTMLInputElement;
    fireEvent.change(code, { target: { value: "359" } });
    fireEvent.change(screen.getByLabelText("Company"), { target: { value: "NEW SUPPLY" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    fireEvent.click(screen.getByRole("button", { name: "Yes" }));
    expect((await screen.findByRole("alert")).textContent).toContain("already used by TEST STEEL SUPPLY");
    expect(code.getAttribute("aria-invalid")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Give the next free code" }));
    await waitFor(() => expect(code.value).toBe("596"));
    expect(api.nextCode).toHaveBeenCalledWith("supplier");
    expect(code.getAttribute("aria-invalid")).toBe("false");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("searches as you type; empty and error states", async () => {
    api.list.mockResolvedValueOnce({ items: [steel], total: 1 });
    api.list.mockResolvedValueOnce({ items: [], total: 0 });
    api.list.mockRejectedValueOnce({ kind: "db", message: "Could not read the suppliers." });
    api.list.mockResolvedValue({ items: [steel], total: 1 });
    render(<PartyEntryScreen party="supplier" onExit={() => {}} />);
    await screen.findByText("TEST STEEL SUPPLY");
    fireEvent.change(screen.getByLabelText("Find"), { target: { value: "zzz" } });
    expect(await screen.findByText('No supplier matches "zzz".')).toBeTruthy();
    expect(api.list).toHaveBeenLastCalledWith("supplier", "zzz", 0, 50);
    fireEvent.change(screen.getByLabelText("Find"), { target: { value: "zz" } });
    expect((await screen.findByRole("alert")).textContent).toContain("Could not read the suppliers.");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("TEST STEEL SUPPLY")).toBeTruthy();
  });
});
