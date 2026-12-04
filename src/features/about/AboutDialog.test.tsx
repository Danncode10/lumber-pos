import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { AboutDialog } from "./AboutDialog";

describe("AboutDialog", () => {
  it("names the software developer under the version", () => {
    render(<AboutDialog info={{ name: "Lumber POS", version: "1.0.0", logDir: "/tmp/logs" } as never} status={{ kind: "idle" } as never} onCheck={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByText("Version 1.0.0")).toBeTruthy();
    expect(screen.getByText(/Software Developer:/).textContent).toBe("Software Developer: Lester Dann Lopez");
  });
});
