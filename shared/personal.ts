import { z } from "zod";
import { groupIconSchema, snapshotSchema } from "./model";

export const cognitoSubSchema = z.guid();

const sharingKeySchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
const shortcutFields = {
  id: z.uuid(),
  key: sharingKeySchema,
  title: z.string(),
  visitedAt: z.string(),
};

export const legacyConcertShortcutSchema = z.object(shortcutFields);
export const legacyGroupShortcutSchema = legacyConcertShortcutSchema.extend({
  icon: groupIconSchema.default("users"),
});

export const shortcutSchema = z.discriminatedUnion("kind", [
  legacyGroupShortcutSchema.extend({ kind: z.literal("group") }),
  legacyGroupShortcutSchema.extend({ kind: z.literal("group-read-only") }),
  legacyConcertShortcutSchema.extend({ kind: z.literal("concert-edit") }),
  legacyConcertShortcutSchema.extend({ kind: z.literal("concert-read-only") }),
]);
export type Shortcut = z.infer<typeof shortcutSchema>;

const settingKeys = new Set([
  "podiumpanda.language",
  "podiumpanda.theme",
  "podiumpanda.tuner.instrument",
  "podiumpanda.tuner.reference",
  "podiumpanda.clickSound",
  "podiumpanda.decibel-meter.calibration",
  "podiumpanda:click-track",
  "podiumpanda.wheel-of-fortune.v1",
]);
export const settingKeySchema = z.string().refine((key) => {
  if (settingKeys.has(key)) return true;
  const prefix = "podiumpanda.me.";
  return key.startsWith(prefix) && z.uuid().safeParse(key.slice(prefix.length)).success;
});
export const settingSchema = z.object({ key: settingKeySchema, value: z.string() });
export type PersonalSetting = z.infer<typeof settingSchema>;

export const draftKindSchema = z.enum(["run-sheet", "stage-plan"]);
export type DraftKind = z.infer<typeof draftKindSchema>;
export const draftSchema = z.object({ kind: draftKindSchema, snapshot: snapshotSchema });
export type PersonalDraft = z.infer<typeof draftSchema>;

export const importInputSchema = z.object({
  shortcuts: z.array(shortcutSchema),
  settings: z.array(settingSchema),
  anonymousDrafts: z
    .object({
      ownerId: z.uuid(),
      secret: sharingKeySchema,
      kinds: z.array(draftKindSchema),
    })
    .optional(),
});
export type ImportInput = z.infer<typeof importInputSchema>;

const importItem = z.object({
  type: z.enum(["shortcut", "setting", "draft"]),
  id: z.string().min(1),
});
export const importResultSchema = z.object({
  items: z.array(
    z.discriminatedUnion("status", [
      importItem.extend({ status: z.literal("imported") }),
      importItem.extend({ status: z.literal("existing") }),
      importItem.extend({ status: z.literal("failed"), error: z.string().min(1) }),
    ]),
  ),
});
export type ImportResult = z.infer<typeof importResultSchema>;
