import { describe, expect, it } from "vitest";
import { groupConcertsByDate } from "./group-concerts";

describe("group concert dates", () => {
  it("groups today with upcoming dates, sorts both directions, and keeps undated concerts separate", () => {
    const concerts = [
      { id: "past-old", date: "2025-01-01" },
      { id: "future-later", date: "2027-01-01" },
      { id: "undated", date: "" },
      { id: "past-recent", date: "2026-12-15" },
      { id: "today", date: "2026-12-16" },
      { id: "future-soon", date: "2026-12-17" },
      { id: "same-day", date: "2026-12-16" },
    ];
    const original = [...concerts];
    const result = groupConcertsByDate(concerts, "2026-12-16");
    expect(result.upcoming.map((concert) => concert.id)).toEqual([
      "today",
      "same-day",
      "future-soon",
      "future-later",
    ]);
    expect(result.undated.map((concert) => concert.id)).toEqual(["undated"]);
    expect(result.past.map((concert) => concert.id)).toEqual(["past-recent", "past-old"]);
    expect(concerts).toEqual(original);
  });
});
