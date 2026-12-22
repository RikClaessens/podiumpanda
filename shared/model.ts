import { z } from "zod";
import { pieceLinkSchema } from "./media";

const id = z.uuid();
const name = z.string().trim().min(1).max(160);
const notes = z.string().max(2000);
const reference = id.nullable();

export const helpRoleSchema = z.object({
  id,
  name,
  needed: z.number().int().min(1).max(1000),
  volunteers: z.array(name),
});

export const runSheetItemSchema = z.object({
  kind: z.literal("runSheetItem"),
  id,
  title: name,
  section: z.boolean(),
  date: z.union([z.literal(""), z.iso.date()]).optional(),
  order: z.number().int().min(0),
  time: z.union([z.literal(""), z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)]),
  durationMinutes: z.number().int().min(0).max(1440).nullable(),
  notes,
  location: z.string().max(160),
  responsible: z.string().max(160),
  url: z.union([z.literal(""), z.url({ protocol: /^https?$/ }).max(2048)]),
  entryId: reference,
  helpRoles: z.array(helpRoleSchema).max(50).optional(),
});

export const helpSignupSchema = z.object({
  expectedRevision: z.number().int().nonnegative(),
  name,
  roleIds: z.array(id),
});
export type HelpSignup = z.infer<typeof helpSignupSchema>;
export const helpViewSchema = z.object({
  title: name,
  date: z.union([z.literal(""), z.iso.date()]),
  revision: z.number().int().nonnegative(),
  items: z.array(
    z.object({
      id,
      title: name,
      section: z.boolean(),
      date: z.union([z.literal(""), z.iso.date()]).optional(),
      time: z.string(),
      location: z.string(),
      helpRoles: z.array(helpRoleSchema),
    }),
  ),
});
export type HelpView = z.infer<typeof helpViewSchema>;

export const entitySchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("player"), id, name, instrument: z.string().max(160).optional() }),
  z.object({
    kind: z.literal("entry"),
    id,
    title: name,
    notes,
    durationMinutes: z.number().min(0).max(1440),
    mediaUrl: pieceLinkSchema,
    mediaUrls: z.array(pieceLinkSchema.refine((value) => value !== "")).optional(),
    order: z.number().int().min(0),
    floorplanId: reference,
    partOrder: z.array(id).optional(),
  }),
  z.object({ kind: z.literal("part"), id, entryId: id, name, notes }),
  z.object({
    kind: z.literal("preference"),
    id,
    playerId: id,
    partId: id,
    value: z.enum(["favorite", "keen", "okay", "rather-not", "unavailable"]),
    note: z.string().max(500),
  }),
  z.object({ kind: z.literal("assignment"), id, playerId: id, partId: id }),
  z.object({ kind: z.literal("floorplan"), id, name }),
  runSheetItemSchema,
  z.object({
    kind: z.literal("object"),
    id,
    floorplanId: id,
    type: z.enum(["chair", "stand", "label", "square", "rectangle", "instrument"]),
    label: z.string().max(160),
    playerId: reference,
    partId: reference,
    x: z.number().min(-1000).max(2000),
    y: z.number().min(-600).max(1150),
    width: z.number().min(10).max(500),
    height: z.number().min(10).max(500),
    rotation: z.number().min(-360).max(360),
  }),
]);

export type Entity = z.infer<typeof entitySchema>;
export type OfKind<K extends Entity["kind"]> = Extract<Entity, { kind: K }>;

export const concertSchema = z.object({
  id,
  title: name,
  date: z.union([z.literal(""), z.iso.date()]),
  notes,
  defaultFloorplanId: reference,
  revision: z.number().int().nonnegative(),
  updatedAt: z.iso.datetime(),
  groupId: id.optional(),
});
export type Concert = z.infer<typeof concertSchema>;
export const snapshotSchema = z.object({
  concert: concertSchema,
  entities: z.array(entitySchema),
  groupRevision: z.number().int().nonnegative().optional(),
  groupPlayerIds: z.array(id).optional(),
});
export type Snapshot = z.infer<typeof snapshotSchema>;
export const runSheetViewSchema = z.object({
  title: name,
  date: concertSchema.shape.date,
  items: z.array(runSheetItemSchema.extend({ pieceTitle: z.string().nullable() })),
});
export type RunSheetView = z.infer<typeof runSheetViewSchema>;
export const readOnlyConcertSchema = runSheetViewSchema.extend({
  concert: concertSchema.pick({ defaultFloorplanId: true, revision: true }),
  entities: z.array(
    z.discriminatedUnion("kind", [
      entitySchema.options[0],
      entitySchema.options[1],
      entitySchema.options[2],
      entitySchema.options[4],
      entitySchema.options[5],
      entitySchema.options[7],
    ]),
  ),
});
export type ReadOnlyConcert = z.infer<typeof readOnlyConcertSchema>;

