import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { fixture } from "../shared/test-fixtures";
import { DraftStore } from "./drafts";

function draft(kind: "run-sheet" | "stage-plan") {
  return { kind, snapshot: fixture() };
}

function setup(
  object: unknown = draft("run-sheet"),
  contentLength?: number,
  contentType = "application/json",
) {
  const bytes = Buffer.from(JSON.stringify(object));
  const storage = {
    headObject: vi
      .fn()
      .mockResolvedValue({ contentLength: contentLength ?? bytes.length, contentType }),
    getObject: vi.fn().mockResolvedValue({
      contentLength: contentLength ?? bytes.length,
      contentType,
      body: { transformToByteArray: async () => bytes },
    }),
    putObject: vi.fn().mockResolvedValue(undefined),
    listVersions: vi.fn().mockResolvedValue({ objects: [], isTruncated: false }),
    deleteVersions: vi.fn().mockResolvedValue(undefined),
  };
  const signer = {
    createUpload: vi.fn().mockResolvedValue({
      url: "https://s3.example/upload",
      fields: { "Content-Type": "application/json" },
    }),
    createDownload: vi.fn().mockResolvedValue("https://s3.example/download"),
  };
  return { store: new DraftStore("drafts", storage, signer), storage, signer, bytes };
}

describe("private staged drafts", () => {
  it("creates owner- and kind-scoped staging keys with bounded presigned uploads", async () => {
    const owner = { scope: "account" as const, id: "00000000-0000-0000-0000-000000000001" };
    const { store, signer } = setup();
    const stage = await store.createStage(owner, "run-sheet");
    expect(stage.stagingId).toMatch(/^[0-9a-f-]{36}$/);
    expect(stage.url).toBe("https://s3.example/upload");
    expect(signer.createUpload).toHaveBeenCalledWith(
      expect.stringMatching(
        new RegExp(`^staged/account/${owner.id}/run-sheet/${stage.stagingId}\\.json$`),
      ),
      5 * 1024 * 1024,
    );
    await expect(store.deleteAccountObjects(owner.id)).resolves.toBeUndefined();
    await expect(
      store.createStage({ scope: "anonymous", id: owner.id }, "run-sheet"),
    ).rejects.toThrow();
  });

  it("creates anonymous staging paths separately and provides read-only signed downloads", async () => {
    const owner = { scope: "anonymous" as const, id: randomUUID() };
    const stageId = randomUUID();
    const { store, signer, storage } = setup(draft("stage-plan"));
    await expect(store.createStage(owner, "stage-plan")).resolves.toMatchObject({
      stagingId: expect.any(String),
    });
    await expect(store.createDownload(owner, "stage-plan", stageId)).resolves.toEqual({
      url: "https://s3.example/download",
    });
    expect(storage.headObject).toHaveBeenCalledWith(
      `staged/anonymous/${owner.id}/stage-plan/${stageId}.json`,
    );
    expect(signer.createDownload).toHaveBeenCalledWith(
      `staged/anonymous/${owner.id}/stage-plan/${stageId}.json`,
    );
  });

  it("uses separate object keys when two owners request the same staging ID", async () => {
    const firstOwner = { scope: "anonymous" as const, id: randomUUID() };
    const otherOwner = { scope: "anonymous" as const, id: randomUUID() };
    const stageId = randomUUID();
    const { store, signer } = setup();
    await store.createDownload(firstOwner, "run-sheet", stageId);
    await store.createDownload(otherOwner, "run-sheet", stageId);
    expect(signer.createDownload).toHaveBeenNthCalledWith(
      1,
      `staged/anonymous/${firstOwner.id}/run-sheet/${stageId}.json`,
    );
    expect(signer.createDownload).toHaveBeenNthCalledWith(
      2,
      `staged/anonymous/${otherOwner.id}/run-sheet/${stageId}.json`,
    );
  });

  it("validates a legacy-size draft above 400 KB without the API body limit", async () => {
    const snapshot = fixture();
    const entryId = snapshot.entities.find((entity) => entity.kind === "entry")!.id;
    snapshot.entities.push(
      ...Array.from({ length: 270 }, () => ({
        kind: "part" as const,
        id: randomUUID(),
        entryId,
        name: "Violin section",
        notes: "x".repeat(1800),
      })),
    );
    const payload = { kind: "run-sheet" as const, snapshot };
    const { store, bytes } = setup(payload);
    expect(bytes.byteLength).toBeGreaterThan(400 * 1024);
    await expect(
      store.validateStage({ scope: "account", id: randomUUID() }, "run-sheet", randomUUID()),
    ).resolves.toEqual({ kind: "run-sheet", byteLength: bytes.byteLength });
  });

  it("rejects malformed, wrong-kind, and oversized staged objects", async () => {
    const owner = { scope: "account" as const, id: randomUUID() };
    const invalid = setup({ kind: "run-sheet", snapshot: {} });
    await expect(
      invalid.store.validateStage(owner, "run-sheet", randomUUID()),
    ).rejects.toMatchObject({
      status: 400,
    });
    const wrongKind = setup(draft("stage-plan"));
    await expect(
      wrongKind.store.validateStage(owner, "run-sheet", randomUUID()),
    ).rejects.toMatchObject({ status: 400 });
    const oversized = setup(draft("run-sheet"), 5 * 1024 * 1024 + 1);
    await expect(
      oversized.store.validateStage(owner, "run-sheet", randomUUID()),
    ).rejects.toMatchObject({ status: 413 });
    const wrongContentType = setup(draft("run-sheet"), undefined, "text/plain");
    await expect(
      wrongContentType.store.validateStage(owner, "run-sheet", randomUUID()),
    ).rejects.toMatchObject({ status: 400 });
  });

  it("rejects invalid owner IDs and staging IDs before signing or reading", async () => {
    const { store, signer, storage } = setup();
    await expect(
      store.createStage({ scope: "account", id: "invalid" }, "run-sheet"),
    ).rejects.toThrow();
    await expect(
      store.createDownload({ scope: "anonymous", id: randomUUID() }, "run-sheet", "invalid"),
    ).rejects.toThrow();
    expect(signer.createUpload).not.toHaveBeenCalled();
    expect(storage.headObject).not.toHaveBeenCalled();
  });

  it("publishes an immutable validated object before atomically updating its owner pointer", async () => {
    const owner = { scope: "account" as const, id: randomUUID() };
    const stagingId = randomUUID();
    const pointers = {
      getDraftPointer: vi.fn().mockResolvedValue(null),
      putDraftPointer: vi.fn().mockResolvedValue(undefined),
    };
    const { storage, signer, bytes } = setup(draft("run-sheet"));
    const store = new DraftStore("drafts", storage, signer, pointers);
    const result = await store.commitStage(owner, "run-sheet", stagingId);
    expect(storage.putObject).toHaveBeenCalledWith(
      `drafts/account/${owner.id}/run-sheet/${result.versionId}.json`,
      bytes,
    );
    expect(pointers.putDraftPointer).toHaveBeenCalledWith(owner, "run-sheet", result.versionId);
    expect(storage.putObject.mock.invocationCallOrder[0]).toBeLessThan(
      pointers.putDraftPointer.mock.invocationCallOrder[0],
    );
    const anotherOwner = { scope: "anonymous" as const, id: randomUUID() };
    const anotherResult = await store.commitStage(anotherOwner, "run-sheet", stagingId);
    expect(storage.putObject).toHaveBeenCalledWith(
      `drafts/anonymous/${anotherOwner.id}/run-sheet/${anotherResult.versionId}.json`,
      bytes,
    );
    expect(pointers.putDraftPointer).toHaveBeenCalledWith(
      anotherOwner,
      "run-sheet",
      anotherResult.versionId,
    );
  });

  it("leaves the previous pointer untouched when upload or pointer commit fails", async () => {
    const owner = { scope: "anonymous" as const, id: randomUUID() };
    const previousVersion = randomUUID();
    const pointers = {
      getDraftPointer: vi.fn().mockResolvedValue({ versionId: previousVersion }),
      putDraftPointer: vi.fn().mockRejectedValue(new Error("pointer write failed")),
    };
    const uploadFailure = setup(draft("run-sheet"));
    uploadFailure.storage.putObject.mockRejectedValueOnce(new Error("S3 unavailable"));
    const failedUpload = new DraftStore(
      "drafts",
      uploadFailure.storage,
      uploadFailure.signer,
      pointers,
    );
    await expect(failedUpload.commitStage(owner, "run-sheet", randomUUID())).rejects.toThrow(
      "S3 unavailable",
    );
    expect(pointers.putDraftPointer).not.toHaveBeenCalled();

    const pointerFailure = setup(draft("run-sheet"));
    const failedCommit = new DraftStore(
      "drafts",
      pointerFailure.storage,
      pointerFailure.signer,
      pointers,
    );
    await expect(failedCommit.commitStage(owner, "run-sheet", randomUUID())).rejects.toThrow(
      "pointer write failed",
    );
    await expect(failedCommit.getDraft(owner, "run-sheet")).resolves.toMatchObject({
      versionId: previousVersion,
    });
  });

  it("reads only the canonical version pointer for each owner", async () => {
    const owner = { scope: "anonymous" as const, id: randomUUID() };
    const versionId = randomUUID();
    const pointers = {
      getDraftPointer: vi.fn().mockResolvedValue({ versionId }),
      putDraftPointer: vi.fn(),
    };
    const { storage, signer } = setup(draft("stage-plan"));
    const store = new DraftStore("drafts", storage, signer, pointers);
    await expect(store.getDraft(owner, "stage-plan")).resolves.toEqual({
      versionId,
      url: "https://s3.example/download",
    });
    expect(storage.headObject).toHaveBeenCalledWith(
      `drafts/anonymous/${owner.id}/stage-plan/${versionId}.json`,
    );
  });

  it("uses the last successful pointer update when two devices commit concurrently", async () => {
    const owner = { scope: "account" as const, id: randomUUID() };
    let activeVersion: string | undefined;
    let updateCount = 0;
    let releaseFirstUpdate: () => void = () => {};
    const firstUpdateGate = new Promise<void>((resolve) => {
      releaseFirstUpdate = resolve;
    });
    const pointers = {
      getDraftPointer: vi.fn(async () => (activeVersion ? { versionId: activeVersion } : null)),
      putDraftPointer: vi.fn(async (_owner, _kind, versionId: string) => {
        updateCount++;
        if (updateCount === 1) await firstUpdateGate;
        else releaseFirstUpdate();
        activeVersion = versionId;
      }),
    };
    const { storage, signer } = setup(draft("run-sheet"));
    const store = new DraftStore("drafts", storage, signer, pointers);
    const firstCommit = store.commitStage(owner, "run-sheet", randomUUID());
    const secondCommit = store.commitStage(owner, "run-sheet", randomUUID());
    const [first, second] = await Promise.all([firstCommit, secondCommit]);
    await expect(store.getDraft(owner, "run-sheet")).resolves.toMatchObject({
      versionId: first.versionId,
    });
    expect(first.versionId).not.toBe(second.versionId);
  });

  it("imports a validated anonymous draft only when the account has no canonical version", async () => {
    const source = { scope: "anonymous" as const, id: randomUUID() };
    const destination = { scope: "account" as const, id: randomUUID() };
    const sourceVersion = randomUUID();
    const pointers = {
      getDraftPointer: vi
        .fn()
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({ versionId: sourceVersion }),
      putDraftPointer: vi.fn(),
      putDraftPointerIfAbsent: vi.fn().mockResolvedValue(true),
    };
    const { storage, signer, bytes } = setup(draft("stage-plan"));
    const store = new DraftStore("drafts", storage, signer, pointers);
    await expect(store.importDraft(source, destination, "stage-plan")).resolves.toMatchObject({
      status: "imported",
      versionId: expect.any(String),
    });
    const versionId = pointers.putDraftPointerIfAbsent.mock.calls[0][2];
    expect(storage.getObject).toHaveBeenCalledWith(
      `drafts/anonymous/${source.id}/stage-plan/${sourceVersion}.json`,
    );
    expect(storage.putObject).toHaveBeenCalledWith(
      `drafts/account/${destination.id}/stage-plan/${versionId}.json`,
      bytes,
    );
    expect(pointers.putDraftPointerIfAbsent).toHaveBeenCalledWith(
      destination,
      "stage-plan",
      versionId,
    );
  });

  it("does not read or overwrite a source draft when the account already has one", async () => {
    const source = { scope: "anonymous" as const, id: randomUUID() };
    const destination = { scope: "account" as const, id: randomUUID() };
    const currentVersion = randomUUID();
    const pointers = {
      getDraftPointer: vi.fn().mockResolvedValue({ versionId: currentVersion }),
      putDraftPointer: vi.fn(),
      putDraftPointerIfAbsent: vi.fn(),
    };
    const { storage, signer } = setup(draft("run-sheet"));
    const store = new DraftStore("drafts", storage, signer, pointers);
    await expect(store.importDraft(source, destination, "run-sheet")).resolves.toEqual({
      status: "existing",
      versionId: currentVersion,
    });
    expect(pointers.getDraftPointer).toHaveBeenCalledOnce();
    expect(storage.getObject).not.toHaveBeenCalled();
    expect(storage.putObject).not.toHaveBeenCalled();
  });

  it("deletes every staged and canonical object version through paginated owner prefixes", async () => {
    const accountId = randomUUID();
    const { store, storage } = setup();
    storage.listVersions
      .mockResolvedValueOnce({
        objects: [{ key: `staged/account/${accountId}/run-sheet/a.json`, versionId: "v1" }],
        isTruncated: true,
        nextKeyMarker: `staged/account/${accountId}/run-sheet/a.json`,
        nextVersionIdMarker: "v1",
      })
      .mockResolvedValueOnce({
        objects: [{ key: `staged/account/${accountId}/run-sheet/a.json`, versionId: "v2" }],
        isTruncated: false,
      })
      .mockResolvedValueOnce({
        objects: [{ key: `drafts/account/${accountId}/run-sheet/b.json`, versionId: "v3" }],
        isTruncated: false,
      });
    await store.deleteAccountObjects(accountId);
    expect(storage.listVersions).toHaveBeenNthCalledWith(
      1,
      `staged/account/${accountId}/`,
      undefined,
      undefined,
    );
    expect(storage.listVersions).toHaveBeenNthCalledWith(
      2,
      `staged/account/${accountId}/`,
      `staged/account/${accountId}/run-sheet/a.json`,
      "v1",
    );
    expect(storage.listVersions).toHaveBeenNthCalledWith(
      3,
      `drafts/account/${accountId}/`,
      undefined,
      undefined,
    );
    expect(storage.deleteVersions).toHaveBeenCalledTimes(3);
    await expect(store.deleteAccountObjects("not-a-uuid")).rejects.toThrow();
  });
});
