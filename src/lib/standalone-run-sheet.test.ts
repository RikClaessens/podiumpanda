import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { applyCommand, commandSchema, ofKind, orderedRunSheetItems } from "../../shared/model";
import { fixture } from "../../shared/test-fixtures";
import {
  parseStandaloneRunSheet,
  runSheetForConcert,
  runSheetFromConcert,
} from "./standalone-run-sheet";

describe("standalone run sheets", () => {
  it("loads an independent draft with usable setlist references and no private concert data", () => {
    const source = fixture();
    source.concert.date = "2026-11-29";
    const piece = ofKind(source, "entry")[0];
    source.entities.push({
      kind: "runSheetItem",
      id: randomUUID(),
      title: "Opening",
      section: false,
      order: 0,
      time: "20:00",
      durationMinutes: 5,
      notes: "",
      location: "",
      responsible: "",
      url: "",
      entryId: piece.id,
    });
    const draft = runSheetFromConcert(source);
    expect(draft.concert.date).toBe("2026-11-29");
    expect(draft.entities.map((entity) => entity.kind)).toEqual(["entry", "runSheetItem"]);
    expect(ofKind(draft, "entry")[0].floorplanId).toBeNull();
    expect(orderedRunSheetItems(draft)[0].entryId).toBe(piece.id);
    expect(parseStandaloneRunSheet({ snapshot: draft })).toEqual(draft);
    expect(() => parseStandaloneRunSheet({ snapshot: {} })).toThrow("unreadable");
  });

  it("replaces a concert atomically and drops only piece references absent from the destination", () => {
    const source = fixture();
    const destination = fixture();
    const sourcePiece = ofKind(source, "entry")[0];
    source.entities.push({
      kind: "runSheetItem",
      id: randomUUID(),
      title: "Opening",
      section: false,
      order: 0,
      time: "",
      durationMinutes: null,
      notes: "",
      location: "",
      responsible: "",
      url: "",
      entryId: sourcePiece.id,
    });
    const draft = runSheetFromConcert(source);
    const copy = runSheetForConcert(draft, destination);
    expect(copy.unlinked).toBe(1);
    const next = applyCommand(
      destination,
      commandSchema.parse({ ...copy.edit, expectedRevision: 0 }),
    );
    expect(orderedRunSheetItems(next)[0]).toMatchObject({ title: "Opening", entryId: null });
    expect(orderedRunSheetItems(draft)[0].entryId).toBe(sourcePiece.id);
    expect(runSheetForConcert(draft, source).unlinked).toBe(0);
    expect(() =>
      applyCommand(destination, commandSchema.parse({ ...copy.edit, expectedRevision: 1 })),
    ).toThrow("changed");
  });

  it("reuses destination item IDs while keeping existing matches reserved", () => {
    const source = fixture();
    const destination = fixture();
    const base = {
      kind: "runSheetItem" as const,
      title: "Item",
      section: false,
      order: 0,
      time: "",
      durationMinutes: null,
      notes: "",
      location: "",
      responsible: "",
      url: "",
      entryId: null,
    };
    const first = { ...base, id: randomUUID() };
    const retained = { ...base, id: randomUUID(), order: 1 };
    destination.entities.push(first, retained);
    source.entities.push({ ...base, id: randomUUID() }, retained);
    const { edit } = runSheetForConcert(source, destination);
    if (edit.type !== "replaceRunSheet") throw new Error("Expected replacement");
    expect(edit.items.map((item) => item.id)).toEqual([first.id, retained.id]);
  });
});
