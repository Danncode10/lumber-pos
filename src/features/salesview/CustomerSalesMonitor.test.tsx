import { describe, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import type { DateRange } from "../../lib/period";
import { CustomerSalesMonitor } from "./CustomerSalesMonitor";

type Shown = { topTabs?: ReactNode; range?: DateRange | undefined; onRangeChange?: (r: DateRange) => void };

/** Each tab's screen: shows the period it started on and can pick Yearly 2025. */
function Fake({ name, topTabs, range, onRangeChange }: Shown & { name: string }) {
  return (
    <div>
      {topTabs}
      <p>{`${name}: ${range ? `${range.pick.period} ${range.from}` : "default"}`}</p>
      <button type="button" onClick={() => onRangeChange?.({ pick: { period: "year", year: 2025, month: 0, day: 1 }, from: "2025-01-01", to: "2025-12-31", periodOn: true })}>
        Yearly 2025
      </button>
    </div>
  );
}

vi.mock("./ViewSalesEntryScreen", () => ({ ViewSalesEntryScreen: (p: Shown) => <Fake name="All Sales" {...p} /> }));
vi.mock("../views/ViewScreen", () => ({ ViewScreen: (p: Shown & { mode?: string }) => <Fake name={p.mode === "insights" ? "Insights" : "Item or Customer"} {...p} /> }));
vi.mock("../views/configs", () => ({ VIEWS: { salesPerItem: {}, historyCustomer: {} } }));

describe("CustomerSalesMonitor", () => {
  it("keeps the picked period when switching tabs", () => {
    render(<CustomerSalesMonitor store={null} onExit={() => {}} />);
    screen.getByText("All Sales: default");
    fireEvent.click(screen.getByRole("button", { name: "Yearly 2025" }));
    fireEvent.click(screen.getByRole("tab", { name: "By Item" }));
    screen.getByText("Item or Customer: year 2025-01-01");
    fireEvent.click(screen.getByRole("tab", { name: "Insights" }));
    screen.getByText("Insights: year 2025-01-01");
    fireEvent.click(screen.getByRole("tab", { name: "All Sales" }));
    screen.getByText("All Sales: year 2025-01-01");
  });
});
