import { randomBytes, randomUUID } from "node:crypto";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
  TransactWriteCommand,
} from "@aws-sdk/lib-dynamodb";
import { z } from "zod";
import {
  cognitoSubSchema,
  draftKindSchema,
  settingSchema,
  shortcutSchema,
  type PersonalSetting,
  type Shortcut,
} from "../shared/personal.ts";
import { HttpError, tokenHash, validToken } from "./store.ts";

export class PersonalStore {
  private table: string;
  private db: DynamoDBDocumentClient;

  constructor(
    table: string,
    db = DynamoDBDocumentClient.from(new DynamoDBClient({}), {
      marshallOptions: { removeUndefinedValues: true },
    }),
  ) {
    this.table = table;
    this.db = db;
  }

  private accountKey(sub: string) {
    return this.ownerKey({ scope: "account", id: sub });
  }

  private ownerKey(owner: { scope: "account" | "anonymous"; id: string }) {
    const id = (owner.scope === "account" ? cognitoSubSchema : z.uuid()).parse(owner.id);
    const prefix = owner.scope === "account" ? "ACCOUNT" : "ANON";
    return { PK: `${prefix}#${id}`, SK: "META" };
  }

  private async requireActiveAccount(sub: string) {
    const account = await this.db.send(
      new GetCommand({
        TableName: this.table,
        Key: this.accountKey(sub),
        ConsistentRead: true,
      }),
    );
    if (account.Item?.status !== "active")
      throw new HttpError(409, "This account is being removed or is no longer available.");
  }

  async listShortcuts(sub: string): Promise<Shortcut[]> {
    await this.requireActiveAccount(sub);
    const result = await this.db.send(
      new QueryCommand({
        TableName: this.table,
        KeyConditionExpression: "PK = :pk AND begins_with(SK, :prefix)",
        ExpressionAttributeValues: { ":pk": this.accountKey(sub).PK, ":prefix": "SHORTCUT#" },
        ConsistentRead: true,
      }),
    );
    return (result.Items ?? []).map((item) => shortcutSchema.parse(item));
  }

  async getShortcut(sub: string, id: string): Promise<Shortcut> {
    const item = await this.getRecord(sub, `SHORTCUT#${z.uuid().parse(id)}`);
    return shortcutSchema.parse(item);
  }

  async putShortcut(sub: string, input: unknown): Promise<Shortcut> {
    const shortcut = shortcutSchema.parse(input);
    await this.putRecord(sub, `SHORTCUT#${shortcut.id}`, shortcut);
    return shortcut;
  }

  async putShortcutIfAbsent(sub: string, input: unknown): Promise<boolean> {
    const shortcut = shortcutSchema.parse(input);
    return this.putRecordIfAbsent(sub, `SHORTCUT#${shortcut.id}`, shortcut);
  }

  async deleteShortcut(sub: string, id: string) {
    return this.deleteRecord(sub, `SHORTCUT#${z.uuid().parse(id)}`);
  }

  async listSettings(sub: string): Promise<PersonalSetting[]> {
    await this.requireActiveAccount(sub);
    const result = await this.db.send(
      new QueryCommand({
        TableName: this.table,
        KeyConditionExpression: "PK = :pk AND begins_with(SK, :prefix)",
        ExpressionAttributeValues: { ":pk": this.accountKey(sub).PK, ":prefix": "SETTING#" },
        ConsistentRead: true,
      }),
    );
    return (result.Items ?? []).map((item) => settingSchema.parse(item));
  }

  async getSetting(sub: string, key: string): Promise<PersonalSetting> {
    const setting = settingSchema.parse({ key, value: "" });
    const item = await this.getRecord(sub, `SETTING#${setting.key}`);
    return settingSchema.parse(item);
  }

  async putSetting(sub: string, input: unknown): Promise<PersonalSetting> {
    const setting = settingSchema.parse(input);
    await this.putRecord(sub, `SETTING#${setting.key}`, setting);
    return setting;
  }

