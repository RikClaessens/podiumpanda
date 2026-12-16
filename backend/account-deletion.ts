import { randomBytes, randomUUID } from "node:crypto";
import type { SQSEvent, SQSBatchResponse } from "aws-lambda";
import {
  AdminDeleteUserCommand,
  AdminGetUserCommand,
  CognitoIdentityProviderClient,
} from "@aws-sdk/client-cognito-identity-provider";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  BatchWriteCommand,
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
  TransactWriteCommand,
  type BatchWriteCommandInput,
} from "@aws-sdk/lib-dynamodb";
import { SendMessageCommand, SQSClient } from "@aws-sdk/client-sqs";
import { z } from "zod";
import { cognitoSubSchema } from "../shared/personal.ts";
import { DraftStore } from "./drafts.ts";
import { HttpError, tokenHash, validToken } from "./store.ts";

const receiptToken = /^[A-Za-z0-9_-]{43}$/;
const jobStatus = z.enum(["queued", "in_progress", "completed", "failed", "cancelled"]);
const jobProgress = z.enum([
  "queued",
  "removing-personal-data",
  "removing-drafts",
  "revoking-sessions",
  "removing-identity",
  "completed",
  "failed",
  "cancelled",
]);

export type DeletionQueue = { enqueue: (jobId: string) => Promise<void> };
export type DeletionJob = {
  accountId?: string;
  status: z.infer<typeof jobStatus>;
  progress: z.infer<typeof jobProgress>;
};
export type DeletionAccount = {
  status: "active" | "deleting" | "deleted";
  email?: string;
  deletionJobId?: string;
  deletionRequestedAt?: string;
};

export class SqsDeletionQueue implements DeletionQueue {
  private queueUrl: string;
  private client: SQSClient;

  constructor(queueUrl: string, client = new SQSClient({})) {
    this.queueUrl = z.string().url().parse(queueUrl);
    this.client = client;
  }

  async enqueue(jobId: string) {
    await this.client.send(
      new SendMessageCommand({
        QueueUrl: this.queueUrl,
        DelaySeconds: 600,
        MessageBody: JSON.stringify({ jobId: z.uuid().parse(jobId) }),
      }),
    );
  }
}

export class AccountDeletionService {
  private table: string;
  private queue?: DeletionQueue;
  private db: DynamoDBDocumentClient;

  constructor(
    table: string,
    queue?: DeletionQueue,
    db = DynamoDBDocumentClient.from(new DynamoDBClient({}), {
      marshallOptions: { removeUndefinedValues: true },
    }),
  ) {
    this.table = z.string().min(1).parse(table);
    this.queue = queue;
    this.db = db;
  }

  async request(sub: string) {
    const accountId = cognitoSubSchema.parse(sub);
    if (!this.queue) throw new Error("Account deletion queue must be configured.");
    const jobId = randomUUID();
    const receipt = randomBytes(32).toString("base64url");
    const receiptHash = tokenHash(receipt);

    await this.queue.enqueue(jobId);
    try {
      await this.db.send(
        new TransactWriteCommand({
          TransactItems: [
            {
              Update: {
                TableName: this.table,
                Key: { PK: `ACCOUNT#${accountId}`, SK: "META" },
                UpdateExpression:
                  "SET #status = :deleting, sessionVersion = if_not_exists(sessionVersion, :zero) + :one, deletionJobId = :jobId, deletionRequestedAt = :requestedAt, deletionProgress = :queued",
                ConditionExpression: "#status = :active",
                ExpressionAttributeNames: { "#status": "status" },
                ExpressionAttributeValues: {
                  ":active": "active",
                  ":deleting": "deleting",
                  ":zero": 0,
                  ":one": 1,
                  ":jobId": jobId,
                  ":requestedAt": new Date().toISOString(),
                  ":queued": "queued",
                },
              },
            },
            {
              Put: {
                TableName: this.table,
                Item: {
                  PK: `DELETION#${jobId}`,
                  SK: "META",
                  accountId,
                  receiptHash,
                  status: "queued",
                  progress: "queued",
                },
                ConditionExpression: "attribute_not_exists(PK)",
              },
            },
          ],
        }),
      );
    } catch (error) {
      if (!(error instanceof Error) || error.name !== "TransactionCanceledException") throw error;
      await this.db.send(
        new PutCommand({
          TableName: this.table,
          Item: {
            PK: `DELETION#${jobId}`,
            SK: "META",
            status: "cancelled",
            progress: "cancelled",
          },
          ConditionExpression: "attribute_not_exists(PK)",
        }),
      );
      throw new HttpError(409, "Account deletion is already in progress or unavailable.");
    }

    return { jobId, receipt };
  }

