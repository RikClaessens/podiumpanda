import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { RunSheetView } from "../../shared/model";
import { RunSheetPageContent, RunSheetTimeline } from "./run-sheet";

const item = (id: string, title: string, section: boolean, time = "") => ({
  kind: "runSheetItem" as const,
  id,
  title,
  section,
  order: 0,
  time,
  durationMinutes: null,
  notes: "",
  location: "",
  responsible: "",
  url: "",
  entryId: null,
  pieceTitle: null,
});

const view: RunSheetView = {
  title: "Concert",
  date: "",
  items: [
    item("first", "First section", true),
    item("one", "First item", false, "10:00"),
    item("second", "Second section", true),
    item("two", "Second item", false, "11:00"),
  ],
};

afterEach(() => vi.useRealTimers());

describe("run sheet section cards", () => {
  it("groups each section and its items in a separate card", () => {
    const markup = renderToStaticMarkup(createElement(RunSheetTimeline, { view }));
    const cards = markup.split('<div class="divide-y overflow-hidden rounded-lg border">');
    expect(cards).toHaveLength(3);
    expect(cards[1]).toContain("First section");
    expect(cards[1]).toContain("First item");
    expect(cards[1]).not.toContain("Second section");
    expect(cards[2]).toContain("Second section");
    expect(cards[2]).toContain("Second item");
    expect(markup).toContain('class="text-lg font-bold leading-6 break-words"');
  });

  it("shows a cursor in each overlapping dated section after its last started item", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 12, 10, 30));
    const markup = renderToStaticMarkup(
      createElement(RunSheetTimeline, {
        view: {
          ...view,
          items: [
            { ...view.items[0], date: "2026-12-12" },
            view.items[1],
            { ...view.items[2], date: "2026-12-12" },
            item("three", "Earlier item", false, "09:30"),
            view.items[3],
          ],
        },
      }),
    );
    const cards = markup.split('<div class="divide-y overflow-hidden rounded-lg border">');
    expect(cards[1]).toMatch(/First item.*?10:30/);
    expect(cards[2]).toMatch(/Earlier item.*?10:30.*?Second item/);
    expect(markup).toContain('<time dateTime="2026-12-12">12-12-2026</time>');
  });

  it("left-aligns section titles and retains section times", () => {
    const markup = renderToStaticMarkup(
      createElement(RunSheetTimeline, {
        view: { ...view, items: [item("timed", "Timed section", true, "09:00")] },
      }),
    );
    expect(markup).toContain(
      '<section class="bg-muted/50 px-3 py-3"><h2 class="text-lg font-bold leading-6 break-words">Timed section</h2>',
    );
    expect(markup).toContain('<time dateTime="09:00">09:00</time>');
  });

  it("uses the same section cards on the read-only page", () => {
    const markup = renderToStaticMarkup(createElement(RunSheetPageContent, { view }));
    const cards = markup.split('<div class="divide-y overflow-hidden rounded-lg border">');
    expect(cards).toHaveLength(3);
    expect(cards[1]).toContain("First section");
    expect(cards[1]).toContain("First item");
    expect(cards[2]).toContain("Second section");
    expect(cards[2]).toContain("Second item");
    expect(markup).toContain(
      '<section class="bg-muted/50 px-3 py-3"><h2 class="text-lg font-bold leading-6 break-words">',
    );
  });

  it("shows helping hands targets and names on the read-only run sheet", () => {
    const markup = renderToStaticMarkup(
      createElement(RunSheetPageContent, {
        view: {
          ...view,
          items: [
            {
              ...view.items[1],
              helpRoles: [{ id: "role", name: "Scanner", needed: 1, volunteers: ["Sam", "Alex"] }],
            },
          ],
        },
      }),
    );
    expect(markup).toContain("Scanner");
    expect(markup).toContain("2 van 1");
    expect(markup).toContain("Sam, Alex");
  });

  it("keeps items before the first section together in their own card", () => {
    const markup = renderToStaticMarkup(
      createElement(RunSheetTimeline, {
        view: { ...view, items: [item("intro", "Introduction", false), ...view.items] },
      }),
    );
    const cards = markup.split('<div class="divide-y overflow-hidden rounded-lg border">');
    expect(cards).toHaveLength(4);
    expect(cards[1]).toContain("Introduction");
    expect(cards[1]).not.toContain("First section");
    expect(cards[2]).toContain("First section");
  });
});
