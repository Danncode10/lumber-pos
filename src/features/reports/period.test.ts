import { describe, expect, it } from "vitest";
import { bucketName, periodLabel, shift, toRange, todayPick, isFuture } from "./period";

describe("report periods", () => {
  it("covers the local day, month and year", () => {
    const day = toRange({ period: "day", year: 2026, month: 11, day: 3 });
    expect(day.toMs - day.fromMs).toBe(86_400_000);
    expect(new Date(day.fromMs).getHours()).toBe(0);
    const month = toRange({ period: "month", year: 2026, month: 1, day: 1 });
    expect(new Date(month.fromMs).getDate()).toBe(1);
    expect(new Date(month.toMs).getMonth()).toBe(2);
    const year = toRange({ period: "year", year: 2026, month: 5, day: 9 });
    expect(new Date(year.fromMs).getMonth()).toBe(0);
    expect(new Date(year.toMs).getFullYear()).toBe(2027);
    expect(day.tzOffsetMin).toBe(-new Date(day.fromMs).getTimezoneOffset());
  });

  it("labels are safe file name parts", () => {
    expect(periodLabel({ period: "day", year: 2026, month: 0, day: 5 })).toBe("2026-01-05");
    expect(periodLabel({ period: "month", year: 2026, month: 11, day: 5 })).toBe("2026-12");
    expect(periodLabel({ period: "year", year: 2026, month: 11, day: 5 })).toBe("2026");
  });

  it("previous and next cross month and year ends", () => {
    expect(shift({ period: "day", year: 2026, month: 11, day: 31 }, 1)).toMatchObject({ year: 2027, month: 0, day: 1 });
    expect(shift({ period: "month", year: 2026, month: 0, day: 31 }, -1)).toMatchObject({ year: 2025, month: 11 });
    // Jan 31 → Feb keeps a real day.
    expect(shift({ period: "month", year: 2026, month: 0, day: 31 }, 1)).toMatchObject({ month: 1, day: 28 });
    expect(shift({ period: "year", year: 2026, month: 0, day: 1 }, 1).year).toBe(2027);
  });

  it("bucket names", () => {
    expect(bucketName("day", 0)).toBe("12 AM");
    expect(bucketName("day", 13)).toBe("1 PM");
    expect(bucketName("year", 3)).toBe("Mar");
    expect(bucketName("month", 15)).toBe("15");
  });

  it("knows future periods", () => {
    const now = new Date(2026, 11, 3, 14);
    expect(isFuture(todayPick("day", now), now)).toBe(false);
    expect(isFuture({ period: "month", year: 2027, month: 0, day: 1 }, now)).toBe(true);
  });
});