export const createConcertSchema = z.object({
  title: name,
  date: concertSchema.shape.date,
  floorplanName: name.default("Main stage"),
});
export const groupPlayerSchema = entitySchema.options[0];
export const groupIconSchema = z.enum([
  "users",
  "drum",
  "triangle",
  "cymbal",
  "guitar",
  "piano",
  "keyboard",
  "microphone",
  "vocal",
  "music",
  "music2",
  "music3",
  "music4",
  "listMusic",
  "audioLines",
  "audioWaveform",
  "headphones",
  "speaker",
  "radio",
  "boombox",
  "disc",
  "cassette",
]);
export type GroupIcon = z.infer<typeof groupIconSchema>;
export const groupSchema = z.object({
  id,
  name,
  icon: groupIconSchema.default("users"),
  revision: z.number().int().nonnegative(),
  players: z.array(groupPlayerSchema).max(200),
  concertIds: z.array(id).max(100),
});
export const groupSnapshotSchema = z.object({
  group: groupSchema,
  concerts: z.array(concertSchema),
});
export const readOnlyGroupSchema = z.object({
  group: groupSchema.pick({ id: true, name: true, icon: true, players: true }),
  concerts: z.array(concertSchema.pick({ id: true, title: true, date: true })),
});
export type Group = z.infer<typeof groupSchema>;
export const groupEditSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("name"), expectedRevision: z.number().int().nonnegative(), name }),
  z.object({
    type: z.literal("details"),
    expectedRevision: z.number().int().nonnegative(),
    name,
    icon: groupIconSchema,
  }),
  z.object({
    type: z.literal("icon"),
    expectedRevision: z.number().int().nonnegative(),
    icon: groupIconSchema,
  }),
  z.object({
    type: z.literal("player"),
    expectedRevision: z.number().int().nonnegative(),
    player: groupPlayerSchema,
  }),
  z.object({
    type: z.literal("deletePlayer"),
    expectedRevision: z.number().int().nonnegative(),
    id,
  }),
]);
export type GroupEdit = z.infer<typeof groupEditSchema>;
export const createGroupSchema = z.object({ name, icon: groupIconSchema.default("users") });
export const commandSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("put"),
    expectedRevision: z.number().int().nonnegative(),
    entity: entitySchema,
  }),
  z.object({ type: z.literal("delete"), expectedRevision: z.number().int().nonnegative(), id }),
  z.object({
    type: z.literal("concert"),
    expectedRevision: z.number().int().nonnegative(),
    title: name,
    date: concertSchema.shape.date,
    notes,
    defaultFloorplanId: reference,
  }),
  z.object({
    type: z.literal("reorder"),
    expectedRevision: z.number().int().nonnegative(),
    entryIds: z.array(id),
  }),
  z.object({
    type: z.literal("reorderParts"),
    expectedRevision: z.number().int().nonnegative(),
    entryId: id,
    partIds: z.array(id),
  }),
  z.object({
    type: z.literal("reorderRunSheet"),
    expectedRevision: z.number().int().nonnegative(),
    itemIds: z.array(id),
  }),
  z.object({
    type: z.literal("replaceRunSheet"),
    expectedRevision: z.number().int().nonnegative(),
    items: z.array(runSheetItemSchema).max(80),
  }),
]);
export type Command = z.infer<typeof commandSchema>;
export type Edit = Command extends infer C
  ? C extends Command
    ? Omit<C, "expectedRevision">
    : never
  : never;

export class DomainError extends Error {}

export function ofKind<K extends Entity["kind"]>(
  snapshot: Pick<Snapshot, "entities">,
  kind: K,
): OfKind<K>[] {
  return snapshot.entities.filter((entity): entity is OfKind<K> => entity.kind === kind);
}

export function orderedEntries(snapshot: Pick<Snapshot, "entities">) {
  return ofKind(snapshot, "entry").sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
}

export function orderedParts(snapshot: Pick<Snapshot, "entities">, entryId: string) {
  const parts = ofKind(snapshot, "part").filter((part) => part.entryId === entryId);
  const entry = ofKind(snapshot, "entry").find((item) => item.id === entryId);
  const positions = new Map((entry?.partOrder ?? []).map((id, index) => [id, index]));
  const unlisted = entry?.partOrder?.length ?? 0;
  return parts.sort(
    (a, b) => (positions.get(a.id) ?? unlisted) - (positions.get(b.id) ?? unlisted),
  );
}

