import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { applyCommand, applyHelpSignup, orderedRunSheetItems, runSheetItemSchema } from "./model";
import { fixture } from "./test-fixtures";

describe("run sheets", () => {
  const item = (entryId: string | null = null) => ({
    kind: "runSheetItem" as const,
    id: randomUUID(),
    title: "Soundcheck",
    section: false,
    order: 0,
    time: "18:30",
    durationMinutes: 30,
    notes: "",
    location: "Stage",
    responsible: "Alex",
    url: "",
    entryId,
  });
  it("reorders every item atomically and rejects incomplete orders", () => {
    const snapshot = fixture();
    const first = item();
    const second = { ...item(), order: 10 };
    const withItems = { ...snapshot, entities: [...snapshot.entities, first, second] };
    expect(
      orderedRunSheetItems(
        applyCommand(withItems, {
          type: "reorderRunSheet",
          expectedRevision: 0,
          itemIds: [second.id, first.id],
        }),
      ).map((entry) => entry.id),
    ).toEqual([second.id, first.id]);
    expect(() =>
      applyCommand(withItems, {
        type: "reorderRunSheet",
        expectedRevision: 0,
        itemIds: [first.id, first.id],
      }),
    ).toThrow();
  });
  it("clears the linked piece when that piece is deleted", () => {
    const snapshot = fixture();
    const entry = snapshot.entities.find((entity) => entity.kind === "entry")!;
    const next = applyCommand(
      { ...snapshot, entities: [...snapshot.entities, item(entry.id)] },
      {
        type: "delete",
        expectedRevision: 0,
        id: entry.id,
      },
    );
    expect(orderedRunSheetItems(next)[0].entryId).toBeNull();
  });
  it("rejects unsafe URLs and invalid times", () => {
    expect(runSheetItemSchema.safeParse({ ...item(), url: "javascript:alert(1)" }).success).toBe(
      false,
    );
    expect(runSheetItemSchema.safeParse({ ...item(), time: "25:00" }).success).toBe(false);
    expect(runSheetItemSchema.safeParse({ ...item(), date: "2026-02-30" }).success).toBe(false);
    expect(runSheetItemSchema.parse({ ...item(), section: true, date: "2026-12-11" }).date).toBe(
      "2026-12-11",
    );
  });
  it("replaces only run sheet items and rejects duplicate or conflicting identifiers", () => {
    const snapshot = fixture();
    const old = item();
    const replacement = item();
    const withItem = { ...snapshot, entities: [...snapshot.entities, old] };
    const next = applyCommand(withItem, {
      type: "replaceRunSheet",
      expectedRevision: 0,
      items: [replacement],
    });
    expect(orderedRunSheetItems(next)).toEqual([replacement]);
    expect(next.entities).toEqual(expect.arrayContaining(snapshot.entities));
    expect(() =>
      applyCommand(withItem, {
        type: "replaceRunSheet",
        expectedRevision: 0,
        items: [replacement, replacement],
      }),
    ).toThrow("unique");
    expect(() =>
      applyCommand(withItem, {
        type: "replaceRunSheet",
        expectedRevision: 0,
        items: [{ ...replacement, id: snapshot.entities[0].id }],
      }),
    ).toThrow("unique");
  });

  it("updates one person's choices across roles without imposing the target", () => {
    const first = randomUUID();
    const second = randomUUID();
    const snapshot = fixture();
    const current = {
      ...snapshot,
      entities: [
        ...snapshot.entities,
        {
          ...item(),
          helpRoles: [
            { id: first, name: "Driver", needed: 1, volunteers: ["Alex", "Sam"] },
            { id: second, name: "Scanner", needed: 1, volunteers: ["Sam"] },
          ],
        },
      ],
    };
    const next = applyHelpSignup(current, {
      expectedRevision: 0,
      name: "Alex",
      roleIds: [second],
    });
    expect(orderedRunSheetItems(next)[0].helpRoles).toEqual([
      { id: first, name: "Driver", needed: 1, volunteers: ["Sam"] },
      { id: second, name: "Scanner", needed: 1, volunteers: ["Sam", "Alex"] },
    ]);
    expect(() => applyHelpSignup(next, { expectedRevision: 0, name: "Alex", roleIds: [] })).toThrow(
      "changed",
    );
    expect(() =>
      applyHelpSignup(current, { expectedRevision: 0, name: "Alex", roleIds: [randomUUID()] }),
    ).toThrow("no longer exists");
  });

  it("rejects roles on sections and duplicate role identifiers", () => {
    const snapshot = fixture();
    const role = { id: randomUUID(), name: "Helper", needed: 2, volunteers: [] };
    expect(() =>
      applyCommand(snapshot, {
        type: "put",
        expectedRevision: 0,
        entity: { ...item(), section: true, helpRoles: [role] },
      }),
    ).toThrow("only be added");
    expect(() =>
      applyCommand(snapshot, {
        type: "replaceRunSheet",
        expectedRevision: 0,
        items: [
          { ...item(), helpRoles: [role] },
          { ...item(), helpRoles: [role] },
        ],
      }),
    ).toThrow("unique");
  });
});
