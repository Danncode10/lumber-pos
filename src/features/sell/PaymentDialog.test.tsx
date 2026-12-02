import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { PaymentDialog, quickCash } from "./PaymentDialog";

describe("quickCash", () => {
  it("offers exact and rounded-up amounts", () => {
    expect(quickCash(74_250)).toEqual([74_250, 80_000, 100_000]);
    expect(quickCash(50_000)).toEqual([50_000, 100_000]);
  });
});

describe("PaymentDialog", () => {
  it("shows change and pays with cash", async () => {
    const onPay = vi.fn().mockResolvedValue(undefined);
    render(<PaymentDialog totalCents={74_250} onCancel={() => {}} onPay={onPay} />);

    const complete = screen.getByRole("button", { name: "Complete sale" });
    expect((complete as HTMLButtonElement).disabled).toBe(true);

    fireEvent.change(screen.getByLabelText("Cash received"), { target: { value: "1000" } });
    expect(screen.getByRole("status").textContent).toBe("Change ₱257.50");
    fireEvent.click(complete);
    await waitFor(() => expect(onPay).toHaveBeenCalledWith({ method: "Cash", tenderedCents: 100_000, reference: "" }));
  });

  it("warns when cash is short", () => {
    render(<PaymentDialog totalCents={74_250} onCancel={() => {}} onPay={vi.fn()} />);
    fireEvent.change(screen.getByLabelText("Cash received"), { target: { value: "500" } });
    expect(screen.getByRole("status").textContent).toBe("Short by ₱242.50");
    expect((screen.getByRole("button", { name: "Complete sale" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("GCash needs a reference number and is exact", async () => {
    const onPay = vi.fn().mockResolvedValue(undefined);
    render(<PaymentDialog totalCents={74_250} onCancel={() => {}} onPay={onPay} />);
    fireEvent.click(screen.getByRole("radio", { name: "GCash" }));
    const complete = screen.getByRole("button", { name: "Complete sale" });
    expect((complete as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Reference number"), { target: { value: "1029384756" } });
    fireEvent.click(complete);
    await waitFor(() =>
      expect(onPay).toHaveBeenCalledWith({ method: "GCash", tenderedCents: 74_250, reference: "1029384756" }),
    );
  });

  it("keeps the dialog open and shows why when the sale is refused", async () => {
    const onPay = vi.fn().mockRejectedValue({ kind: "invalid", message: "Only 3 sack of Cement left." });
    render(<PaymentDialog totalCents={1_000} onCancel={() => {}} onPay={onPay} />);
    fireEvent.click(screen.getByRole("button", { name: "Exact" }));
    fireEvent.click(screen.getByRole("button", { name: "Complete sale" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Only 3 sack");
    expect(screen.getByRole("button", { name: "Complete sale" })).toBeTruthy();
  });
});
