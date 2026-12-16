import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { Pager, pageNumbers } from "./Pager";

describe("Pager (under every long list)", () => {
  it("shows the first, the last and the pages around this one", () => {
    expect(pageNumbers(1, 3)).toEqual([1, 2, 3]);
    expect(pageNumbers(1, 85)).toEqual([1, 2, 3, 4, 5, null, 85]);
    expect(pageNumbers(40, 85)).toEqual([1, null, 39, 40, 41, null, 85]);
    expect(pageNumbers(85, 85)).toEqual([1, null, 81, 82, 83, 84, 85]);
  });

  it("goes to a page by its number, or one back and one on", () => {
    const onPage = vi.fn();
    render(<Pager offset={50} limit={50} total={4210} onPage={onPage} label="Item pages" />);
    expect(screen.getByText("51–100 of 4,210")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Page 2" }).getAttribute("aria-current")).toBe("page");
    fireEvent.click(screen.getByRole("button", { name: "Page 85" }));
    fireEvent.click(screen.getByRole("button", { name: "Previous page" }));
    fireEvent.click(screen.getByRole("button", { name: "Next page" }));
    fireEvent.click(screen.getByRole("button", { name: "Page 2" }));
    expect(onPage.mock.calls).toEqual([[4200], [0], [100]]);
  });

  it("is off at the ends, and gone when one page holds everything", () => {
    const { rerender } = render(<Pager offset={100} limit={50} total={120} onPage={() => {}} label="Item pages" />);
    expect((screen.getByRole("button", { name: "Next page" }) as HTMLButtonElement).disabled).toBe(true);
    rerender(<Pager offset={0} limit={50} total={50} onPage={() => {}} label="Item pages" />);
    expect(screen.queryByRole("navigation")).toBeNull();
  });
});
