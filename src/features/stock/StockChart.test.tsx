import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { StockChart, twoLines } from "./StockChart";
import type { LedgerRow } from "../../lib/api";

// Made-up names (never real store data).
const row = (over: Partial<LedgerRow>): LedgerRow => ({
  atMs: new Date(2026, 11, 2).getTime(), reference: "T-1", party: "Sample Builders", priceCents: 25_000,
  qtyIn: 0, qtyOut: 2, balance: 8, agent: "", secNo: "", encoder: "", kind: "SALES", opening: false, ...over,
});

describe("StockChart", () => {
  it("names the customer, supplier or staff under the date, and pointing at a step tells the rest", () => {
    const { container } = render(
      <StockChart
        unit="pc"
        rows={[row({ opening: true, party: "", balance: 10 }), row({}), row({ party: "Stock counted by Ana", kind: "Count", reference: "Product Entry", qtyIn: 4, qtyOut: 0, balance: 12 })]}
      />,
    );
    expect(container.textContent).toContain("Sample Builders");
    expect(container.textContent).toContain("Stock counted by Ana");
    expect(screen.queryByRole("status")).toBeNull();
    const step = container.querySelectorAll(".chart__hit")[2]!;
    fireEvent.mouseEnter(step);
    const tip = screen.getByRole("status").textContent;
    for (const part of ["12/02/2026 · Count", "Stock counted by Ana", "Qty-in 4", "Avail Bal. 12 pc"]) expect(tip).toContain(part);
    fireEvent.mouseLeave(step);
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("a long name takes two lines at most", () => {
    expect(twoLines("", 10)).toEqual([]);
    expect(twoLines("SAMPLE STEEL AND CEMENT SUPPLY", 16)).toEqual(["SAMPLE STEEL AND", "CEMENT SUPPLY"]);
    expect(twoLines("ONE TWO THREE FOUR", 7)).toEqual(["ONE TWO", "THREE…"]);
    expect(twoLines("EXTRAORDINARILY", 8)).toEqual(["EXTRAOR…"]);
  });
});
