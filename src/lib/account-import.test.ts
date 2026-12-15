import { describe, expect, it, vi } from "vitest";
import { localSettingsForImport, importAccountData } from "./account-import";

class MemoryStorage {
  private values: Record<string, string>;
  constructor(values: Record<string, string>) {
    this.values = values;
  }
  getItem(key: string) {
    return this.values[key] ?? null;
  }
  get length() {
    return Object.keys(this.values).length;
  }
  key(index: number) {
    return Object.keys(this.values)[index] ?? null;
  }
}

describe("account import", () => {
  it("collects only supported local preferences", () => {
    const settings = localSettingsForImport(
      new MemoryStorage({
        "podiumpanda.language": "nl",
        "podiumpanda.me.2f1e0a4b-7cae-4e31-b628-fb0e45bb5f7c": "Mina",
        "podiumpanda.unknown": "ignored",
        other: "ignored",
      }),
    );
    expect(settings).toEqual([
      { key: "podiumpanda.language", value: "nl" },
      {
        key: "podiumpanda.me.2f1e0a4b-7cae-4e31-b628-fb0e45bb5f7c",
        value: "Mina",
      },
    ]);
  });

  it("posts validated sources and returns per-item import outcomes", async () => {
    const result = {
      items: [{ type: "setting", id: "podiumpanda.theme", status: "existing" }],
    };
    const api = { mutate: vi.fn().mockResolvedValue(result) };
    await expect(
      importAccountData(api, {
        shortcuts: [],
        settings: [{ key: "podiumpanda.theme", value: "dark" }],
      }),
    ).resolves.toEqual(result);
    expect(api.mutate).toHaveBeenCalledWith(
      "/api/me/import",
      { shortcuts: [], settings: [{ key: "podiumpanda.theme", value: "dark" }] },
      "POST",
    );
  });
});