  async putSettingIfAbsent(sub: string, input: unknown): Promise<boolean> {
    const setting = settingSchema.parse(input);
    return this.putRecordIfAbsent(sub, `SETTING#${setting.key}`, setting);
  }

  async deleteSetting(sub: string, key: string) {
    const setting = settingSchema.parse({ key, value: "" });
    return this.deleteRecord(sub, `SETTING#${setting.key}`);
  }

  async getDraftPointer(owner: { scope: "account" | "anonymous"; id: string }, kind: string) {
    const draftKind = draftKindSchema.parse(kind);
    const ownerKey = this.ownerKey(owner);
    const account = await this.db.send(
      new GetCommand({
        TableName: this.table,
        Key: ownerKey,
        ConsistentRead: true,
      }),
    );
    if (account.Item?.status !== "active")
      throw new HttpError(409, "This account is being removed or is no longer available.");
    const result = await this.db.send(
      new GetCommand({
        TableName: this.table,
        Key: { PK: ownerKey.PK, SK: `DRAFT#${draftKind}` },
        ConsistentRead: true,
      }),
    );
    if (!result.Item) return null;
    return z.object({ versionId: z.uuid() }).parse(result.Item);
  }

  async putDraftPointer(
    owner: { scope: "account" | "anonymous"; id: string },
    kind: string,
    versionId: string,
  ) {
    const draftKind = draftKindSchema.parse(kind);
    const version = z.uuid().parse(versionId);
    const ownerKey = this.ownerKey(owner);
    await this.db.send(
      new TransactWriteCommand({
        TransactItems: [
          {
            ConditionCheck: {
              TableName: this.table,
              Key: ownerKey,
              ConditionExpression: "#status = :active",
              ExpressionAttributeNames: { "#status": "status" },
              ExpressionAttributeValues: { ":active": "active" },
            },
          },
          {
            Update: {
              TableName: this.table,
              Key: { PK: ownerKey.PK, SK: `DRAFT#${draftKind}` },
              UpdateExpression: "SET versionId = :version, updatedAt = :updatedAt",
              ExpressionAttributeValues: {
                ":version": version,
                ":updatedAt": new Date().toISOString(),
              },
            },
          },
        ],
      }),
    );
  }

  async putDraftPointerIfAbsent(
    owner: { scope: "account" | "anonymous"; id: string },
    kind: string,
    versionId: string,
  ): Promise<boolean> {
    const draftKind = draftKindSchema.parse(kind);
    const version = z.uuid().parse(versionId);
    const ownerKey = this.ownerKey(owner);
    try {
      await this.db.send(
        new TransactWriteCommand({
          TransactItems: [
            {
              ConditionCheck: {
                TableName: this.table,
                Key: ownerKey,
                ConditionExpression: "#status = :active",
                ExpressionAttributeNames: { "#status": "status" },
                ExpressionAttributeValues: { ":active": "active" },
              },
            },
            {
              Update: {
                TableName: this.table,
                Key: { PK: ownerKey.PK, SK: `DRAFT#${draftKind}` },
                UpdateExpression: "SET versionId = :version, updatedAt = :updatedAt",
                ConditionExpression: "attribute_not_exists(versionId)",
                ExpressionAttributeValues: {
                  ":version": version,
                  ":updatedAt": new Date().toISOString(),
                },
              },
            },
          ],
        }),
      );
      return true;
    } catch (error) {
      if (!(error instanceof Error) || error.name !== "TransactionCanceledException") throw error;
      const current = await this.getDraftPointer(owner, draftKind);
      if (current) return false;
      throw error;
    }
  }

  async createAnonymousOwner() {
    const ownerId = randomUUID();
    const secret = randomBytes(32).toString("base64url");
    await this.db.send(
      new PutCommand({
        TableName: this.table,
        Item: {
          PK: `ANON#${ownerId}`,
          SK: "META",
          status: "active",
          secretHash: tokenHash(secret),
        },
        ConditionExpression: "attribute_not_exists(PK)",
      }),
    );
    return { ownerId, secret };
  }