  async getJob(jobId: string): Promise<DeletionJob | null> {
    const id = z.uuid().parse(jobId);
    const result = await this.db.send(
      new GetCommand({
        TableName: this.table,
        Key: { PK: `DELETION#${id}`, SK: "META" },
        ConsistentRead: true,
      }),
    );
    if (!result.Item) return null;
    return z
      .object({
        accountId: cognitoSubSchema.optional(),
        status: jobStatus,
        progress: jobProgress,
      })
      .parse(result.Item);
  }

  async getAccount(sub: string): Promise<DeletionAccount | null> {
    const accountId = cognitoSubSchema.parse(sub);
    const result = await this.db.send(
      new GetCommand({
        TableName: this.table,
        Key: { PK: `ACCOUNT#${accountId}`, SK: "META" },
        ConsistentRead: true,
      }),
    );
    if (!result.Item) return null;
    return z
      .object({
        status: z.enum(["active", "deleting", "deleted"]),
        email: z.email().optional(),
        deletionJobId: z.uuid().optional(),
        deletionRequestedAt: z.iso.datetime().optional(),
      })
      .parse(result.Item);
  }

  async updateProgress(jobId: string, progress: z.infer<typeof jobProgress>) {
    const job = await this.getJob(jobId);
    if (!job?.accountId) throw new Error("Account deletion job is unavailable.");
    await this.db.send(
      new TransactWriteCommand({
        TransactItems: [
          {
            Update: {
              TableName: this.table,
              Key: { PK: `DELETION#${jobId}`, SK: "META" },
              UpdateExpression: "SET #status = :inProgress, progress = :progress",
              ConditionExpression: "accountId = :accountId",
              ExpressionAttributeNames: { "#status": "status" },
              ExpressionAttributeValues: {
                ":inProgress": "in_progress",
                ":progress": progress,
                ":accountId": job.accountId,
              },
            },
          },
          {
            Update: {
              TableName: this.table,
              Key: { PK: `ACCOUNT#${job.accountId}`, SK: "META" },
              UpdateExpression: "SET deletionProgress = :progress",
              ConditionExpression: "#status = :deleting AND deletionJobId = :jobId",
              ExpressionAttributeNames: { "#status": "status" },
              ExpressionAttributeValues: {
                ":deleting": "deleting",
                ":jobId": jobId,
                ":progress": progress,
              },
            },
          },
        ],
      }),
    );
  }

  async deleteAccountRecords(sub: string) {
    const accountId = cognitoSubSchema.parse(sub);
    let startKey: Record<string, unknown> | undefined;
    do {
      const result = await this.db.send(
        new QueryCommand({
          TableName: this.table,
          KeyConditionExpression: "PK = :pk",
          ExpressionAttributeValues: { ":pk": `ACCOUNT#${accountId}` },
          ConsistentRead: true,
          ExclusiveStartKey: startKey,
        }),
      );
      const items = result.Items ?? [];
      const sessions = items
        .filter((item) => typeof item.SK === "string" && item.SK.startsWith("SESSION#"))
        .map((item) => {
          const hash = z
            .string()
            .regex(/^[a-f0-9]{64}$/)
            .parse(item.sessionKey);
          return { PK: `SESSION#${hash}`, SK: "META" };
        });
      await this.deleteKeys(sessions);
      await this.deleteKeys(
        items
          .filter((item) => item.SK !== "META")
          .map(({ PK, SK }) => ({ PK: z.string().parse(PK), SK: z.string().parse(SK) })),
      );
      startKey = result.LastEvaluatedKey;
    } while (startKey);
  }

  async complete(jobId: string, sub: string) {
    const accountId = cognitoSubSchema.parse(sub);
    await this.db.send(
      new TransactWriteCommand({
        TransactItems: [
          {
            Update: {
              TableName: this.table,
              Key: { PK: `ACCOUNT#${accountId}`, SK: "META" },
              UpdateExpression:
                "SET #status = :deleted, deletionProgress = :completed REMOVE email, deletionRequestedAt",
              ConditionExpression: "#status = :deleting AND deletionJobId = :jobId",
              ExpressionAttributeNames: { "#status": "status" },
              ExpressionAttributeValues: {
                ":deleting": "deleting",
                ":deleted": "deleted",
                ":completed": "completed",
                ":jobId": jobId,
              },
            },
          },
          {
            Update: {
              TableName: this.table,
              Key: { PK: `DELETION#${jobId}`, SK: "META" },
              UpdateExpression: "SET #status = :completed, progress = :completed REMOVE accountId",
              ConditionExpression: "accountId = :accountId",
              ExpressionAttributeNames: { "#status": "status" },
              ExpressionAttributeValues: {
                ":completed": "completed",
                ":accountId": accountId,
              },
            },
          },
        ],
      }),
    );
  }

