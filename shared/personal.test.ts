import { randomBytes, randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  draftSchema,
  importInputSchema,
  importResultSchema,
  legacyConcertShortcutSchema,
  legacyGroupShortcutSchema,
  settingSchema,
  shortcutSchema,
} from "./personal";
import { fixture } from "./test-fixtures";

const key = randomBytes(32).toString("base64url");
const legacy = { id: randomUUID(), key, title: "Orchestra", visitedAt: "yesterday" };

describe("personal data contracts", () => {
  it("preserves each kind of shortcut and rejects invalid sharing keys", () => {
    for (const kind of ["group", "concert-edit", "concert-read-only"] as const) {
      const shortcut = { ...legacy, kind };
      expect(shortcutSchema.parse(shortcut)).toMatchObject(shortcut);
      expect(shortcutSchema.safeParse({ ...shortcut, key: "bad key" }).success).toBe(false);
    }
    expect(shortcutSchema.safeParse({ ...legacy, kind: "unknown" }).success).toBe(false);
  });

  it("accepts existing shortcut formats and supplies the legacy group icon", () => {
    expect(legacyGroupShortcutSchema.parse(legacy)).toEqual({ ...legacy, icon: "users" });
    expect(legacyConcertShortcutSchema.parse(legacy)).toEqual(legacy);
  });

  it("accepts existing draft snapshots and rejects unknown or malformed drafts", () => {
    const snapshot = fixture();
    for (const kind of ["run-sheet", "stage-plan"] as const) {
      expect(draftSchema.parse({ kind, snapshot })).toEqual({ kind, snapshot });
    }
    expect(draftSchema.safeParse({ kind: "other", snapshot }).success).toBe(false);
    expect(draftSchema.safeParse({ kind: "run-sheet", snapshot: {} }).success).toBe(false);
  });

  it("accepts known storage keys including concert-specific player choices", () => {
    for (const setting of [
      { key: "podiumpanda.language", value: "nl" },
      { key: "podiumpanda.theme", value: "dark" },
      { key: "podiumpanda.tuner.instrument", value: "bb" },
      { key: "podiumpanda.tuner.reference", value: "440" },
      { key: "podiumpanda.clickSound", value: "wood" },
      { key: "podiumpanda:click-track", value: '{"text":"", "fromBar":"1"}' },
      { key: "podiumpanda.wheel-of-fortune.v1", value: '{"entries":"A","selectedIndex":0}' },
      { key: `podiumpanda.me.${randomUUID()}`, value: randomUUID() },
    ]) {
      expect(settingSchema.parse(setting)).toEqual(setting);
    }
    expect(settingSchema.safeParse({ key: "unrelated", value: "x" }).success).toBe(false);
    expect(settingSchema.safeParse({ key: "podiumpanda.me.bad", value: "x" }).success).toBe(false);
  });

  it("represents import outcomes without hiding individual failures", () => {
    const result = {
      items: [
        { type: "shortcut", id: legacy.id, status: "imported" },
        { type: "setting", id: "podiumpanda.theme", status: "existing" },
        { type: "draft", id: "run-sheet", status: "failed", error: "Try again" },
      ],
    };
    expect(importResultSchema.parse(result)).toEqual(result);
    expect(
      importResultSchema.safeParse({
        items: [{ type: "draft", id: "run-sheet", status: "failed" }],
      }).success,
    ).toBe(false);
  });

  it("validates import input without embedding draft snapshots", () => {
    const input = {
      shortcuts: [{ ...legacy, kind: "concert-edit" }],
      settings: [{ key: "podiumpanda.language", value: "nl" }],
      anonymousDrafts: { ownerId: randomUUID(), secret: key, kinds: ["run-sheet"] },
    };
    expect(importInputSchema.parse(input)).toEqual(input);
    expect(
      importInputSchema.safeParse({
        ...input,
        anonymousDrafts: { ...input.anonymousDrafts, secret: "bad" },
      }).success,
    ).toBe(false);
  });
});
