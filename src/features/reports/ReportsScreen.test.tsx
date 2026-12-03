import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { ReportsScreen } from "./ReportsScreen";
import { productsApi, reportsApi, salesApi, type Report, type Sale } from "../../lib/api";

vi.mock("../../lib/api", () => ({
  productsApi: { lowStock: vi.fn() },
  salesApi: { list: vi.fn(), get: vi.fn() },
  reportsApi: { get: vi.fn(), exportCsv: vi.fn() },
}));

const products = vi.mocked(productsApi);
const sales = vi.mocked(salesApi);
const reports = vi.mocked(reportsApi);

const totals = { subtotalCents: 53_000, discountCents: 0, totalCents: 53_000, vatableCents: 47_321, vatCents: 5_679, withVat: true };
const sale: Sale = {
  id: 7, receiptNo: "00000007", createdAt: new Date(2026, 11, 3, 9, 15).getTime(), customer: "Juan", totals,
  paymentMethod: "GCash", tenderedCents: 53_000, changeCents: 0, reference: "R1", itemCount: 1, items: [],
};

function report(count: number): Report {
  return {
    summary: { count, totalCents: count ? 53_000 : 0, vatCents: count ? 5_679 : 0, discountCents: 0, byMethod: count ? [{ method: "GCash", count, totalCents: 53_000 }] : [] },
    series: Array.from({ length: 24 }, (_, h) => ({ key: h, totalCents: h === 9 && count ? 53_000 : 0, count: h === 9 ? count : 0 })),
    topProducts: count ? [{ sku: "CEM-40", name: "Portland cement 40kg", unit: "sack", qty: 2, totalCents: 53_000 }] : [],
    byCategory: count ? [{ category: "Cement & Aggregates", totalCents: 53_000 }] : [],
  };
}

describe("ReportsScreen", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    products.lowStock.mockResolvedValue([]);
    sales.list.mockResolvedValue([sale]);
    reports.get.mockResolvedValue(report(1));
  });

  it("shows totals, charts and the day's transactions", async () => {
    render(<ReportsScreen store={null} />);
    expect(screen.getByRole("status").textContent).toContain("Loading");
    expect(await screen.findByText("Average sale")).toBeTruthy();
    expect(screen.getByRole("group", { name: "Sales by hour" })).toBeTruthy();
    expect(within(screen.getByRole("list", { name: "Best-selling products" })).getByText("Portland cement 40kg")).toBeTruthy();
    expect(screen.getByRole("row", { name: /Slip 00000007/ })).toBeTruthy();
    expect(reports.get.mock.calls[0]?.[0].period).toBe("day");
  });

  it("hovering or focusing a bar tells its exact amount", async () => {
    render(<ReportsScreen store={null} />);
    const bar = await screen.findByLabelText(/^9 AM – 10 AM: ₱530\.00, 1 sale$/);
    fireEvent.focus(bar);
    const tip = await screen.findByRole("status");
    expect(tip.textContent).toContain("₱530.00");
  });

  it("monthly and yearly reload the report for that period", async () => {
    render(<ReportsScreen store={null} />);
    await screen.findByText("Average sale");
    fireEvent.click(screen.getByRole("button", { name: "Monthly" }));
    await waitFor(() => expect(reports.get.mock.calls.at(-1)?.[0].period).toBe("month"));
    expect(screen.getByLabelText("Month")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Yearly" }));
    await waitFor(() => expect(reports.get.mock.calls.at(-1)?.[0].period).toBe("year"));
    expect(screen.queryByLabelText("Month")).toBeNull();
  });

  it("an empty period says so and has nothing to download", async () => {
    reports.get.mockResolvedValue(report(0));
    sales.list.mockResolvedValue([]);
    render(<ReportsScreen store={null} />);
    expect(await screen.findByText(/^No sales in/)).toBeTruthy();
    expect((screen.getByRole("button", { name: "Download sales CSV" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("a failed load can be retried", async () => {
    reports.get.mockRejectedValueOnce({ kind: "db", message: "Your data couldn't be read." });
    render(<ReportsScreen store={null} />);
    expect((await screen.findByRole("alert")).textContent).toContain("couldn't be read");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Average sale")).toBeTruthy();
  });

  it("download saves the CSV and says where", async () => {
    reports.exportCsv.mockResolvedValue("/Users/me/Downloads/sales-2026-12-03.csv");
    render(<ReportsScreen store={null} />);
    await screen.findByText("Average sale");
    fireEvent.click(screen.getByRole("button", { name: "Download sales CSV" }));
    expect(await screen.findByText("/Users/me/Downloads/sales-2026-12-03.csv")).toBeTruthy();
    expect(reports.exportCsv.mock.calls[0]?.[1]).toBe("sales");
    expect(reports.exportCsv.mock.calls[0]?.[2]).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("clicking a transaction opens its slip", async () => {
    sales.get.mockResolvedValue({ ...sale, items: [{ sku: "CEM-40", name: "Portland cement 40kg", unit: "sack", qty: 2, priceCents: 26_500, lineTotalCents: 53_000 }] });
    render(<ReportsScreen store={null} />);
    fireEvent.click(await screen.findByRole("row", { name: /Slip 00000007/ }));
    expect(await screen.findByRole("dialog", { name: "Sales slip #00000007" })).toBeTruthy();
    expect(screen.getByLabelText("Receipt 00000007")).toBeTruthy();
  });
});