  async fail(jobId: string, sub: string) {
    const accountId = cognitoSubSchema.parse(sub);
    await this.db.send(
      new TransactWriteCommand({
        TransactItems: [
          {
            Update: {
              TableName: this.table,
              Key: { PK: `DELETION#${jobId}`, SK: "META" },
              UpdateExpression: "SET #status = :failed, progress = :failed",
              ConditionExpression: "accountId = :accountId",
              ExpressionAttributeNames: { "#status": "status" },
              ExpressionAttributeValues: { ":failed": "failed", ":accountId": accountId },
            },
          },
          {
            Update: {
              TableName: this.table,
              Key: { PK: `ACCOUNT#${accountId}`, SK: "META" },
              UpdateExpression: "SET deletionProgress = :failed",
              ConditionExpression: "#status = :deleting AND deletionJobId = :jobId",
              ExpressionAttributeNames: { "#status": "status" },
              ExpressionAttributeValues: {
                ":deleting": "deleting",
                ":jobId": jobId,
                ":failed": "failed",
              },
            },
          },
        ],
      }),
    );
  }

  async readReceipt(jobId: string, receipt: string | undefined) {
    const id = z.uuid().parse(jobId);
    if (!receipt || !receiptToken.test(receipt))
      throw new HttpError(404, "Deletion status was not found.");
    const result = await this.db.send(
      new GetCommand({
        TableName: this.table,
        Key: { PK: `DELETION#${id}`, SK: "META" },
        ConsistentRead: true,
      }),
    );
    const item = result.Item;
    if (!item || typeof item.receiptHash !== "string" || !validToken(receipt, item.receiptHash))
      throw new HttpError(404, "Deletion status was not found.");
    return {
      status: jobStatus.parse(item.status),
      progress: jobProgress.parse(item.progress),
    };
  }

  async retry(jobId: string, receipt: string | undefined) {
    const id = z.uuid().parse(jobId);
    if (!receipt || !receiptToken.test(receipt))
      throw new HttpError(404, "Deletion status was not found.");
    const job = await this.db.send(
      new GetCommand({
        TableName: this.table,
        Key: { PK: `DELETION#${id}`, SK: "META" },
        ConsistentRead: true,
      }),
    );
    const item = job.Item;
    if (!item || typeof item.receiptHash !== "string" || !validToken(receipt, item.receiptHash))
      throw new HttpError(404, "Deletion status was not found.");
    const status = jobStatus.parse(item.status);
    const progress = jobProgress.parse(item.progress);
    if (status !== "failed") return { status, progress };
    if (!this.queue) throw new Error("Account deletion queue must be configured.");
    const accountId = cognitoSubSchema.parse(item.accountId);
    await this.queue.enqueue(id);
    try {
      await this.db.send(
        new TransactWriteCommand({
          TransactItems: [
            {
              Update: {
                TableName: this.table,
                Key: { PK: `DELETION#${id}`, SK: "META" },
                UpdateExpression: "SET #status = :queued, progress = :queued",
                ConditionExpression: "#status = :failed AND accountId = :accountId",
                ExpressionAttributeNames: { "#status": "status" },
                ExpressionAttributeValues: {
                  ":failed": "failed",
                  ":queued": "queued",
                  ":accountId": accountId,
                },
              },
            },
            {
              Update: {
                TableName: this.table,
                Key: { PK: `ACCOUNT#${accountId}`, SK: "META" },
                UpdateExpression: "SET deletionProgress = :queued",
                ConditionExpression: "#status = :deleting AND deletionJobId = :jobId",
                ExpressionAttributeNames: { "#status": "status" },
                ExpressionAttributeValues: {
                  ":deleting": "deleting",
                  ":jobId": id,
                  ":queued": "queued",
                },
              },
            },
          ],
        }),
      );
    } catch (error) {
      if (!(error instanceof Error) || error.name !== "TransactionCanceledException") throw error;
      return this.readReceipt(id, receipt);
    }
    return { status: "queued" as const, progress: "queued" as const };
  }

  private async deleteKeys(keys: { PK: string; SK: string }[]) {
    for (let offset = 0; offset < keys.length; offset += 25) {
      let pending: NonNullable<BatchWriteCommandInput["RequestItems"]>[string] = keys
        .slice(offset, offset + 25)
        .map((Key) => ({ DeleteRequest: { Key } }));
      for (let attempt = 0; pending.length > 0 && attempt < 6; attempt++) {
        const result = await this.db.send(
          new BatchWriteCommand({
            RequestItems: { [this.table]: pending },
          }),
        );
        pending = result.UnprocessedItems?.[this.table] ?? [];
        if (pending.length > 0)
          await new Promise((resolve) => setTimeout(resolve, 50 * 2 ** attempt));
      }
      if (pending.length > 0) throw new Error("DynamoDB did not delete all account records.");
    }
  }
}

