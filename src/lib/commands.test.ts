import { describe, expect, it } from "vitest";
import api from "./api.ts?raw";
import lib from "../../src-tauri/src/lib.rs?raw";

// Screen tests mock the API, so they can't see a Rust command that was written but never registered.
describe("every command the screens call", () => {
  it("is registered in the Rust invoke handler (src-tauri/src/lib.rs)", () => {
    const called = [...api.matchAll(/call<[^(]*?>\(\s*"([a-z0-9_]+)"/g)].map((m) => m[1]!);
    expect(called.length).toBeGreaterThan(50);
    const handler = lib.slice(lib.indexOf("generate_handler!"));
    const registered = new Set([...handler.matchAll(/commands::\w+::(\w+)/g)].map((m) => m[1]));
    expect(called.filter((c) => !registered.has(c))).toEqual([]);
  });
});
