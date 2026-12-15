import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { fixture } from "../../shared/test-fixtures";
import { AccountDraftClient, type DraftFetch } from "./account-drafts";

class MemoryStorage {
  values = new Map<string, string>();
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

function response(data: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => data,
  } as Response;
}

describe("online account drafts", () => {
  it("persists an anonymous owner secret privately and commits a staged upload", async () => {
    const ownerId = randomUUID();
    const secret = "s".repeat(43);
    const storage = new MemoryStorage();
    const requests: Array<[string, RequestInit | undefined]> = [];
    const fetcher: DraftFetch = vi.fn(async (path, init) => {
      requests.push([path, init]);
      if (path === "/api/anonymous/owners") return response({ ownerId, secret }, 201);
      if (path.endsWith("/drafts/run-sheet")) return response({ draft: null });
      if (path.endsWith("/staging"))
        return response(
          {
            stagingId: randomUUID(),
            url: "https://uploads.example/stage",
            fields: { key: "opaque-object", "Content-Type": "application/json" },
          },
          201,
        );
      if (path === "https://uploads.example/stage") return response({}, 204);
      if (path.endsWith("/validate")) return response({ kind: "run-sheet", byteLength: 900 });
      if (path.endsWith("/commit")) return response({ versionId: randomUUID() });
      throw new Error(`Unexpected request: ${path}`);
    });
    const client = new AccountDraftClient({ fetcher, storage });
    const snapshot = fixture();
    const committed = await client.save("run-sheet", snapshot);
    expect(committed.versionId).toBeTruthy();
    expect(storage.getItem("podiumpanda.anonymous-draft-owner.v1")).toContain(ownerId);
    expect(storage.getItem("podiumpanda.anonymous-draft-owner.v1")).toContain(secret);
    const authRequests = requests.filter(([path]) => path.startsWith("/api/anonymous/owners/"));
    expect(
      authRequests.every(
        ([, init]) =>
          init?.headers && new Headers(init.headers).get("authorization") === `Anonymous ${secret}`,
      ),
    ).toBe(true);
    expect(authRequests.every(([path]) => !path.includes(secret))).toBe(true);
    const upload = requests.find(([path]) => path === "https://uploads.example/stage");
    expect(upload?.[1]?.credentials).toBe("omit");
    expect(upload?.[1]?.body).toBeInstanceOf(FormData);
  });

  it.each(["run-sheet", "stage-plan"] as const)(
    "uploads a valid %s draft larger than 400 KB through the staged file upload",
    async (kind) => {
      const snapshot = fixture();
      snapshot.entities.push(
        ...Array.from({ length: 2500 }, () => ({
          kind: "player" as const,
          id: randomUUID(),
          name: "Player",
          instrument: "x".repeat(160),
        })),
      );
      const uploaded: Blob[] = [];
      const fetcher: DraftFetch = vi.fn(async (path, init) => {
        if (path === "/api/anonymous/owners")
          return response({ ownerId: randomUUID(), secret: "s".repeat(43) }, 201);
        if (path.endsWith(`/drafts/${kind}`)) return response({ draft: null });
        if (path.endsWith("/staging"))
          return response(
            {
              stagingId: randomUUID(),
              url: "https://uploads.example/large",
              fields: { key: "large-object", "Content-Type": "application/json" },
            },
            201,
          );
        if (path === "https://uploads.example/large") {
          const form = init?.body as FormData;
          const file = form.get("file");
          if (file instanceof Blob) uploaded.push(file);
          return response({}, 204);
        }
        if (path.endsWith("/validate"))
          return response({ kind, byteLength: uploaded[0]?.size ?? 0 });
        if (path.endsWith("/commit")) return response({ versionId: randomUUID() });
        throw new Error(`Unexpected request: ${path}`);
      });
      const client = new AccountDraftClient({ fetcher, storage: new MemoryStorage() });
      await client.save(kind, snapshot);
      expect(uploaded[0].size).toBeGreaterThan(400 * 1024);
      expect(uploaded[0].type).toBe("application/json");
    },
  );

  it("reads the canonical version rather than trusting a client copy", async () => {
    const ownerId = randomUUID();
    const secret = "a".repeat(43);
    const snapshot = fixture();
    const storage = new MemoryStorage();
    storage.setItem("podiumpanda.anonymous-draft-owner.v1", JSON.stringify({ ownerId, secret }));
    const fetcher: DraftFetch = vi.fn(async (path) => {
      if (path.endsWith("/drafts/stage-plan"))
        return response({
          draft: {
            versionId: "2f1e0a4b-7cae-4e31-b628-fb0e45bb5f7c",
            url: "https://downloads.example/draft",
          },
        });
      if (path === "https://downloads.example/draft")
        return response({ kind: "stage-plan", snapshot });
      throw new Error(`Unexpected request: ${path}`);
    });
    const client = new AccountDraftClient({ fetcher, storage });
    await expect(client.load("stage-plan")).resolves.toEqual({
      versionId: "2f1e0a4b-7cae-4e31-b628-fb0e45bb5f7c",
      snapshot,
    });
  });

  it("serializes writes of the same kind within one client", async () => {
    const snapshot = fixture();
    let releaseFirstStage = () => {};
    let stageCount = 0;
    const firstStage = new Promise<void>((resolve) => {
      releaseFirstStage = resolve;
    });
    let versionId: string | null = null;
    const account = {
      read: vi.fn(async () => ({
        draft: versionId ? { versionId, url: "https://downloads.example/serial" } : null,
      })),
      mutate: vi.fn(async (path: string) => {
        if (path.endsWith("/staging")) {
          stageCount++;
          if (stageCount === 1) await firstStage;
          return {
            stagingId: randomUUID(),
            url: "https://uploads.example/serial",
            fields: { key: `draft-${stageCount}`, "Content-Type": "application/json" },
          };
        }
        if (path.endsWith("/validate")) return { kind: "run-sheet", byteLength: 10 };
        if (path.endsWith("/commit")) {
          versionId = randomUUID();
          return { versionId };
        }
        throw new Error(`Unexpected mutation: ${path}`);
      }),
    };
    const fetcher: DraftFetch = vi.fn(async () => response({}, 204));
    const client = new AccountDraftClient({
      fetcher,
      account,
      storage: new MemoryStorage(),
    });
    const first = client.save("run-sheet", snapshot, "account");
    await vi.waitFor(() => expect(stageCount).toBe(1));
    const second = client.save("run-sheet", snapshot, "account");
    expect(stageCount).toBe(1);
    releaseFirstStage();
    await Promise.all([first, second]);
    expect(stageCount).toBe(2);
  });

  it("surfaces stale concurrent edits and requires canonical reload before a retry", async () => {
    const savedSnapshot = fixture();
    const localEdit = structuredClone(savedSnapshot);
    localEdit.concert.title = "Local unsaved change";
    const account = {
      read: vi.fn().mockResolvedValue({
        draft: { versionId: randomUUID(), url: "https://downloads.example/current" },
      }),
      mutate: vi.fn(async (path: string) => {
        if (path.endsWith("/staging"))
          return {
            stagingId: randomUUID(),
            url: "https://uploads.example/stale",
            fields: { key: "stale-draft", "Content-Type": "application/json" },
          };
        if (path.endsWith("/validate")) return { kind: "run-sheet", byteLength: 10 };
        if (path.endsWith("/commit")) throw new Error("The save result is uncertain.");
        throw new Error(`Unexpected mutation: ${path}`);
      }),
    };
    const fetcher: DraftFetch = vi.fn(async (path) => {
      if (path === "https://downloads.example/current")
        return response({ kind: "run-sheet", snapshot: savedSnapshot });
      return response({}, 204);
    });
    const client = new AccountDraftClient({
      fetcher,
      account,
      storage: new MemoryStorage(),
    });
    await client.load("run-sheet", "account");
    await expect(client.save("run-sheet", localEdit, "account")).rejects.toMatchObject({
      name: "AccountDraftSaveError",
      canonical: { versionId: expect.any(String), snapshot: savedSnapshot },
    });
    await expect(client.save("run-sheet", localEdit, "account")).rejects.toMatchObject({
      name: "AccountDraftSaveError",
      canonical: { versionId: expect.any(String), snapshot: savedSnapshot },
    });
    expect(account.mutate.mock.calls.filter(([path]) => path.endsWith("/staging"))).toHaveLength(1);
  });

  it("detects a newer canonical version before staging an edit from a stale session", async () => {
    const savedSnapshot = fixture();
    const remoteSnapshot = structuredClone(savedSnapshot);
    remoteSnapshot.concert.title = "Updated on another device";
    const localEdit = structuredClone(savedSnapshot);
    localEdit.concert.title = "Local edit";
    const firstVersion = randomUUID();
    const secondVersion = randomUUID();
    let currentVersion = firstVersion;
    const account = {
      read: vi.fn(async () => ({
        draft: {
          versionId: currentVersion,
          url:
            currentVersion === firstVersion
              ? "https://downloads.example/first"
              : "https://downloads.example/second",
        },
      })),
      mutate: vi.fn(),
    };
    const fetcher: DraftFetch = vi.fn(async (path) => {
      if (path === "https://downloads.example/first")
        return response({ kind: "run-sheet", snapshot: savedSnapshot });
      if (path === "https://downloads.example/second")
        return response({ kind: "run-sheet", snapshot: remoteSnapshot });
      throw new Error(`Unexpected request: ${path}`);
    });
    const client = new AccountDraftClient({
      fetcher,
      account,
      storage: new MemoryStorage(),
    });
    await client.load("run-sheet", "account");
    currentVersion = secondVersion;
    await expect(client.save("run-sheet", localEdit, "account")).rejects.toMatchObject({
      name: "AccountDraftSaveError",
      canonical: { versionId: secondVersion, snapshot: remoteSnapshot },
    });
    expect(account.mutate).not.toHaveBeenCalled();
  });

  it("reconciles an unavailable initial read before attempting to save a legacy draft", async () => {
    const savedSnapshot = fixture();
    const localEdit = structuredClone(savedSnapshot);
    localEdit.concert.title = "Local legacy change";
    const versionId = randomUUID();
    const account = {
      read: vi
        .fn()
        .mockRejectedValueOnce(new Error("Offline"))
        .mockResolvedValue({
          draft: { versionId, url: "https://downloads.example/current" },
        }),
      mutate: vi.fn(),
    };
    const fetcher: DraftFetch = vi.fn(async (path) => {
      if (path === "https://downloads.example/current")
        return response({ kind: "run-sheet", snapshot: savedSnapshot });
      throw new Error(`Unexpected request: ${path}`);
    });
    const client = new AccountDraftClient({
      fetcher,
      account,
      storage: new MemoryStorage(),
    });
    await expect(client.load("run-sheet", "account")).rejects.toThrow("Offline");
    await expect(client.save("run-sheet", localEdit, "account")).rejects.toMatchObject({
      name: "AccountDraftSaveError",
      canonical: { versionId, snapshot: savedSnapshot },
    });
    expect(account.mutate).not.toHaveBeenCalled();
  });

  it("uses the account API and reconciles an uncertain commit from canonical state", async () => {
    const snapshot = fixture();
    const versionId = randomUUID();
    const account = {
      read: vi.fn().mockResolvedValue({
        draft: { versionId, url: "https://downloads.example/current" },
      }),
      mutate: vi.fn(async (path: string) => {
        if (path.endsWith("/staging"))
          return {
            stagingId: randomUUID(),
            url: "https://uploads.example/account-stage",
            fields: { key: "account-object", "Content-Type": "application/json" },
          };
        if (path.endsWith("/validate")) return { kind: "run-sheet", byteLength: 10 };
        if (path.endsWith("/commit")) throw new Error("Commit response timed out.");
        throw new Error(`Unexpected mutation: ${path}`);
      }),
    };
    const fetcher: DraftFetch = vi.fn(async (path) => {
      if (path === "https://uploads.example/account-stage") return response({}, 204);
      if (path === "https://downloads.example/current")
        return response({ kind: "run-sheet", snapshot });
      throw new Error(`Unexpected request: ${path}`);
    });
    const client = new AccountDraftClient({ fetcher, account, storage: new MemoryStorage() });
    await client.load("run-sheet", "account");
    await expect(client.save("run-sheet", snapshot, "account")).resolves.toEqual({
      versionId,
      snapshot,
    });
    expect(account.mutate).toHaveBeenCalledWith(
      "/api/me/drafts/run-sheet/staging",
      undefined,
      "POST",
    );
    expect(account.read).toHaveBeenCalledWith("/api/me/drafts/run-sheet");
  });
});