type DeletionWorkerStore = Pick<
  AccountDeletionService,
  "getJob" | "getAccount" | "updateProgress" | "deleteAccountRecords" | "complete" | "fail"
>;
type DraftCleanup = Pick<DraftStore, "deleteAccountObjects">;
type DeletionIdentity = { deleteUser: (email: string) => Promise<void> };

export class AccountDeletionWorker {
  private deletion: DeletionWorkerStore;
  private drafts: DraftCleanup;
  private identity: DeletionIdentity;
  private now: () => number;

  constructor(
    deletion: DeletionWorkerStore,
    drafts: DraftCleanup,
    identity: DeletionIdentity,
    now: () => number = () => Date.now(),
  ) {
    this.deletion = deletion;
    this.drafts = drafts;
    this.identity = identity;
    this.now = now;
  }

  async process(jobId: string) {
    const job = await this.deletion.getJob(jobId);
    if (!job) throw new Error("Account deletion job is not available yet.");
    if (job.status === "completed" || job.status === "cancelled") return;
    if (!job.accountId) throw new Error("Account deletion job has no account.");
    const accountId = job.accountId;
    const account = await this.deletion.getAccount(accountId);
    if (
      !account ||
      account.status !== "deleting" ||
      account.deletionJobId !== jobId ||
      !account.email ||
      !account.deletionRequestedAt
    )
      throw new Error("Account deletion state is incomplete.");
    const requestedAt = Date.parse(account.deletionRequestedAt);
    if (!Number.isFinite(requestedAt) || this.now() - requestedAt < 9 * 60 * 1000)
      throw new Error("Upload URLs have not expired.");

    try {
      await this.deletion.updateProgress(jobId, "removing-personal-data");
      await this.deletion.deleteAccountRecords(accountId);
      await this.deletion.updateProgress(jobId, "removing-drafts");
      await this.drafts.deleteAccountObjects(accountId);
      await this.deletion.updateProgress(jobId, "removing-identity");
      await this.identity.deleteUser(account.email);
      await this.deletion.complete(jobId, accountId);
    } catch (error) {
      try {
        await this.deletion.fail(jobId, accountId);
      } catch (markError) {
        console.error("Could not record account deletion failure", {
          jobId,
          error: markError instanceof Error ? markError.name : "UnknownError",
        });
      }
      throw error;
    }
  }
}

export class CognitoDeletionIdentity implements DeletionIdentity {
  private userPoolId: string;
  private client: CognitoIdentityProviderClient;

  constructor(userPoolId: string, client = new CognitoIdentityProviderClient({})) {
    this.userPoolId = z.string().min(1).parse(userPoolId);
    this.client = client;
  }

  async deleteUser(email: string) {
    let username = z.email().parse(email);
    try {
      const user = await this.client.send(
        new AdminGetUserCommand({ UserPoolId: this.userPoolId, Username: username }),
      );
      username = user.Username ?? username;
    } catch (error) {
      if (error instanceof Error && error.name === "UserNotFoundException") return;
      throw error;
    }
    try {
      await this.client.send(
        new AdminDeleteUserCommand({ UserPoolId: this.userPoolId, Username: username }),
      );
    } catch (error) {
      if (error instanceof Error && error.name === "UserNotFoundException") return;
      throw error;
    }
  }
}

export async function deletionWorker(event: SQSEvent): Promise<SQSBatchResponse> {
  const table = process.env.TABLE_NAME;
  const bucket = process.env.DRAFT_BUCKET;
  const userPoolId = process.env.USER_POOL_ID;
  if (!table || !bucket || !userPoolId)
    throw new Error("Deletion worker configuration is missing.");
  const deletion = new AccountDeletionService(
    table,
    undefined,
    DynamoDBDocumentClient.from(new DynamoDBClient({}), {
      marshallOptions: { removeUndefinedValues: true },
    }),
  );
  const worker = new AccountDeletionWorker(
    deletion,
    new DraftStore(bucket),
    new CognitoDeletionIdentity(userPoolId),
  );
  const batchItemFailures: SQSBatchResponse["batchItemFailures"] = [];
  for (const record of event.Records) {
    try {
      const payload = z.object({ jobId: z.uuid() }).parse(JSON.parse(record.body));
      await worker.process(payload.jobId);
    } catch (error) {
      console.error("Account deletion job failed", {
        messageId: record.messageId,
        error: error instanceof Error ? error.name : "UnknownError",
      });
      batchItemFailures.push({ itemIdentifier: record.messageId });
    }
  }
  return { batchItemFailures };
}
