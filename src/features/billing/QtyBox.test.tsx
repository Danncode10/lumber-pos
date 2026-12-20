import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QtyBox } from "./QtyBox";
import { itemTermsApi, pricesApi, type Product } from "../../lib/api";

vi.mock("../../lib/api", () => ({ itemTermsApi: { list: vi.fn(), save: vi.fn(), remove: vi.fn() }, pricesApi: { set: vi.fn(), history: vi.fn() } }));

const NO_LEVELS = { creditCents: 0, priceACents: 0, priceBCents: 0 };
const cement: Product = {
  id: 1, sku: "TST001", name: "TEST CEMENT", category: "Cement", unit: "bag", priceCents: 26_500, priceHasVat: true, typedPriceCents: 26_500, costCents: 24_000,
  stock: 12, reorderLevel: 0, lumber: null, active: true, lowStock: false, levels: NO_LEVELS, typedLevels: NO_LEVELS, location: "", stockCounted: true, reorderSet: true,
};
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const none = { discount: { kind: "none", value: 0 }, belowCostOk: false };

describe("QtyBox terms prices", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(itemTermsApi.list).mockResolvedValue([]);
  });

  it("Qty starts at 1, and the item's Unit is its own box beside it", () => {
    render(<QtyBox product={cement} date="2026-12-16" mayEditPrices onAccept={() => {}} onCancel={() => {}} />);
    expect((screen.getByLabelText("Qty") as HTMLInputElement).value).toBe("1");
    expect((screen.getByLabelText("Unit") as HTMLInputElement).value).toBe(cement.unit);
  });

  it("↓ moves from Qty to Price, ↑ goes back; Enter accepts", () => {
    const onAccept = vi.fn();
    render(<QtyBox product={cement} date="2026-12-16" mayEditPrices onAccept={onAccept} onCancel={() => {}} />);
    const qty = screen.getByLabelText("Qty");
    expect(document.activeElement).toBe(qty);
    fireEvent.keyDown(qty, { key: "ArrowDown" });
    expect(document.activeElement).toBe(document.getElementById("qb-price"));
    fireEvent.keyDown(document.activeElement!, { key: "ArrowUp" });
    expect(document.activeElement).toBe(qty);
    fireEvent.submit(qty.closest("form")!);
    expect(onAccept).toHaveBeenCalled();
  });

  it("Other terms: days and due date follow each other; Accept remembers the price and sends the days", async () => {
    vi.mocked(itemTermsApi.save).mockResolvedValue([{ days: 12, priceCents: 27_500 }]);
    const onAccept = vi.fn();
    render(<QtyBox product={cement} date="2026-12-16" mayEditPrices onAccept={onAccept} onCancel={() => {}} />);
    type("Qty", "2");
    fireEvent.click(screen.getByRole("radio", { name: /Other terms/ }));
    fireEvent.click(screen.getByRole("button", { name: "Accept" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Type how many days to pay");
    type("or Due date", "2026-12-28");
    expect((screen.getByLabelText("Days to pay") as HTMLInputElement).value).toBe("12");
    type("Price for these terms", "275");
    expect((screen.getByLabelText("Price") as HTMLInputElement).value).toBe("275");
    expect(screen.getByText("Dec 28, 2026")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Accept" }));
    await waitFor(() => expect(onAccept).toHaveBeenCalledWith(2, "retail", { cents: 27_500, reason: "Terms 12 days", belowCostOk: false, newRetail: false, newCostCents: null }, { ...none, termsDays: 12 }));
    expect(itemTermsApi.save).toHaveBeenCalledWith(1, null, 12, 27_500);
  });

  it("a saved terms price is one click, and can be changed or removed", async () => {
    vi.mocked(itemTermsApi.list).mockResolvedValue([{ days: 12, priceCents: 27_500 }]);
    vi.mocked(itemTermsApi.save).mockResolvedValue([{ days: 15, priceCents: 28_000 }]);
    vi.mocked(itemTermsApi.remove).mockResolvedValue([]);
    const onAccept = vi.fn();
    render(<QtyBox product={cement} date="2026-12-16" mayEditPrices onAccept={onAccept} onCancel={() => {}} />);
    type("Qty", "1");
    fireEvent.click(await screen.findByRole("radio", { name: /Terms 12 Days/ }));
    expect(screen.queryByLabelText("Days to pay")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Accept" }));
    await waitFor(() => expect(onAccept).toHaveBeenCalledWith(1, "retail", expect.objectContaining({ cents: 27_500 }), { ...none, termsDays: 12 }));
    expect(itemTermsApi.save).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Change the Terms 12 Days price" }));
    type("Days to pay", "15");
    type("Price for these terms", "280");
    fireEvent.click(screen.getByRole("button", { name: "Save price" }));
    await screen.findByRole("radio", { name: /Terms 15 Days/ });
    expect(itemTermsApi.save).toHaveBeenCalledWith(1, 12, 15, 28_000);
    fireEvent.click(screen.getByRole("button", { name: "Change the Terms 15 Days price" }));
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    await waitFor(() => expect(screen.queryByRole("radio", { name: /Terms 15 Days/ })).toBeNull());
  });

  it("a cashier's other terms are for this invoice only, and they can't set the saved prices", async () => {
    const onAccept = vi.fn();
    render(<QtyBox product={cement} date="2026-12-16" onAccept={onAccept} onCancel={() => {}} />);
    // No pencil on the saved Terms prices (the pencil beside Price only changes this invoice's price).
    expect(screen.queryByRole("button", { name: /the Terms \d+ Days price|Set price/ })).toBeNull();
    type("Qty", "1");
    fireEvent.click(screen.getByRole("radio", { name: /Other terms/ }));
    type("Days to pay", "7");
    type("Price for these terms", "270");
    fireEvent.click(screen.getByRole("button", { name: "Accept" }));
    await waitFor(() => expect(onAccept).toHaveBeenCalled());
    expect(itemTermsApi.save).not.toHaveBeenCalled();
  });

  it("Set price saves the item's Terms 30 Days price", async () => {
    vi.mocked(pricesApi.set).mockResolvedValue(undefined);
    const onPriceSaved = vi.fn();
    render(<QtyBox product={cement} date="2026-12-16" mayEditPrices onPriceSaved={onPriceSaved} onAccept={() => {}} onCancel={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Set the Terms 30 Days price" }));
    type("New Terms 30 Days", "275");
    fireEvent.click(screen.getByRole("button", { name: "Save price" }));
    await waitFor(() => expect(onPriceSaved).toHaveBeenCalledWith("credit", 27_500));
    expect(pricesApi.set).toHaveBeenCalledWith(1, "credit", 27_500);
  });
});

describe("QtyBox simple mode (tablet)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(itemTermsApi.list).mockResolvedValue([]);
  });

  const cementWithTerms: Product = {
    ...cement,
    levels: { creditCents: 27_500, priceACents: 28_500, priceBCents: 0 },
  };

  it("hides Discount, Select Price and Price history until More options is tapped, and keeps values when closed", () => {
    render(<QtyBox product={cementWithTerms} date="2026-12-16" simple onAccept={() => {}} onCancel={() => {}} />);
    expect(screen.getByLabelText("Qty")).toBeTruthy();
    expect(screen.getByLabelText("Unit")).toBeTruthy();
    expect(screen.getByLabelText("Price")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Change the price" })).toBeTruthy();
    expect(screen.getByLabelText("Total")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Accept" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeTruthy();
    expect(screen.queryByLabelText("Discount")).toBeNull();
    expect(screen.queryByText("Select Price")).toBeNull();
    expect(screen.queryByRole("button", { name: /Price history/ })).toBeNull();

    const moreBtn = screen.getByRole("button", { name: /More options/ });
    expect(moreBtn.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(moreBtn);
    expect(moreBtn.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByLabelText("Discount")).toBeTruthy();
    expect(screen.getByText("Select Price")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Price history/ })).toBeTruthy();

    type("Discount", "5%");
    fireEvent.click(screen.getByRole("radio", { name: /Terms 30 Days/ }));
    fireEvent.click(moreBtn);
    expect(moreBtn.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByLabelText("Discount")).toBeNull();
    expect(moreBtn.textContent).toContain("Discount 5%");
    expect(moreBtn.textContent).toContain("Terms 30 Days");

    // Reopening keeps what was typed.
    fireEvent.click(moreBtn);
    expect((screen.getByLabelText("Discount") as HTMLInputElement).value).toBe("5%");
  });

  it("opens More options by itself when editing a line that already has a discount", () => {
    render(
      <QtyBox
        product={cement}
        date="2026-12-16"
        simple
        start={{ qty: 2, level: "retail", discount: { kind: "percent", value: 5 } }}
        onAccept={() => {}}
        onCancel={() => {}}
      />,
    );
    expect(screen.getByRole("button", { name: /More options/ }).getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByRole("button", { name: "Percent" }).getAttribute("aria-pressed")).toBe("true");
    expect((screen.getByLabelText("Discount") as HTMLInputElement).value).toBe("5");
  });

  it("tapping the pencil opens More options and focuses Price", () => {
    render(<QtyBox product={cement} date="2026-12-16" simple onAccept={() => {}} onCancel={() => {}} />);
    expect(screen.queryByText("Select Price")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Change the price" }));
    expect(screen.getByText("Select Price")).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByLabelText("Price"));
  });

  it("typing a new price opens More options and shows Reason for the new price", async () => {
    render(<QtyBox product={cement} date="2026-12-16" simple onAccept={() => {}} onCancel={() => {}} />);
    expect(screen.queryByLabelText(/Reason for the new price/)).toBeNull();
    type("Price", "250");
    expect(screen.getByLabelText(/Reason for the new price/)).toBeTruthy();

    // Closing More options and tapping Accept without a reason re-opens it with the error.
    fireEvent.click(screen.getByRole("button", { name: /More options/ }));
    expect(screen.queryByLabelText(/Reason for the new price/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Accept" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Say why the price was changed");
    expect(screen.getByLabelText(/Reason for the new price/)).toBeTruthy();
  });

  it("simple mode has − and + buttons for Qty right beside the input", () => {
    render(<QtyBox product={cement} date="2026-12-16" simple onAccept={() => {}} onCancel={() => {}} />);
    const less = screen.getByRole("button", { name: "One less" });
    const more = screen.getByRole("button", { name: "One more" });
    expect(less).toHaveProperty("disabled", true);
    fireEvent.click(more);
    fireEvent.click(more);
    expect((screen.getByLabelText("Qty") as HTMLInputElement).value).toBe("3");
    expect(less).toHaveProperty("disabled", false);
    fireEvent.click(less);
    expect((screen.getByLabelText("Qty") as HTMLInputElement).value).toBe("2");
  });
});
