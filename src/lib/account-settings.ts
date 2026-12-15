import { settingSchema, settingKeySchema } from "../../shared/personal";

const knownSettingKeys = [
  "podiumpanda.language",
  "podiumpanda.theme",
  "podiumpanda.tuner.instrument",
  "podiumpanda.tuner.reference",
  "podiumpanda.clickSound",
  "podiumpanda.decibel-meter.calibration",
  "podiumpanda:click-track",
  "podiumpanda.wheel-of-fortune.v1",
] as const;

type SettingsStorage = Pick<Storage, "getItem" | "setItem" | "removeItem"> &
  Partial<Pick<Storage, "length" | "key">>;
type SettingsApi = {
  read: <T = unknown>(path: string) => Promise<T>;
  mutate: <T = unknown>(path: string, body: unknown, method?: "PUT") => Promise<T>;
};

function isAccountSettingKey(value: string) {
  return (
    (knownSettingKeys as readonly string[]).includes(value) ||
    (value.startsWith("podiumpanda.me.") && settingKeySchema.safeParse(value).success)
  );
}

export class AccountSettingsBridge {
  private storage: SettingsStorage;
  private announce: (key: string, value: string | null, source: "account" | "anonymous") => void;
  private active = false;
  private accountKeys = new Set<string>();

  constructor(
    storage: SettingsStorage = window.localStorage,
    announce: (key: string, value: string | null, source: "account" | "anonymous") => void = (
      key,
      value,
      source,
    ) => {
      window.dispatchEvent(
        new CustomEvent("podiumpanda-setting", { detail: { key, value, source } }),
      );
      if (key === "podiumpanda.language") window.dispatchEvent(new Event("podiumpanda-language"));
      if (key === "podiumpanda.theme")
        window.dispatchEvent(new StorageEvent("storage", { key, newValue: value }));
    },
  ) {
    this.storage = storage;
    this.announce = announce;
  }

  async activate(api: Pick<SettingsApi, "read">) {
    if (this.active) return;
    const response = await api.read<{ settings: unknown }>("/api/me/settings");
    const settings = settingSchema.array().parse(response.settings);
    for (const setting of settings) {
      this.accountKeys.add(setting.key);
      this.announce(setting.key, setting.value, "account");
    }
    this.active = true;
  }

  async save(api: Pick<SettingsApi, "mutate">, key: string, value: string) {
    const setting = settingSchema.parse({ key, value });
    await api.mutate(
      `/api/me/settings/${encodeURIComponent(setting.key)}`,
      { value: setting.value },
      "PUT",
    );
    this.accountKeys.add(setting.key);
    this.announce(setting.key, setting.value, "account");
  }

  restore() {
    if (!this.active) return;
    for (const key of new Set([...this.keys(), ...this.accountKeys]))
      this.announce(key, this.storage.getItem(key), "anonymous");
    this.accountKeys.clear();
    this.active = false;
  }

  private keys() {
    const keys = new Set<string>(knownSettingKeys);
    if (this.storage.length !== undefined && this.storage.key) {
      for (let index = 0; index < this.storage.length; index++) {
        const key = this.storage.key(index);
        if (key && isAccountSettingKey(key)) keys.add(key);
      }
    }
    return [...keys];
  }
}
