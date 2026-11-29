import { toIsoDate } from "../../shared/dates";
import type { OfKind } from "../../shared/model";

type TimedItem = Pick<OfKind<"runSheetItem">, "time" | "section">;

export function currentTimePosition(date: string, items: TimedItem[], now: Date): number | null {
  if (!date || date !== toIsoDate(now)) return null;
  const currentMinutes = now.getHours() * 60 + now.getMinutes();
  let previous: number | null = null;
  let dayOffset = 0;
  for (let index = 0; index < items.length; index++) {
    const time = items[index].time;
    if (!time) continue;
    const [hours, minutes] = time.split(":").map(Number);
    const itemMinutes = hours * 60 + minutes;
    if (previous !== null && previous >= 18 * 60 && itemMinutes <= 6 * 60) dayOffset += 1440;
    previous = itemMinutes;
    if (itemMinutes + dayOffset > currentMinutes) {
      while (index > 0 && items[index - 1].section && !items[index - 1].time) index--;
      return index;
    }
  }
  return items.some((item) => item.time) ? items.length : 0;
}

export function currentTimeLabel(now: Date) {
  return `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
}
