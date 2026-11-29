import { z } from "zod";
import {
  ofKind,
  orderedRunSheetItems,
  snapshotSchema,
  type Edit,
  type Snapshot,
} from "../../shared/model";

export const STANDALONE_RUN_SHEET_STORAGE_KEY = "podiumpanda.run-sheet.draft.v1";

export function createStandaloneRunSheet(): Snapshot {
  return {
    concert: {
      id: crypto.randomUUID(),
      title: "My run sheet",
      date: "",
      notes: "",
      defaultFloorplanId: null,
      revision: 0,
      updatedAt: new Date().toISOString(),
    },
    entities: [],
  };
}

export function parseStandaloneRunSheet(value: unknown): Snapshot {
  const parsed = z.object({ snapshot: snapshotSchema }).safeParse(value);
  if (!parsed.success) throw new Error("The saved run sheet draft is unreadable.");
  return parsed.data.snapshot;
}

export function runSheetFromConcert(source: Snapshot): Snapshot {
  const draft = createStandaloneRunSheet();
  return {
    ...draft,
    concert: { ...draft.concert, date: source.concert.date },
    entities: [
      ...ofKind(source, "entry").map((entry) => ({ ...entry, floorplanId: null })),
      ...orderedRunSheetItems(source),
    ],
  };
}

export function runSheetForConcert(
  source: Snapshot,
  destination: Snapshot,
): {
  edit: Edit;
  unlinked: number;
} {
  const pieces = new Set(ofKind(destination, "entry").map((entry) => entry.id));
  const sourceItems = orderedRunSheetItems(source);
  const existing = orderedRunSheetItems(destination);
  const existingIds = new Set(existing.map((item) => item.id));
  const retained = new Set(
    sourceItems.filter((item) => existingIds.has(item.id)).map((item) => item.id),
  );
  const availableIds = existing.filter((item) => !retained.has(item.id)).map((item) => item.id);
  let unlinked = 0;
  const items = sourceItems.map((item) => {
    const id = retained.has(item.id) ? item.id : (availableIds.shift() ?? crypto.randomUUID());
    if (item.entryId && !pieces.has(item.entryId)) {
      unlinked++;
      return { ...item, id, entryId: null };
    }
    return { ...item, id };
  });
  return { edit: { type: "replaceRunSheet", items }, unlinked };
}
