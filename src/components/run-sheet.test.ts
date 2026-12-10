import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { RunSheetView } from "../../shared/model";
import { RunSheetTimeline } from "./run-sheet";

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

describe("run sheet section spacing", () => {
  it("adds space before subsequent sections, but not the first", () => {
    const markup = renderToStaticMarkup(createElement(RunSheetTimeline, { view }));
    expect(markup).toMatch(/<section class="bg-muted\/50 px-3 py-2 ">.*?First section/);
    expect(markup).toMatch(/<section class="bg-muted\/50 px-3 py-2 mt-4">.*?Second section/);
  });

  it("keeps the current-time marker with the next section and preserves spacing in print", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 12, 10, 30));
    const markup = renderToStaticMarkup(
      createElement(RunSheetTimeline, { view: { ...view, date: "2026-12-12" } }),
    );
    expect(markup).toMatch(
      /print:hidden mt-4".*?10:30.*?<section class="bg-muted\/50 px-3 py-2 print:mt-4">.*?Second section/,
    );
  });
});