export function orderedRunSheetItems(snapshot: Snapshot) {
  return ofKind(snapshot, "runSheetItem").sort(
    (a, b) => a.order - b.order || a.id.localeCompare(b.id),
  );
}

export function applyHelpSignup(snapshot: Snapshot, signup: HelpSignup): Snapshot {
  const items = orderedRunSheetItems(snapshot);
  const roles = items.flatMap((item) => item.helpRoles ?? []);
  const selected = new Set(signup.roleIds);
  if (
    selected.size !== signup.roleIds.length ||
    signup.roleIds.some((id) => !roles.some((role) => role.id === id))
  )
    throw new DomainError("A helping hands role no longer exists. Refresh and try again.");
  const updated = items.map((item) =>
    runSheetItemSchema.parse({
      ...item,
      ...(item.helpRoles && {
        helpRoles: item.helpRoles.map((role) => ({
          ...role,
          volunteers: [
            ...role.volunteers.filter((volunteer) => volunteer !== signup.name),
            ...(selected.has(role.id) ? [signup.name] : []),
          ],
        })),
      }),
    }),
  );
  return applyCommand(snapshot, {
    type: "replaceRunSheet",
    expectedRevision: signup.expectedRevision,
    items: updated,
  });
}

export function applyCommand(snapshot: Snapshot, command: Command): Snapshot {
  if (snapshot.concert.revision !== command.expectedRevision) {
    throw new DomainError("This concert changed. Refresh and try your edit again.");
  }
  let entities = [...snapshot.entities];
  let concert = { ...snapshot.concert };
  if (
    (command.type === "put" && snapshot.groupPlayerIds?.includes(command.entity.id)) ||
    (command.type === "delete" && snapshot.groupPlayerIds?.includes(command.id))
  ) {
    throw new DomainError("Group players must be managed in the group.");
  }
  if (command.type === "put") {
    const existing = entities.find((entity) => entity.id === command.entity.id);
    if (existing && existing.kind !== command.entity.kind) {
      throw new DomainError("An existing item cannot change its type.");
    }
    entities = entities.filter((entity) => entity.id !== command.entity.id);
    entities.push(
      existing?.kind === "entry" && command.entity.kind === "entry"
        ? {
            ...command.entity,
            ...(command.entity.mediaUrls === undefined && existing.mediaUrls !== undefined
              ? { mediaUrls: existing.mediaUrls }
              : {}),
            ...(command.entity.partOrder === undefined && existing.partOrder !== undefined
              ? { partOrder: existing.partOrder }
              : {}),
          }
        : command.entity,
    );
  } else if (command.type === "delete") {
    const target = entities.find((entity) => entity.id === command.id);
    if (!target) throw new DomainError("That item no longer exists.");
    const removed = new Set([target.id]);
    if (target.kind === "entry") {
      for (const part of ofKind(snapshot, "part")) {
        if (part.entryId === target.id) removed.add(part.id);
      }
    }
    entities = entities
      .filter((entity) => {
        if (removed.has(entity.id)) return false;
        if (entity.kind === "assignment" || entity.kind === "preference") {
          return !removed.has(entity.playerId) && !removed.has(entity.partId);
        }
        if (entity.kind === "object" && removed.has(entity.floorplanId)) return false;
        return true;
      })
      .map((entity) => {
        if (
          entity.kind === "entry" &&
          target.kind === "part" &&
          entity.partOrder?.includes(target.id)
        ) {
          return { ...entity, partOrder: entity.partOrder.filter((id) => id !== target.id) };
        }
        if (entity.kind === "entry" && entity.floorplanId && removed.has(entity.floorplanId)) {
          return { ...entity, floorplanId: null };
        }
        if (entity.kind === "runSheetItem" && entity.entryId && removed.has(entity.entryId)) {
          return { ...entity, entryId: null };
        }
        if (entity.kind === "object") {
          return {
            ...entity,
            playerId: entity.playerId && removed.has(entity.playerId) ? null : entity.playerId,
            partId: entity.partId && removed.has(entity.partId) ? null : entity.partId,
          };
        }
        return entity;
      });
    if (concert.defaultFloorplanId && removed.has(concert.defaultFloorplanId)) {
      concert.defaultFloorplanId = null;
    }
  } else if (command.type === "concert") {
    const { type: _, expectedRevision: __, ...changes } = command;
    concert = { ...concert, ...changes };
  } else if (command.type === "reorder") {
    const entries = ofKind(snapshot, "entry");
    if (
      new Set(command.entryIds).size !== entries.length ||
      command.entryIds.length !== entries.length ||
      entries.some((entry) => !command.entryIds.includes(entry.id))
    ) {
      throw new DomainError("Reordering must include every setlist entry exactly once.");
    }
    entities = entities.map((entity) =>
      entity.kind === "entry" ? { ...entity, order: command.entryIds.indexOf(entity.id) } : entity,
    );
  } else if (command.type === "reorderParts") {
    const entry = ofKind(snapshot, "entry").find((item) => item.id === command.entryId);
    const parts = ofKind(snapshot, "part").filter((part) => part.entryId === command.entryId);
    if (
      !entry ||
      command.partIds.length !== parts.length ||
      new Set(command.partIds).size !== parts.length ||
      parts.some((part) => !command.partIds.includes(part.id))
    ) {
      throw new DomainError("Reordering must include every part of the piece exactly once.");
    }
    entities = entities.map((entity) =>
      entity.id === entry.id && entity.kind === "entry"
        ? { ...entity, partOrder: command.partIds }
        : entity,
    );
  } else if (command.type === "reorderRunSheet") {
    const items = ofKind(snapshot, "runSheetItem");
    if (
      new Set(command.itemIds).size !== items.length ||
      command.itemIds.length !== items.length ||
      items.some((item) => !command.itemIds.includes(item.id))
    ) {
      throw new DomainError("Reordering must include every run sheet item exactly once.");
    }
    const orders = [...items]
      .sort((a, b) => a.order - b.order || a.id.localeCompare(b.id))
      .map((item) => item.order);
    const uniqueOrders =
      new Set(orders).size === orders.length ? orders : orders.map((_, index) => index);
    entities = entities.map((entity) =>
      entity.kind === "runSheetItem"
        ? { ...entity, order: uniqueOrders[command.itemIds.indexOf(entity.id)] }
        : entity,
    );
  } else {
    const otherIds = new Set(
      entities.filter((entity) => entity.kind !== "runSheetItem").map((entity) => entity.id),
    );
    if (
      new Set(command.items.map((item) => item.id)).size !== command.items.length ||
      command.items.some((item) => otherIds.has(item.id))
    ) {
      throw new DomainError("Run sheet item identifiers must be unique.");
    }
    entities = [...entities.filter((entity) => entity.kind !== "runSheetItem"), ...command.items];
  }
  validateRelationships({ concert, entities });
  return {
    ...snapshot,
    concert: { ...concert, revision: concert.revision + 1, updatedAt: new Date().toISOString() },
    entities,
  };
}

