import { randomUUID } from "node:crypto";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  DynamoDBDocumentClient,
  GetCommand,
  QueryCommand,
  PutCommand,
  TransactWriteCommand,
} from "@aws-sdk/lib-dynamodb";
import { describe, expect, it, vi } from "vitest";
import { PersonalStore } from "./personal-store";
import { tokenHash } from "./store";

function setup(responses: unknown[] = []) {
  const db = DynamoDBDocumentClient.from(new DynamoDBClient({ region: "eu-west-1" }));
  const send = vi.spyOn(db, "send").mockImplementation(() => Promise.resolve(responses.shift()));
  return { store: new PersonalStore("Concerts", db), send };
}

function transactItems(command: unknown) {
  if (!(command instanceof TransactWriteCommand)) throw new Error("Expected a transaction.");
  return command.input.TransactItems ?? [];
}

describe("account personal data", () => {
  it("uses Cognito GUID subjects for settings, shortcuts and draft owners", async () => {
    const sub = "00000000-0000-0000-0000-000000000001";
    const { store, send } = setup([
      { Item: { status: "active" } },
      { Items: [] },
      { Item: { status: "active" } },
      { Items: [] },
      {},
    ]);
    await expect(store.listSettings(sub)).resolves.toEqual([]);
    await expect(store.listShortcuts(sub)).resolves.toEqual([]);
    await expect(
      store.putDraftPointer({ scope: "account", id: sub }, "stage-plan", randomUUID()),
    ).resolves.toBeUndefined();
    expect(send.mock.calls[0][0].input).toMatchObject({
      Key: { PK: `ACCOUNT#${sub}`, SK: "META" },
    });
    await expect(
      store.putDraftPointer({ scope: "anonymous", id: sub }, "stage-plan", randomUUID()),
    ).rejects.toThrow();
  });

  it("reads only validated shortcuts from the session account partition", async () => {
    const sub = randomUUID();
    const shortcut = {
      kind: "concert-read-only",
      id: randomUUID(),
      key: "a".repeat(43),
      title: "Friday set",
      visitedAt: "2026-03-10T12:00:00.000Z",
    };
    const { store, send } = setup([
      { Item: { status: "active" } },
      { Items: [{ PK: `ACCOUNT#${sub}`, SK: `SHORTCUT#${shortcut.id}`, ...shortcut }] },
    ]);
    await expect(store.listShortcuts(sub)).resolves.toEqual([shortcut]);
    const query = send.mock.calls[1][0];
    expect(query).toBeInstanceOf(QueryCommand);
    if (!(query instanceof QueryCommand)) throw new Error("Expected a query.");
    expect(query.input).toMatchObject({
      KeyConditionExpression: "PK = :pk AND begins_with(SK, :prefix)",
      ExpressionAttributeValues: { ":pk": `ACCOUNT#${sub}`, ":prefix": "SHORTCUT#" },
    });
  });

  it("stores shortcut keys and access kinds under the owning account with a deletion guard", async () => {
    const sub = randomUUID();
    const shortcut = {
      kind: "concert-edit",
      id: randomUUID(),
      key: "b".repeat(43),
      title: "Sunday set",
      visitedAt: "2026-03-11T12:00:00.000Z",
    };
    const { store, send } = setup([{}]);
    await store.putShortcut(sub, shortcut);
    expect(transactItems(send.mock.calls[0][0])).toEqual([
      expect.objectContaining({
        ConditionCheck: expect.objectContaining({
          Key: { PK: `ACCOUNT#${sub}`, SK: "META" },
          ConditionExpression: "#status = :active",
        }),
      }),
      expect.objectContaining({
        Put: expect.objectContaining({
          Item: expect.objectContaining({
            PK: `ACCOUNT#${sub}`,
            SK: `SHORTCUT#${shortcut.id}`,
            kind: "concert-edit",
            key: shortcut.key,
          }),
        }),
      }),
    ]);
  });

  it("imports a shortcut only if it is absent from the account", async () => {
    const sub = randomUUID();
    const shortcut = {
      kind: "concert-edit",
      id: randomUUID(),
      key: "b".repeat(43),
      title: "Sunday set",
      visitedAt: "2026-03-11T12:00:00.000Z",
    };
    const { store, send } = setup([{}]);
    await expect(store.putShortcutIfAbsent(sub, shortcut)).resolves.toBe(true);
    const items = transactItems(send.mock.calls[0][0]);
    expect(items[0]).toMatchObject({
      ConditionCheck: { Key: { PK: `ACCOUNT#${sub}`, SK: "META" } },
    });
    expect(items[1]).toMatchObject({
      Put: {
        ConditionExpression: "attribute_not_exists(PK)",
        Item: { PK: `ACCOUNT#${sub}`, SK: `SHORTCUT#${shortcut.id}`, key: shortcut.key },
      },
    });
  });

  it("preserves a concurrent account shortcut when an import loses its conditional write", async () => {
    const sub = randomUUID();
    const shortcut = {
      kind: "concert-edit",
      id: randomUUID(),
      key: "b".repeat(43),
      title: "Imported value",
      visitedAt: "2026-03-11T12:00:00.000Z",
    };
    const stored = { ...shortcut, title: "Saved on another device" };
    const canceled = Object.assign(new Error("Transaction cancelled"), {
      name: "TransactionCanceledException",
    });
    const { store, send } = setup([{ Item: { status: "active" } }, { Item: stored }]);
    send.mockRejectedValueOnce(canceled);
    await expect(store.putShortcutIfAbsent(sub, shortcut)).resolves.toBe(false);
    expect(send.mock.calls).toHaveLength(3);
    expect(transactItems(send.mock.calls[0][0])[1]).toMatchObject({
      Put: { ConditionExpression: "attribute_not_exists(PK)" },
    });
  });

  it("reads one shortcut and lists a setting without crossing account partitions", async () => {
    const sub = randomUUID();
    const shortcut = {
      kind: "group",
      id: randomUUID(),
      key: "c".repeat(43),
      title: "Orchestra",
      visitedAt: "2026-03-12T12:00:00.000Z",
      icon: "users",
    };
    const setting = { key: "podiumpanda.language", value: "nl" };
    const { store, send } = setup([
      { Item: { status: "active" } },
      { Item: { PK: `ACCOUNT#${sub}`, SK: `SHORTCUT#${shortcut.id}`, ...shortcut } },
      { Item: { status: "active" } },
      {
        Items: [{ PK: `ACCOUNT#${sub}`, SK: `SETTING#${setting.key}`, ...setting }],
      },
    ]);
    await expect(store.getShortcut(sub, shortcut.id)).resolves.toEqual(shortcut);
    await expect(store.listSettings(sub)).resolves.toEqual([setting]);
    const get = send.mock.calls[1][0];
    if (!(get instanceof GetCommand)) throw new Error("Expected a record lookup.");
    expect(get.input).toMatchObject({
      Key: { PK: `ACCOUNT#${sub}`, SK: `SHORTCUT#${shortcut.id}` },
      ConsistentRead: true,
    });
  });

  it("stores and deletes individual settings only within the owning account", async () => {
    const sub = randomUUID();
    const { store, send } = setup([{}, {}]);
    await store.putSetting(sub, { key: "podiumpanda.language", value: "nl" });
    await store.deleteSetting(sub, "podiumpanda.language");
    const put = transactItems(send.mock.calls[0][0]);
    const del = transactItems(send.mock.calls[1][0]);
    expect(put[1]).toMatchObject({
      Put: {
        Item: {
          PK: `ACCOUNT#${sub}`,
          SK: "SETTING#podiumpanda.language",
          value: "nl",
        },
      },
    });
    expect(del[1]).toMatchObject({
      Delete: { Key: { PK: `ACCOUNT#${sub}`, SK: "SETTING#podiumpanda.language" } },
    });
    expect(del[0]).toMatchObject({
      ConditionCheck: { Key: { PK: `ACCOUNT#${sub}`, SK: "META" } },
    });
  });

  it("rejects malformed personal data before writing and propagates deletion races", async () => {
    const sub = randomUUID();
    const { store, send } = setup();
    await expect(
      store.putShortcut(sub, {
        kind: "concert-edit",
        id: "not-an-id",
        key: "invalid",
        title: "Broken",
        visitedAt: "yesterday",
      }),
    ).rejects.toThrow();
    expect(send).not.toHaveBeenCalled();
    send.mockRejectedValueOnce(new Error("Account is deleting"));
    await expect(
      store.putSetting(sub, { key: "podiumpanda.language", value: "en" }),
    ).rejects.toThrow("Account is deleting");
    expect(transactItems(send.mock.calls[0][0])[0]).toMatchObject({
      ConditionCheck: { ConditionExpression: "#status = :active" },
    });
  });

  it("creates an opaque anonymous owner while persisting only the secret hash", async () => {
    const { store, send } = setup([{}]);
    const owner = await store.createAnonymousOwner();
    expect(owner.ownerId).toMatch(/^[0-9a-f-]{36}$/);
    expect(owner.secret).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const command = send.mock.calls[0][0];
    expect(command).toBeInstanceOf(PutCommand);
    if (!(command instanceof PutCommand)) throw new Error("Expected an owner record.");
    expect(command.input.Item).toMatchObject({
      PK: `ANON#${owner.ownerId}`,
      SK: "META",
      status: "active",
      secretHash: expect.any(String),
    });
    expect(JSON.stringify(command.input.Item)).not.toContain(owner.secret);
  });

  it("verifies the separate anonymous secret before authorizing an owner", async () => {
    const ownerId = randomUUID();
    const secret = "s".repeat(43);
    const { store, send } = setup([
      { Item: { status: "active", secretHash: tokenHash(secret) } },
      { Item: { status: "active", secretHash: tokenHash(secret) } },
    ]);
    await expect(store.authenticateAnonymousOwner(ownerId, `Anonymous ${secret}`)).resolves.toEqual(
      { ownerId },
    );
    await expect(
      store.authenticateAnonymousOwner(ownerId, `Anonymous ${"t".repeat(43)}`),
    ).rejects.toMatchObject({ status: 401 });
    await expect(store.authenticateAnonymousOwner(ownerId, "Bearer invalid")).rejects.toMatchObject(
      { status: 401 },
    );
    expect(send.mock.calls[0][0]).toBeInstanceOf(GetCommand);
  });

  it("stores a canonical draft pointer only when its account remains active", async () => {
    const sub = randomUUID();
    const versionId = randomUUID();
    const { store, send } = setup([{}]);
    await store.putDraftPointer({ scope: "account", id: sub }, "stage-plan", versionId);
    const items = transactItems(send.mock.calls[0][0]);
    expect(items[0]).toMatchObject({
      ConditionCheck: {
        Key: { PK: `ACCOUNT#${sub}`, SK: "META" },
        ConditionExpression: "#status = :active",
      },
    });
    expect(items[1]).toMatchObject({
      Update: {
        Key: { PK: `ACCOUNT#${sub}`, SK: "DRAFT#stage-plan" },
        UpdateExpression: expect.stringContaining("versionId = :version"),
        ExpressionAttributeValues: { ":version": versionId },
      },
    });
  });

  it("imports a draft pointer only when no account version exists", async () => {
    const sub = randomUUID();
    const versionId = randomUUID();
    const { store, send } = setup([{}]);
    await expect(
      store.putDraftPointerIfAbsent({ scope: "account", id: sub }, "run-sheet", versionId),
    ).resolves.toBe(true);
    expect(transactItems(send.mock.calls[0][0])[1]).toMatchObject({
      Update: {
        Key: { PK: `ACCOUNT#${sub}`, SK: "DRAFT#run-sheet" },
        ConditionExpression: "attribute_not_exists(versionId)",
      },
    });
  });

  it("reports an existing draft pointer after a concurrent import wins", async () => {
    const sub = randomUUID();
    const versionId = randomUUID();
    const canceled = Object.assign(new Error("Transaction cancelled"), {
      name: "TransactionCanceledException",
    });
    const { store, send } = setup([{ Item: { status: "active" } }, { Item: { versionId } }]);
    send.mockRejectedValueOnce(canceled);
    await expect(
      store.putDraftPointerIfAbsent({ scope: "account", id: sub }, "run-sheet", randomUUID()),
    ).resolves.toBe(false);
    expect(send.mock.calls[0][0]).toBeInstanceOf(TransactWriteCommand);
    expect(send.mock.calls[1][0]).toBeInstanceOf(GetCommand);
  });

  it("reads a canonical pointer only for an active account", async () => {
    const sub = randomUUID();
    const versionId = randomUUID();
    const { store, send } = setup([{ Item: { status: "active" } }, { Item: { versionId } }]);
    await expect(
      store.getDraftPointer({ scope: "account", id: sub }, "run-sheet"),
    ).resolves.toEqual({ versionId });
    expect(send.mock.calls[1][0]).toBeInstanceOf(GetCommand);
  });

  it("uses a separate anonymous owner partition for draft pointers", async () => {
    const ownerId = randomUUID();
    const versionId = randomUUID();
    const { store, send } = setup([{}]);
    await store.putDraftPointer({ scope: "anonymous", id: ownerId }, "run-sheet", versionId);
    expect(transactItems(send.mock.calls[0][0])[0]).toMatchObject({
      ConditionCheck: {
        Key: { PK: `ANON#${ownerId}`, SK: "META" },
        ConditionExpression: "#status = :active",
      },
    });
    expect(transactItems(send.mock.calls[0][0])[1]).toMatchObject({
      Update: { Key: { PK: `ANON#${ownerId}`, SK: "DRAFT#run-sheet" } },
    });
  });
});
