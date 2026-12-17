import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { GuideScreen } from "./GuideScreen";
import { chapters, chaptersFrom, pictureUrl } from "./guides";
import { parse, slug } from "./markdown";
import { webGuideHtml } from "./webGuide";
import { guideApi } from "../../lib/api";

vi.mock("../../lib/api", () => ({ guideApi: { openInWeb: vi.fn() } }));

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
    expect(within(side).getAllByRole("button").map((b) => b.textContent)).toEqual(["Open in web", "Part 9: test chapter", "1. Do a thing", "2. Other thing"]);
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

  it("a lesson is done step by step: You should see, Mark as done, kept for the next time", () => {
    localStorage.clear();
    const lesson = chaptersFrom({ "/docs/guide/lesson-09-test.md": "# Lesson 9: test\n\nHello.\n\n## 1. Do a thing\n\n1. Click.\n\n**You should see:** a box.\n\n## 2. Another\n\nText." });
    const first = render(<GuideScreen chapters={lesson} />);
    expect(screen.getByText("You should see:").closest("p")?.className).toBe("guide__see");
    expect(screen.getByText("0 of 2 done")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: /mark as done/ }).length).toBe(2);
    fireEvent.click(screen.getByRole("button", { name: "1. Do a thing: mark as done" }));
    expect(screen.getByText("1 of 2 done")).toBeTruthy();
    first.unmount();
    render(<GuideScreen chapters={lesson} />);
    expect(screen.getByText("1 of 2 done")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "2. Another: mark as done" }));
    expect(screen.getByText("Lesson finished")).toBeTruthy();
  });

  it("steps go on counting after a picture, like its red numbers", () => {
    const lesson = chaptersFrom({ "/docs/guide/lesson-09-test.md": "# Lesson 9: test\n\n## 1. Do a thing\n\n1. One.\n2. Two.\n\n![Pic](img/x.png)\n\n3. Three." });
    render(<GuideScreen chapters={lesson} image={() => "/x.png"} />);
    const list = screen.getByText("Three.").closest("ol")!;
    expect(list.start).toBe(3);
    expect(list.style.counterReset).toBe("step 2");
  });

  it("Open in web sends every lesson as one page; a problem is shown with Try again", async () => {
    vi.mocked(guideApi.openInWeb).mockRejectedValueOnce({ kind: "invalid", message: "Couldn't open the web browser. Read the guide here instead." });
    vi.mocked(guideApi.openInWeb).mockResolvedValue(undefined);
    const two = chaptersFrom({ "/docs/guide/lesson-08-a.md": "# Lesson 8: a\n\n## 1. First\n\nText.", "/docs/guide/lesson-09-b.md": "# Lesson 9: b\n\n## 1. First\n\nText." });
    render(<GuideScreen chapters={two} />);
    fireEvent.click(screen.getByRole("button", { name: "Open in web" }));
    expect(await screen.findByText(/Couldn't open the web browser/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Try again/ }));
    await screen.findByRole("button", { name: "Open in web" });
    expect(guideApi.openInWeb).toHaveBeenCalledTimes(2);
    const html = await webGuideHtml(two);
    expect(html).toContain('href="#lesson-09-b.md-1-first"');
    expect(html).toContain('id="lesson-09-b.md-1-first"');
    expect(html).not.toContain("<button");
  });

  it("a chapter that isn't a lesson has nothing to mark", () => {
    render(<GuideScreen chapters={fake} image={() => "/x.png"} />);
    expect(screen.queryByRole("button", { name: /mark as done/ })).toBeNull();
  });

  it("says so when there is no guide yet", () => {
    render(<GuideScreen chapters={[]} />);
    expect(screen.getByText("No guide yet.")).toBeTruthy();
  });

  it("keeps notes for explaining the app to the owner out of the guide (the store reads it)", () => {
    expect(chapters.flatMap((c) => c.sections.map((s) => s.text)).filter((t) => /for the owner|how to explain/i.test(t))).toEqual([]);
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
