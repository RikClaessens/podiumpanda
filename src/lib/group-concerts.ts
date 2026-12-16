import { toIsoDate } from "../../shared/dates";

export function groupConcertsByDate<T extends { date: string }>(
  concerts: readonly T[],
  today = toIsoDate(new Date()),
) {
  const upcoming = concerts.filter((concert) => concert.date && concert.date >= today);
  const undated = concerts.filter((concert) => !concert.date);
  const past = concerts.filter((concert) => concert.date && concert.date < today);

  upcoming.sort((a, b) => a.date.localeCompare(b.date));
  past.sort((a, b) => b.date.localeCompare(a.date));
  return { upcoming, undated, past };
}
