import { describe, expect, it } from "vitest";
import { dayRange, peso, qty, toCents } from "./format";

describe("format", () => {
  it("shows pesos", () => {
    expect(peso(123456)).toBe("₱1,234.56");
    expect(peso(0)).toBe("₱0.00");
  });

  it("reads what the cashier types", () => {
    expect(toCents("1,250.50")).toBe(125050);
    expect(toCents("₱500")).toBe(50000);
    expect(toCents("0.1")).toBe(10);
    expect(toCents("")).toBeNull();
    expect(toCents("12a")).toBeNull();
    expect(toCents("-5")).toBeNull();
  });

  it("shows quantities without trailing zeros", () => {
    expect(qty(2)).toBe("2");
    expect(qty(2.5)).toBe("2.5");
    expect(qty(1000)).toBe("1,000");
  });

  it("a day is 24 local hours", () => {
    const [start, end] = dayRange("2026-12-02");
    expect(new Date(start).getDate()).toBe(2);
    expect(new Date(end).getDate()).toBe(3);
  });
});
