import { z } from "zod";
import { importResultSchema, shortcutSchema, type Shortcut } from "../../shared/personal";
import type { Recent, RecentGroup } from "./local";

export interface ShortcutMutationApi {
  mutate: <T = unknown>(
    path: string,
    body: unknown,
    method?: "POST" | "PUT" | "PATCH" | "DELETE",
  ) => Promise<T>;
}

export function accountShortcutForGroup(
  group: RecentGroup,
  kind: "group" | "group-read-only" = "group",
): Shortcut {
  return shortcutSchema.parse({ ...group, kind });
}

export function accountShortcutForConcert(
  concert: Recent,
  kind: "concert-edit" | "concert-read-only",
): Shortcut {
  return shortcutSchema.parse({ ...concert, kind });
}

export async function saveAccountShortcut(api: ShortcutMutationApi, shortcut: Shortcut) {
  const parsed = shortcutSchema.parse(shortcut);
  if (parsed.kind === "group-read-only" || parsed.kind === "concert-read-only") {
    const result = importResultSchema.parse(
      await api.mutate("/api/me/import", { shortcuts: [parsed], settings: [] }, "POST"),
    );
    const item = result.items.find((entry) => entry.type === "shortcut" && entry.id === parsed.id);
    if (!item) throw new Error("The group shortcut import response was incomplete.");
    if (item.status === "failed")
      throw new Error(item.error ?? "Could not save your group shortcut.");
    return;
  }
  await api.mutate(`/api/me/shortcuts/${encodeURIComponent(parsed.id)}`, parsed, "PUT");
}

export async function deleteAccountShortcut(api: ShortcutMutationApi, id: string) {
  const parsed = z.uuid().parse(id);
  await api.mutate(`/api/me/shortcuts/${encodeURIComponent(parsed)}`, undefined, "DELETE");
}