  async authenticateAnonymousOwner(ownerId: string, authorization: string | undefined) {
    const parsedId = z.uuid().safeParse(ownerId);
    const match = /^Anonymous ([A-Za-z0-9_-]{43})$/.exec(authorization ?? "");
    if (!parsedId.success || !match) throw new HttpError(401, "Anonymous access is invalid.");
    const result = await this.db.send(
      new GetCommand({
        TableName: this.table,
        Key: { PK: `ANON#${parsedId.data}`, SK: "META" },
        ConsistentRead: true,
      }),
    );
    const hash = result.Item?.secretHash;
    if (result.Item?.status !== "active" || typeof hash !== "string" || !validToken(match[1], hash))
      throw new HttpError(401, "Anonymous access is invalid.");
    return { ownerId: parsedId.data };
  }

  private async getRecord(sub: string, sk: string) {
    await this.requireActiveAccount(sub);
    const result = await this.db.send(
      new GetCommand({
        TableName: this.table,
        Key: { PK: this.accountKey(sub).PK, SK: sk },
        ConsistentRead: true,
      }),
    );
    if (!result.Item) throw new HttpError(404, "Personal data was not found.");
    return result.Item;
  }

  private async putRecord(sub: string, sk: string, data: object) {
    const accountKey = this.accountKey(sub);
    await this.db.send(
      new TransactWriteCommand({
        TransactItems: [
          {
            ConditionCheck: {
              TableName: this.table,
              Key: accountKey,
              ConditionExpression: "#status = :active",
              ExpressionAttributeNames: { "#status": "status" },
              ExpressionAttributeValues: { ":active": "active" },
            },
          },
          {
            Put: {
              TableName: this.table,
              Item: { PK: accountKey.PK, SK: sk, ...data },
            },
          },
        ],
      }),
    );
  }

  private async putRecordIfAbsent(sub: string, sk: string, data: object): Promise<boolean> {
    const accountKey = this.accountKey(sub);
    try {
      await this.db.send(
        new TransactWriteCommand({
          TransactItems: [
            {
              ConditionCheck: {
                TableName: this.table,
                Key: accountKey,
                ConditionExpression: "#status = :active",
                ExpressionAttributeNames: { "#status": "status" },
                ExpressionAttributeValues: { ":active": "active" },
              },
            },
            {
              Put: {
                TableName: this.table,
                Item: { PK: accountKey.PK, SK: sk, ...data },
                ConditionExpression: "attribute_not_exists(PK)",
              },
            },
          ],
        }),
      );
      return true;
    } catch (error) {
      if (!(error instanceof Error) || error.name !== "TransactionCanceledException") throw error;
      const account = await this.db.send(
        new GetCommand({
          TableName: this.table,
          Key: accountKey,
          ConsistentRead: true,
        }),
      );
      if (account.Item?.status !== "active")
        throw new HttpError(409, "This account is being removed or is no longer available.");
      const current = await this.db.send(
        new GetCommand({
          TableName: this.table,
          Key: { PK: accountKey.PK, SK: sk },
          ConsistentRead: true,
        }),
      );
      if (current.Item) return false;
      throw error;
    }
  }

  private async deleteRecord(sub: string, sk: string) {
    const accountKey = this.accountKey(sub);
    await this.db.send(
      new TransactWriteCommand({
        TransactItems: [
          {
            ConditionCheck: {
              TableName: this.table,
              Key: accountKey,
              ConditionExpression: "#status = :active",
              ExpressionAttributeNames: { "#status": "status" },
              ExpressionAttributeValues: { ":active": "active" },
            },
          },
          {
            Delete: { TableName: this.table, Key: { PK: accountKey.PK, SK: sk } },
          },
        ],
      }),
    );
    return { ok: true };
  }
}
