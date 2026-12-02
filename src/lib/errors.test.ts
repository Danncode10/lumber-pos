import { describe, expect, it, vi } from "vitest";
import { toAppError } from "./errors";

describe("toAppError", () => {
  it("keeps errors that come from Rust", () => {
    expect(toAppError({ kind: "invalid", message: "Type a task first." })).toEqual({
      kind: "invalid",
      message: "Type a task first.",
    });
  });

  it("hides raw strings and unknown shapes", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    for (const raw of ["sqlite: disk I/O at /Users/x", new Error("boom"), { kind: "weird", message: "x" }]) {
      expect(toAppError(raw).kind).toBe("internal");
      expect(toAppError(raw).message).not.toContain("/Users");
    }
  });
});
