import { describe, expect, it } from "vitest";
import {
  flattenRunSheet,
  groupRunSheet,
  removeRunSheetSection,
  saveRunSheetItem,
  sectionTimePosition,
} from "./run-sheet-sections";

const item = (id: string, section: boolean, time = "", date?: string) => ({
  id,
  section,
  time,
  date,
});

describe("run sheet sections", () => {
  it("groups sections and sorts items by time, keeping ties and legacy untimed items stable", () => {
    const groups = groupRunSheet([
      item("loose", false, "11:00"),
      item("section", true),
      item("untimed", false),
      item("late", false, "10:00"),
      item("early", false, "09:00"),
      item("tie", false, "10:00"),
      item("second", true),
    ]);
    expect(groups.map((group) => group.header?.id ?? null)).toEqual([null, "section", "second"]);
    expect(flattenRunSheet(groups).map((entry) => entry.id)).toEqual([
      "loose",
      "section",
      "early",
      "late",
      "tie",
      "untimed",
      "second",
    ]);
  });

  it("shows a cursor after the last started item on the section date, not before or on another date", () => {
    const [group] = groupRunSheet([
      item("section", true, "", "2026-12-12"),
      item("later", false, "10:00"),
      item("earlier", false, "09:00"),
      item("legacy", false),
    ]);
    expect(sectionTimePosition(group, new Date(2026, 11, 12, 8, 59))).toBeNull();
    expect(sectionTimePosition(group, new Date(2026, 11, 12, 9, 0))).toBe(1);
    expect(sectionTimePosition(group, new Date(2026, 11, 12, 23, 59))).toBe(2);
    expect(sectionTimePosition(group, new Date(2026, 11, 13, 9, 30))).toBeNull();
    expect(
      sectionTimePosition(
        { ...group, header: item("undated", true) },
        new Date(2026, 11, 12, 9, 30),
      ),
    ).toBeNull();
    expect(
      sectionTimePosition({ ...group, header: null }, new Date(2026, 11, 12, 9, 30)),
    ).toBeNull();
  });

  it("moves items between sections and deletes sections without losing or misassigning items", () => {
    const full = (id: string, section: boolean, time = "") => ({
      ...item(id, section, time),
      kind: "runSheetItem" as const,
      title: id,
      order: 0,
      durationMinutes: null,
      notes: "",
      location: "",
      responsible: "",
      url: "",
      entryId: null,
    });
    const a = full("a", true);
    const b = full("b", true);
    const early = full("early", false, "09:00");
    const late = full("late", false, "11:00");
    const original = [a, late, b, early];
    expect(saveRunSheetItem(original, late, "b")?.map((entry) => entry.id)).toEqual([
      "a",
      "b",
      "early",
      "late",
    ]);
    expect(removeRunSheetSection(original, "a", "b")?.map((entry) => entry.id)).toEqual([
      "b",
      "early",
      "late",
    ]);
    expect(removeRunSheetSection(original, "a", "")?.map((entry) => entry.id)).toEqual([
      "late",
      "b",
      "early",
    ]);
    expect(removeRunSheetSection(original, "a", null)?.map((entry) => entry.id)).toEqual([
      "b",
      "early",
    ]);
    expect(removeRunSheetSection(original, "a", "missing")).toBeNull();
  });
});
