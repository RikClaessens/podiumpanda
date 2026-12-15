import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import {
  accountShortcutForConcert,
  accountShortcutForGroup,
  saveAccountShortcut,
} from "./account-shortcuts";

describe("account shortcuts", () => {
  const key = "k".repeat(43);

  it("preserves group icon and sharing key when converting a visited group", () => {
    const group = {
      id: randomUUID(),
      key,
      title: "Wind Ensemble",
      icon: "drum" as const,
      visitedAt: "2026-12-15T12:00:00Z",
    };
    expect(accountShortcutForGroup(group)).toEqual({ ...group, kind: "group" });
  });

  it("preserves editable and read-only concert access kinds", () => {
    const recent = {
      id: randomUUID(),
      key,
      title: "Winter concert",
      visitedAt: "2026-12-15T12:00:00Z",
    };
    expect(accountShortcutForConcert(recent, "concert-edit")).toMatchObject({
      ...recent,
      kind: "concert-edit",
    });
    expect(accountShortcutForConcert(recent, "concert-read-only")).toMatchObject({
      ...recent,
      kind: "concert-read-only",
    });
  });

  it("writes shortcut records using their own id without changing their permissions", async () => {
    const api = { mutate: vi.fn().mockResolvedValue({}) };
    const shortcut = {
      id: randomUUID(),
      key,
      title: "Read-only concert",
      visitedAt: "2026-12-15T12:00:00Z",
      kind: "concert-read-only" as const,
    };
    await saveAccountShortcut(api, shortcut);
    expect(api.mutate).toHaveBeenCalledWith(`/api/me/shortcuts/${shortcut.id}`, shortcut, "PUT");
  });
});
