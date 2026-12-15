import { describe, expect, it, vi } from "vitest";
import { AccountSettingsBridge } from "./account-settings";

class MemoryStorage {
  private values = new Map<string, string>();
  getItem(key: string) {
    return this.values.get(key) ?? null;
  }
  setItem(key: string, value: string) {
    this.values.set(key, value);
  }
  removeItem(key: string) {
    this.values.delete(key);
  }
}

describe("account settings bridge", () => {
  it("announces account preferences without replacing anonymous browser settings", async () => {
    const storage = new MemoryStorage();
    storage.setItem("podiumpanda.language", "nl");
    const announce = vi.fn();
    const bridge = new AccountSettingsBridge(storage, announce);
    await bridge.activate({
      read: vi.fn().mockResolvedValue({
        settings: [
          { key: "podiumpanda.language", value: "en" },
          { key: "podiumpanda.tuner.instrument", value: "bb" },
        ],
      }),
    });
    expect(storage.getItem("podiumpanda.language")).toBe("nl");
    expect(storage.getItem("podiumpanda.tuner.instrument")).toBeNull();
    bridge.restore();
    expect(storage.getItem("podiumpanda.language")).toBe("nl");
    expect(announce).toHaveBeenCalledWith("podiumpanda.tuner.instrument", null, "anonymous");
    expect(announce).toHaveBeenCalledWith("podiumpanda.language", "en", "account");
    expect(announce).toHaveBeenCalledWith("podiumpanda.language", "nl", "anonymous");
  });

  it("writes a validated setting to the account and reports server failure", async () => {
    const storage = new MemoryStorage();
    const bridge = new AccountSettingsBridge(storage, vi.fn());
    const api = { mutate: vi.fn().mockResolvedValue({}) };
    await bridge.save(api, "podiumpanda.theme", "dark");
    expect(api.mutate).toHaveBeenCalledWith(
      "/api/me/settings/podiumpanda.theme",
      { value: "dark" },
      "PUT",
    );
    api.mutate.mockRejectedValueOnce(new Error("offline"));
    await expect(bridge.save(api, "podiumpanda.theme", "light")).rejects.toThrow("offline");
  });
});
