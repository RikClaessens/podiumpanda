import { describe, expect, it } from "vitest";
import { currentTimeLabel, currentTimePosition } from "./run-sheet-time";

describe("current time in a run sheet", () => {
  const date = "2026-11-29";
  const now = (hour: number, minute: number) => new Date(2026, 10, 29, hour, minute);
  const items = [
    { section: true, time: "" },
    { section: false, time: "09:00" },
    { section: false, time: "" },
    { section: true, time: "" },
    { section: false, time: "14:30" },
    { section: false, time: "18:00" },
  ];

  it("only appears on the concert's local calendar date", () => {
    expect(currentTimePosition(date, items, new Date(2026, 10, 28, 23, 59))).toBeNull();
    expect(currentTimePosition(date, items, new Date(2026, 10, 30, 0, 0))).toBeNull();
    expect(currentTimePosition("", items, now(12, 0))).toBeNull();
  });
  it("places the marker before the next timed entry and its section heading", () => {
    expect(currentTimePosition(date, items, now(8, 59))).toBe(0);
    expect(currentTimePosition(date, items, now(9, 0))).toBe(3);
    expect(currentTimePosition(date, items, now(14, 30))).toBe(5);
    expect(currentTimePosition(date, items, now(23, 0))).toBe(items.length);
  });
  it("treats a late-night return as next-day activity", () => {
    const overnight = [
      { section: false, time: "22:15" },
      { section: false, time: "23:45" },
      { section: false, time: "00:15" },
    ];
    expect(currentTimePosition(date, overnight, now(23, 50))).toBe(2);
    expect(currentTimePosition(date, overnight, now(0, 5))).toBe(0);
  });
  it("still shows the time when there are no scheduled times", () => {
    expect(currentTimePosition(date, [{ section: false, time: "" }], now(9, 5))).toBe(0);
    expect(currentTimePosition(date, [], now(9, 5))).toBe(0);
    expect(currentTimeLabel(now(9, 5))).toBe("09:05");
  });
});
