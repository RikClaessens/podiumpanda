import { z } from "zod";
import { shortcutSchema, type Shortcut } from "../../shared/personal";
import type { Recent, RecentGroup } from "./local";

export interface ShortcutMutationApi {
  mutate: <T = unknown>(
    path: string,
    body: unknown,
    method?: "POST" | "PUT" | "PATCH" | "DELETE",
  ) => Promise<T>;
}

export function accountShortcutForGroup(group: RecentGroup): Shortcut {
  return shortcutSchema.parse({ ...group, kind: "group" });
}

export function accountShortcutForConcert(
  concert: Recent,
  kind: "concert-edit" | "concert-read-only",
): Shortcut {
  return shortcutSchema.parse({ ...concert, kind });
}

export async function saveAccountShortcut(api: ShortcutMutationApi, shortcut: Shortcut) {
  const parsed = shortcutSchema.parse(shortcut);
  await api.mutate(`/api/me/shortcuts/${encodeURIComponent(parsed.id)}`, parsed, "PUT");
}

export async function deleteAccountShortcut(api: ShortcutMutationApi, id: string) {
  const parsed = z.uuid().parse(id);
  await api.mutate(`/api/me/shortcuts/${encodeURIComponent(parsed)}`, undefined, "DELETE");
}
