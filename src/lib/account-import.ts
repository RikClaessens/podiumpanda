import {
  importInputSchema,
  importResultSchema,
  settingSchema,
  settingKeySchema,
  type ImportInput,
  type ImportResult,
} from "../../shared/personal";

type SettingsStorage = Pick<Storage, "getItem"> & Partial<Pick<Storage, "length" | "key">>;
type ImportApi = {
  mutate: <T = unknown>(
    path: string,
    body: unknown,
    method?: "POST" | "PUT" | "PATCH" | "DELETE",
  ) => Promise<T>;
};

const fixedSettingKeys = new Set([
  "podiumpanda.language",
  "podiumpanda.theme",
  "podiumpanda.tuner.instrument",
  "podiumpanda.tuner.reference",
  "podiumpanda.clickSound",
  "podiumpanda.decibel-meter.calibration",
  "podiumpanda:click-track",
  "podiumpanda.wheel-of-fortune.v1",
]);

export function localSettingsForImport(storage: SettingsStorage): ImportInput["settings"] {
  const settings: ImportInput["settings"] = [];
  if (storage.length === undefined || !storage.key) return settings;
  for (let index = 0; index < storage.length; index++) {
    const key = storage.key(index);
    if (!key || (!fixedSettingKeys.has(key) && !settingKeySchema.safeParse(key).success)) continue;
    const value = storage.getItem(key);
    if (value === null) continue;
    const parsed = settingSchema.safeParse({ key, value });
    if (parsed.success) settings.push(parsed.data);
  }
  return settings;
}

export async function importAccountData(
  api: ImportApi,
  payload: ImportInput,
): Promise<ImportResult> {
  const input = importInputSchema.parse(payload);
  const response = await api.mutate<unknown>("/api/me/import", input, "POST");
  return importResultSchema.parse(response);
}
