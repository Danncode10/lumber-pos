import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { AboutDialog } from "./AboutDialog";

describe("AboutDialog", () => {
  it("names the software developer under the version", () => {
    render(<AboutDialog info={{ name: "Lumber POS", version: "1.0.0", logDir: "/tmp/logs" } as never} status={{ kind: "idle" } as never} onCheck={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByText("Version 1.0.0")).toBeTruthy();
    expect(screen.getByText(/Software Developer:/).textContent).toBe("Software Developer: Lester Dann Lopez");
    expect(screen.getByLabelText("Feature requests").textContent).toBe(
      "You can suggest new features from December 18, 2026 up to June 18, 2027. After that, you can still keep and use the software, but adding new features is no longer available.",
    );
  });
});
