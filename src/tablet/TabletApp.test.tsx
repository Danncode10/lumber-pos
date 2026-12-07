import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { TabletApp } from "./TabletApp";

// Made-up store data (never real store data).
const me = { user: { id: 2, username: "ana", staffName: "Sample Ana", level: "cashier" }, storeName: "Sample Store" };
const coupling = { id: 1, sku: "PLU-1", name: "TEST COUPLING 1", unit: "pc", priceCents: 2_500, stock: 10, stockCounted: true, active: true };
const quote = {
  lines: [{ productId: 1, sku: "PLU-1", name: "TEST COUPLING 1", unit: "pc", qty: 2, priceCents: 2_500, listPriceCents: 2_500, discountCents: 0, lineTotalCents: 5_000 }],
  totals: { subtotalCents: 5_000, totalCents: 5_000 },
};

type Route = (body: unknown) => { status: number; json?: unknown };
let routes: Record<string, Route>;
const calls: { path: string; body: unknown }[] = [];

beforeEach(() => {
  calls.length = 0;
  routes = {
    "GET /api/me": () => ({ status: 401, json: { kind: "logged_off", message: "Log on first." } }),
    "POST /api/logon": (b) => ((b as { password: string }).password === "1234" ? { status: 200, json: me } : { status: 400, json: { kind: "invalid", message: "Wrong Username or Password." } }),
    "GET /api/products": () => ({ status: 200, json: { items: [coupling], total: 1 } }),
    "POST /api/quote": () => ({ status: 200, json: quote }),
    "POST /api/checkout": () => ({ status: 200, json: { invRef: "T-501", totals: { totalCents: 5_000 } } }),
  };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: { method?: string; body?: string }) => {
      const path = url.split("?")[0]!;
      const body = init?.body ? JSON.parse(init.body) : undefined;
      calls.push({ path, body });
      const r = routes[`${init?.method ?? "GET"} ${path}`]?.(body) ?? { status: 404, json: { kind: "not_found", message: "?" } };
      return { ok: r.status < 300, status: r.status, json: async () => r.json };
    }),
  );
});
afterEach(() => vi.unstubAllGlobals());

describe("cashier tablet (8.2)", () => {
  it("logs on, adds an item twice, and saves the invoice on the PC", async () => {
    render(<TabletApp />);
    fireEvent.change(await screen.findByLabelText("Username"), { target: { value: "ana" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "nope" } });
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    expect(await screen.findByText("Wrong Username or Password.")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "1234" } });
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    const item = await screen.findByRole("button", { name: /TEST COUPLING 1/ });
    fireEvent.click(item);
    fireEvent.click(item);
    expect(await screen.findByLabelText("TOTAL DUE")).toBeTruthy();
    await vi.waitFor(() => expect(screen.getByLabelText("TOTAL DUE").textContent).toBe("₱50.00"));
    fireEvent.change(screen.getByLabelText("INV REF NO"), { target: { value: "T-501" } });
    fireEvent.click(screen.getByRole("button", { name: "SAVE" }));
    fireEvent.click(within(screen.getByRole("dialog", { name: "Billing" })).getByRole("button", { name: "Yes" }));
    expect(await screen.findByText("Saved INV REF NO T-501 · ₱50.00")).toBeTruthy();
    const saved = calls.find((c) => c.path === "/api/checkout")!.body as { lines: unknown; invoice: { invRef: string; invType: string } };
    expect(saved.lines).toEqual([{ productId: 1, qty: 2 }]);
    expect(saved.invoice).toMatchObject({ invRef: "T-501", invType: "CASH" });
  });

  it("CHARGE needs the customer and terms before SAVE", async () => {
    routes["GET /api/me"] = () => ({ status: 200, json: me });
    render(<TabletApp />);
    fireEvent.click(await screen.findByRole("button", { name: /TEST COUPLING 1/ }));
    fireEvent.change(screen.getByLabelText("INV REF NO"), { target: { value: "T-502" } });
    fireEvent.click(screen.getByRole("radio", { name: "CHARGE" }));
    expect(screen.getByText("A CHARGE invoice needs the CUSTOMER.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "SAVE" })).toHaveProperty("disabled", true);
  });
});
