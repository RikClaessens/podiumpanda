import { randomUUID } from "node:crypto";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  BatchWriteCommand,
  DynamoDBDocumentClient,
  GetCommand,
  QueryCommand,
  PutCommand,
  TransactWriteCommand,
} from "@aws-sdk/lib-dynamodb";
import { SendMessageCommand, SQSClient } from "@aws-sdk/client-sqs";
import {
  AdminDeleteUserCommand,
  AdminGetUserCommand,
  CognitoIdentityProviderClient,
} from "@aws-sdk/client-cognito-identity-provider";
import { describe, expect, it, vi } from "vitest";
import {
  AccountDeletionService,
  AccountDeletionWorker,
  CognitoDeletionIdentity,
  SqsDeletionQueue,
} from "./account-deletion";
import { tokenHash } from "./store";

function setup(responses: unknown[] = []) {
  const db = DynamoDBDocumentClient.from(new DynamoDBClient({ region: "eu-west-1" }));
  const send = vi.spyOn(db, "send").mockImplementation(() => Promise.resolve(responses.shift()));
  const queue = { enqueue: vi.fn().mockResolvedValue(undefined) };
  return { service: new AccountDeletionService("Concerts", queue, db), send, queue };
}

describe("account deletion requests", () => {
  it("processes a deletion job with a Cognito GUID subject", async () => {
    const sub = "00000000-0000-0000-0000-000000000001";
    const jobId = randomUUID();
    const { service } = setup([
      { Item: { accountId: sub, status: "queued", progress: "queued" } },
      { Item: { status: "deleting" } },
      {},
      {},
    ]);
    await expect(service.getJob(jobId)).resolves.toMatchObject({ accountId: sub });
    await expect(service.getAccount(sub)).resolves.toMatchObject({ status: "deleting" });
    await expect(service.complete(jobId, sub)).resolves.toBeUndefined();
    await expect(service.fail(jobId, sub)).resolves.toBeUndefined();
  });

  it("durably queues a job and atomically marks the account deleting and revokes sessions", async () => {
    const sub = "00000000-0000-0000-0000-000000000001";
    const { service, send, queue } = setup([{}]);
    const result = await service.request(sub);
    expect(result.jobId).toMatch(/^[0-9a-f-]{36}$/);
    expect(result.receipt).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(queue.enqueue).toHaveBeenCalledWith(result.jobId);
    const command = send.mock.calls[0][0];
    expect(command).toBeInstanceOf(TransactWriteCommand);
    if (!(command instanceof TransactWriteCommand)) throw new Error("Expected a transaction.");
    expect(command.input.TransactItems).toEqual([
      expect.objectContaining({
        Update: expect.objectContaining({
          Key: { PK: `ACCOUNT#${sub}`, SK: "META" },
          ConditionExpression: "#status = :active",
          UpdateExpression: expect.stringContaining("sessionVersion"),
        }),
      }),
      expect.objectContaining({
        Put: expect.objectContaining({
          Item: expect.objectContaining({
            PK: `DELETION#${result.jobId}`,
            SK: "META",
            accountId: sub,
            status: "queued",
            progress: "queued",
            receiptHash: tokenHash(result.receipt),
          }),
          ConditionExpression: "attribute_not_exists(PK)",
        }),
      }),
    ]);
  });

  it("exposes only limited progress when the receipt capability is valid", async () => {
    const jobId = randomUUID();
    const receipt = "r".repeat(43);
    const { service, send } = setup([
      {
        Item: {
          PK: `DELETION#${jobId}`,
          SK: "META",
          accountId: randomUUID(),
          receiptHash: tokenHash(receipt),
          status: "in_progress",
          progress: "removing-personal-data",
        },
      },
    ]);
    await expect(service.readReceipt(jobId, receipt)).resolves.toEqual({
      status: "in_progress",
      progress: "removing-personal-data",
    });
    expect(send.mock.calls[0][0]).toBeInstanceOf(GetCommand);
  });

  it("does not reveal deletion jobs for invalid receipts or malformed IDs", async () => {
    const { service, send } = setup([{ Item: { receiptHash: tokenHash("r".repeat(43)) } }]);
    await expect(service.readReceipt(randomUUID(), "x".repeat(43))).rejects.toMatchObject({
      status: 404,
    });
    await expect(service.readReceipt("invalid", "r".repeat(43))).rejects.toThrow();
    expect(send).toHaveBeenCalledOnce();
  });

  it("requeues a failed cleanup only with the valid progress receipt", async () => {
    const sub = "00000000-0000-0000-0000-000000000001";
    const jobId = randomUUID();
    const receipt = "r".repeat(43);
    const failedJob = {
      Item: {
        accountId: sub,
        receiptHash: tokenHash(receipt),
        status: "failed",
        progress: "failed",
      },
    };
    const { service, send, queue } = setup([failedJob, {}, failedJob]);
    await expect(service.retry(jobId, receipt)).resolves.toEqual({
      status: "queued",
      progress: "queued",
    });
    expect(queue.enqueue).toHaveBeenCalledWith(jobId);
    const command = send.mock.calls[1][0];
    expect(command).toBeInstanceOf(TransactWriteCommand);
    if (!(command instanceof TransactWriteCommand)) throw new Error("Expected a transaction.");
    expect(command.input.TransactItems).toEqual([
      expect.objectContaining({
        Update: expect.objectContaining({
          Key: { PK: `DELETION#${jobId}`, SK: "META" },
          ConditionExpression: "#status = :failed AND accountId = :accountId",
        }),
      }),
      expect.objectContaining({
        Update: expect.objectContaining({
          Key: { PK: `ACCOUNT#${sub}`, SK: "META" },
          ConditionExpression: "#status = :deleting AND deletionJobId = :jobId",
        }),
      }),
    ]);

    await expect(service.retry(jobId, "x".repeat(43))).rejects.toMatchObject({ status: 404 });
    expect(queue.enqueue).toHaveBeenCalledOnce();
  });

  it("deletes only account-owned personal records and indexed sessions across query pages", async () => {
    const sub = "00000000-0000-0000-0000-000000000001";
    const shortcutId = randomUUID();
    const sessionKey = "a".repeat(64);
    const { service, send } = setup([
      {
        Items: [
          { PK: `ACCOUNT#${sub}`, SK: "META" },
          { PK: `ACCOUNT#${sub}`, SK: `SHORTCUT#${shortcutId}` },
          { PK: `ACCOUNT#${sub}`, SK: `SESSION#${sessionKey}`, sessionKey },
        ],
        LastEvaluatedKey: { PK: `ACCOUNT#${sub}`, SK: `SESSION#${sessionKey}` },
      },
      {},
      {},
      {
        Items: [{ PK: `ACCOUNT#${sub}`, SK: "SETTING#podiumpanda.language" }],
      },
      {},
    ]);
    await service.deleteAccountRecords(sub);
    const queries = send.mock.calls.flatMap(([command]) =>
      command instanceof QueryCommand ? [command] : [],
    );
    const batches = send.mock.calls.flatMap(([command]) =>
      command instanceof BatchWriteCommand ? [command] : [],
    );
    expect(queries).toHaveLength(2);
    expect(batches).toHaveLength(3);
    expect(batches[0].input.RequestItems?.Concerts).toEqual([
      { DeleteRequest: { Key: { PK: `SESSION#${sessionKey}`, SK: "META" } } },
    ]);
    expect(batches[1].input.RequestItems?.Concerts).toEqual([
      { DeleteRequest: { Key: { PK: `ACCOUNT#${sub}`, SK: `SHORTCUT#${shortcutId}` } } },
      { DeleteRequest: { Key: { PK: `ACCOUNT#${sub}`, SK: `SESSION#${sessionKey}` } } },
    ]);
    expect(queries.map((command) => command.input.KeyConditionExpression)).toEqual([
      "PK = :pk",
      "PK = :pk",
    ]);
  });

  it("retries DynamoDB unprocessed deletion records and fails explicitly after the retry budget", async () => {
    const sub = randomUUID();
    const key = { PK: `ACCOUNT#${sub}`, SK: `SETTING#podiumpanda.language` };
    const { service, send } = setup([
      { Items: [key] },
      { UnprocessedItems: { Concerts: [{ DeleteRequest: { Key: key } }] } },
      {},
    ]);
    await service.deleteAccountRecords(sub);
    expect(
      send.mock.calls.filter(([command]) => command instanceof BatchWriteCommand),
    ).toHaveLength(2);

    const failing = setup([
      { Items: [key] },
      ...Array.from({ length: 6 }, () => ({
        UnprocessedItems: { Concerts: [{ DeleteRequest: { Key: key } }] },
      })),
    ]);
    await expect(failing.service.deleteAccountRecords(sub)).rejects.toThrow(
      "DynamoDB did not delete all account records.",
    );
  });

  it("does not mark an account deleting when the durable queue rejects the job", async () => {
    const { service, send, queue } = setup();
    queue.enqueue.mockRejectedValueOnce(new Error("Queue unavailable"));
    await expect(service.request(randomUUID())).rejects.toThrow("Queue unavailable");
    expect(send).not.toHaveBeenCalled();
  });

  it("cancels a losing concurrent deletion request without replacing the active job", async () => {
    const sub = randomUUID();
    const canceled = Object.assign(new Error("Transaction cancelled"), {
      name: "TransactionCanceledException",
    });
    const { service, send, queue } = setup([{}]);
    send.mockRejectedValueOnce(canceled);
    await expect(service.request(sub)).rejects.toMatchObject({ status: 409 });
    expect(queue.enqueue).toHaveBeenCalledOnce();
    const cancelRecord = send.mock.calls[1][0];
    expect(cancelRecord).toBeInstanceOf(PutCommand);
    if (!(cancelRecord instanceof PutCommand)) throw new Error("Expected a cancellation record.");
    expect(cancelRecord.input.Item).toMatchObject({
      status: "cancelled",
      progress: "cancelled",
    });
    expect(cancelRecord.input.Item).not.toHaveProperty("accountId");
  });

  it("waits for short-lived staged-upload URLs to expire before cleanup starts", async () => {
    const client = new SQSClient({ region: "eu-west-1" });
    const send = vi.spyOn(client, "send").mockResolvedValue({} as never);
    const queue = new SqsDeletionQueue(
      "https://sqs.eu-west-1.amazonaws.com/123456789012/delete",
      client,
    );
    const jobId = randomUUID();
    await queue.enqueue(jobId);
    const command = send.mock.calls[0][0];
    expect(command).toBeInstanceOf(SendMessageCommand);
    if (!(command instanceof SendMessageCommand)) throw new Error("Expected an SQS command.");
    expect(command.input).toMatchObject({
      DelaySeconds: 600,
      MessageBody: JSON.stringify({ jobId }),
    });
  });

  it("deletes Cognito users idempotently using the stored verified email", async () => {
    const client = new CognitoIdentityProviderClient({ region: "eu-west-1" });
    const send = vi
      .spyOn(client, "send")
      .mockResolvedValueOnce({ Username: "cognito-username" } as never)
      .mockResolvedValueOnce({} as never);
    const identity = new CognitoDeletionIdentity("pool-id", client);
    await identity.deleteUser("musician@example.com");
    expect(send.mock.calls[0][0]).toBeInstanceOf(AdminGetUserCommand);
    expect(send.mock.calls[1][0]).toBeInstanceOf(AdminDeleteUserCommand);
    expect(send.mock.calls[1][0].input).toMatchObject({
      UserPoolId: "pool-id",
      Username: "cognito-username",
    });

    const alreadyDeleted = new CognitoIdentityProviderClient({ region: "eu-west-1" });
    vi.spyOn(alreadyDeleted, "send").mockRejectedValueOnce(
      Object.assign(new Error("Missing user"), { name: "UserNotFoundException" }),
    );
    await expect(
      new CognitoDeletionIdentity("pool-id", alreadyDeleted).deleteUser("musician@example.com"),
    ).resolves.toBeUndefined();
  });

  it("runs idempotent cleanup steps in order and completes the progress receipt", async () => {
    const sub = randomUUID();
    const jobId = randomUUID();
    const now = 1_800_000_000_000;
    const deletion = {
      getJob: vi.fn().mockResolvedValue({ accountId: sub, status: "queued" }),
      getAccount: vi.fn().mockResolvedValue({
        status: "deleting",
        email: "musician@example.com",
        deletionJobId: jobId,
        deletionRequestedAt: new Date(now - 600_000).toISOString(),
      }),
      updateProgress: vi.fn().mockResolvedValue(undefined),
      deleteAccountRecords: vi.fn().mockResolvedValue(undefined),
      complete: vi.fn().mockResolvedValue(undefined),
      fail: vi.fn().mockResolvedValue(undefined),
    };
    const drafts = { deleteAccountObjects: vi.fn().mockResolvedValue(undefined) };
    const identity = { deleteUser: vi.fn().mockResolvedValue(undefined) };
    const worker = new AccountDeletionWorker(deletion, drafts, identity, () => now);
    await worker.process(jobId);
    expect(deletion.getJob).toHaveBeenCalledWith(jobId);
    expect(deletion.getAccount).toHaveBeenCalledWith(sub);
    expect(deletion.deleteAccountRecords).toHaveBeenCalledWith(sub);
    expect(drafts.deleteAccountObjects).toHaveBeenCalledWith(sub);
    expect(identity.deleteUser).toHaveBeenCalledWith("musician@example.com");
    expect(deletion.complete).toHaveBeenCalledWith(jobId, sub);
    expect(deletion.fail).not.toHaveBeenCalled();
    expect(deletion.updateProgress.mock.calls.map(([, progress]) => progress)).toEqual([
      "removing-personal-data",
      "removing-drafts",
      "removing-identity",
    ]);
  });

  it("retains failed jobs for queue retry and does not clean before upload URLs expire", async () => {
    const sub = randomUUID();
    const jobId = randomUUID();
    const now = 1_800_000_000_000;
    const deletion = {
      getJob: vi.fn().mockResolvedValue({ accountId: sub, status: "failed" }),
      getAccount: vi.fn().mockResolvedValue({
        status: "deleting",
        email: "musician@example.com",
        deletionJobId: jobId,
        deletionRequestedAt: new Date(now - 1000).toISOString(),
      }),
      updateProgress: vi.fn().mockResolvedValue(undefined),
      deleteAccountRecords: vi.fn().mockResolvedValue(undefined),
      complete: vi.fn().mockResolvedValue(undefined),
      fail: vi.fn().mockResolvedValue(undefined),
    };
    const drafts = { deleteAccountObjects: vi.fn() };
    const identity = { deleteUser: vi.fn() };
    const worker = new AccountDeletionWorker(deletion, drafts, identity, () => now);
    await expect(worker.process(jobId)).rejects.toThrow("Upload URLs have not expired.");
    expect(drafts.deleteAccountObjects).not.toHaveBeenCalled();

    deletion.getAccount.mockResolvedValue({
      status: "deleting",
      email: "musician@example.com",
      deletionJobId: jobId,
      deletionRequestedAt: new Date(now - 600_000).toISOString(),
    });
    drafts.deleteAccountObjects.mockRejectedValueOnce(new Error("S3 unavailable"));
    await expect(worker.process(jobId)).rejects.toThrow("S3 unavailable");
    expect(deletion.fail).toHaveBeenCalledWith(jobId, sub);
  });
});