function validateRelationships(snapshot: Snapshot) {
  const byId = new Map(snapshot.entities.map((entity) => [entity.id, entity]));
  const helpRoleIds = new Set<string>();
  const requireKind = (value: string | null, kind: Entity["kind"]) => {
    if (value !== null && byId.get(value)?.kind !== kind) {
      throw new DomainError(`The referenced ${kind} does not exist.`);
    }
  };
  requireKind(snapshot.concert.defaultFloorplanId, "floorplan");
  const pairs = new Set<string>();
  for (const entity of snapshot.entities) {
    if (entity.kind === "runSheetItem") {
      if (entity.section && entity.helpRoles?.length)
        throw new DomainError("Helping hands can only be added to run sheet items.");
      for (const role of entity.helpRoles ?? []) {
        if (helpRoleIds.has(role.id))
          throw new DomainError("Helping hands roles must have unique identifiers.");
        helpRoleIds.add(role.id);
        if (new Set(role.volunteers).size !== role.volunteers.length)
          throw new DomainError("A volunteer can only sign up once for each role.");
      }
    }
    if (entity.kind === "part") requireKind(entity.entryId, "entry");
    if (entity.kind === "entry") requireKind(entity.floorplanId, "floorplan");
    if (entity.kind === "runSheetItem") requireKind(entity.entryId, "entry");
    if (entity.kind === "assignment" || entity.kind === "preference") {
      requireKind(entity.playerId, "player");
      requireKind(entity.partId, "part");
      const pair = `${entity.kind}:${entity.playerId}:${entity.partId}`;
      if (pairs.has(pair)) throw new DomainError("This player already has an item for that part.");
      pairs.add(pair);
    }
    if (entity.kind === "object") {
      requireKind(entity.floorplanId, "floorplan");
      requireKind(entity.playerId, "player");
      requireKind(entity.partId, "part");
    }
  }
}
