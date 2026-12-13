import type { OfKind } from "../../shared/model";
import { toIsoDate } from "../../shared/dates";

type SectionItem = Pick<OfKind<"runSheetItem">, "id" | "section" | "time" | "date">;

export type RunSheetSection<T extends SectionItem> = {
  header: T | null;
  items: T[];
};

export function groupRunSheet<T extends SectionItem>(items: T[]): RunSheetSection<T>[] {
  const sections: RunSheetSection<T>[] = [];
  for (const item of items) {
    if (item.section) sections.push({ header: item, items: [] });
    else {
      if (!sections.length) sections.push({ header: null, items: [] });
      sections[sections.length - 1].items.push(item);
    }
  }
  for (const section of sections) {
    section.items.sort((a, b) => {
      if (!a.time) return b.time ? 1 : 0;
      if (!b.time) return -1;
      return a.time.localeCompare(b.time);
    });
  }
  return sections;
}

export function flattenRunSheet<T extends SectionItem>(sections: RunSheetSection<T>[]): T[] {
  return sections.flatMap(({ header, items }) => (header ? [header, ...items] : items));
}

function orderedItems(sections: RunSheetSection<OfKind<"runSheetItem">>[]) {
  return flattenRunSheet(groupRunSheet(flattenRunSheet(sections))).map((item, order) => ({
    ...item,
    order,
  }));
}

export function saveRunSheetItem(
  items: OfKind<"runSheetItem">[],
  item: OfKind<"runSheetItem">,
  sectionId: string,
) {
  const sections = groupRunSheet(items);
  if (item.section) {
    const section = sections.find(({ header }) => header?.id === item.id);
    if (section) section.header = item;
    else sections.push({ header: item, items: [] });
  } else {
    for (const section of sections)
      section.items = section.items.filter((entry) => entry.id !== item.id);
    let section = sections.find(({ header }) => (header?.id ?? "") === sectionId);
    if (!section && !sectionId) {
      section = { header: null, items: [] };
      sections.unshift(section);
    }
    if (!section) return null;
    section.items.push(item);
  }
  return orderedItems(sections);
}

export function removeRunSheetSection(
  items: OfKind<"runSheetItem">[],
  sectionId: string,
  destination: string | null,
) {
  const sections = groupRunSheet(items);
  const index = sections.findIndex(({ header }) => header?.id === sectionId);
  if (index < 0) return null;
  const removed = sections.splice(index, 1)[0];
  if (destination !== null) {
    let target = sections.find(({ header }) => (header?.id ?? "") === destination);
    if (!target && !destination) {
      target = { header: null, items: [] };
      sections.unshift(target);
    }
    if (!target) return null;
    target.items.push(...removed.items);
  }
  return orderedItems(sections);
}

export function sectionTimePosition<T extends SectionItem>(
  section: RunSheetSection<T>,
  now: Date,
): number | null {
  if (!section.header?.date || section.header.date !== toIsoDate(now)) return null;
  const time = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  let position: number | null = null;
  section.items.forEach((item, index) => {
    if (item.time && item.time <= time) position = index + 1;
  });
  return position;
}
