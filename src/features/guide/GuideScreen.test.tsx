import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { GuideScreen } from "./GuideScreen";
import { chapters, chaptersFrom, pictureUrl } from "./guides";
import { parse, slug } from "./markdown";

const SAMPLE = `# Part 9: test chapter

**In short:**
- First point with **bold**.
- Second point.

**Contents**
1. [Do a thing](#1-do-a-thing)

---

## 1. Do a thing

**Steps**
1. Click **Save**.
2. Look at the picture.

   ![The thing](img/x.png)

3. Go to [the other part](#2-other-thing).

## 2. Other thing

Text with \`code\` and *a warning*.
`;

describe("guide markdown", () => {
  it("makes the same anchors as GitHub", () => {
    expect(slug(`7. "Same item?" when adding a new item`)).toBe("7-same-item-when-adding-a-new-item");
    expect(slug("1. See where an item's stock went")).toBe("1-see-where-an-items-stock-went");
  });

  it("keeps a picture indented under a step inside that step", () => {
    const blocks = parse(SAMPLE);
    const steps = blocks.filter((b) => b.kind === "list" && b.ordered)[1];
    expect(steps?.kind === "list" && steps.items.length).toBe(3);
    expect(steps?.kind === "list" && steps.items[1]?.some((b) => b.kind === "image" && b.src === "img/x.png")).toBe(true);
  });
});

describe("GuideScreen", () => {
  const fake = chaptersFrom({ "/docs/guide/part-9.md": SAMPLE, "/docs/guide/README.md": "# Index", "/docs/guide/TODO.md": "# Todo" });

  it("shows the chapter as cards, lists its sections, and hides README and TODO", () => {
    render(<GuideScreen chapters={fake} image={(src) => (src === "img/x.png" ? "/x.png" : undefined)} />);
    expect(screen.getByRole("heading", { level: 1, name: "Part 9: test chapter" })).toBeTruthy();
    const side = screen.getByRole("navigation", { name: "Guide contents" });
    expect(within(side).getAllByRole("button").map((b) => b.textContent)).toEqual(["Part 9: test chapter", "1. Do a thing", "2. Other thing"]);
    expect(screen.queryByText("Contents")).toBeNull();
    expect(screen.getByRole("img", { name: "The thing" }).getAttribute("src")).toBe("/x.png");
  });

  it("jumps to a section and shows a picture bigger when clicked", () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    render(<GuideScreen chapters={fake} image={() => "/x.png"} />);
    fireEvent.click(within(screen.getByRole("navigation", { name: "Guide contents" })).getByRole("button", { name: "2. Other thing" }));
    expect(scroll).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "The thing" }));
    expect(screen.getByRole("dialog", { name: "The thing" })).toBeTruthy();
  });

  it("says so when there is no guide yet", () => {
    render(<GuideScreen chapters={[]} />);
    expect(screen.getByText("No guide yet.")).toBeTruthy();
  });

  it("has every picture the real guide points to", () => {
    expect(chapters.length).toBeGreaterThan(0);
    const missing: string[] = [];
    const walk = (blocks: ReturnType<typeof parse>) =>
      blocks.forEach((b) => {
        if (b.kind === "image" && !pictureUrl(b.src)) missing.push(b.src);
        if (b.kind === "list") b.items.forEach(walk);
      });
    chapters.forEach((c) => walk(c.blocks));
    expect(missing).toEqual([]);
  });
});
