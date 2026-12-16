import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { InvoiceDiscountBox, discountOff } from "./InvoiceDiscountBox";

function open(start?: Parameters<typeof InvoiceDiscountBox>[0]["start"]) {
  const onAccept = vi.fn();
  const onCancel = vi.fn();
  // ₱1,000.00 invoice of stock that cost ₱900.00.
  render(<InvoiceDiscountBox subtotalCents={100_000} costCents={90_000} start={start} onAccept={onAccept} onCancel={onCancel} />);
  return { onAccept, onCancel };
}

describe("InvoiceDiscountBox", () => {
  it("rounds a percent like the backend", () => {
    expect(discountOff(33_333, { kind: "percent", value: 5 })).toBe(1_667);
    expect(discountOff(10_000, { kind: "amount", value: 250 })).toBe(250);
    expect(discountOff(10_000, undefined)).toBe(0);
  });

  it("takes pesos off and shows the new TOTAL DUE", () => {
    const { onAccept } = open();
    fireEvent.change(screen.getByLabelText("Discount"), { target: { value: "50" } });
    expect(screen.getByLabelText("TOTAL DUE after discount").textContent).toContain("950.00");
    fireEvent.click(screen.getByRole("button", { name: "Accept" }));
    expect(onAccept).toHaveBeenCalledWith({ discount: { kind: "amount", value: 5_000 }, belowCostOk: false });
  });

  it("takes a percent off", () => {
    const { onAccept } = open();
    fireEvent.click(screen.getByRole("radio", { name: /percent/ }));
    fireEvent.change(screen.getByLabelText("Discount"), { target: { value: "5" } });
    expect(screen.getByLabelText("TOTAL DUE after discount").textContent).toContain("950.00");
    fireEvent.click(screen.getByRole("button", { name: "Accept" }));
    expect(onAccept).toHaveBeenCalledWith({ discount: { kind: "percent", value: 5 }, belowCostOk: false });
  });

  it("refuses a wrong percent or more than the invoice", () => {
    const { onAccept } = open();
    fireEvent.click(screen.getByRole("radio", { name: /percent/ }));
    fireEvent.change(screen.getByLabelText("Discount"), { target: { value: "150" } });
    fireEvent.click(screen.getByRole("button", { name: "Accept" }));
    expect(screen.getByRole("alert").textContent).toContain("1 to 100");
    fireEvent.click(screen.getByRole("radio", { name: /pesos/ }));
    fireEvent.change(screen.getByLabelText("Discount"), { target: { value: "1500" } });
    fireEvent.click(screen.getByRole("button", { name: "Accept" }));
    expect(screen.getByRole("alert").textContent).toContain("more than the invoice");
    expect(onAccept).not.toHaveBeenCalled();
  });

  it("below cost needs the tick", () => {
    const { onAccept } = open();
    fireEvent.change(screen.getByLabelText("Discount"), { target: { value: "150" } });
    fireEvent.click(screen.getByRole("button", { name: "Accept" }));
    expect(screen.getByRole("alert").textContent).toContain("below the Unit Price");
    expect(onAccept).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: "Accept" }));
    expect(onAccept).toHaveBeenCalledWith({ discount: { kind: "amount", value: 15_000 }, belowCostOk: true });
  });

  it("an empty box or No discount removes it", () => {
    const { onAccept } = open({ discount: { kind: "amount", value: 5_000 }, belowCostOk: false });
    expect((screen.getByLabelText("Discount") as HTMLInputElement).value).toBe("50.00");
    fireEvent.click(screen.getByRole("button", { name: "No discount" }));
    expect(onAccept).toHaveBeenLastCalledWith(undefined);
    fireEvent.change(screen.getByLabelText("Discount"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Accept" }));
    expect(onAccept).toHaveBeenLastCalledWith(undefined);
  });
});
