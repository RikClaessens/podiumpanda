import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  DynamoDBDocumentClient,
  GetCommand,
  TransactWriteCommand,
  UpdateCommand,
} from "@aws-sdk/lib-dynamodb";
import { z } from "zod";
import { cognitoSubSchema } from "../shared/personal.ts";
import { tokenHash } from "./store.ts";

const sessionToken = /^[A-Za-z0-9_-]{43}$/;
const sessionRecord = z.object({
  sub: z.string().min(1),
  expiresAt: z.number().int(),
  sessionVersion: z.number().int().nonnegative().default(0),
});
const sessionLifetime = 30 * 24 * 60 * 60;
const cookieName = "podiumpanda_session";
type Environment = "prod" | "dev" | "local";

export class SessionStore {
  private table: string;
  private db: DynamoDBDocumentClient;
  private now: () => number;

  constructor(
    table: string,
    db = DynamoDBDocumentClient.from(new DynamoDBClient({})),
    now: () => number = () => Math.floor(Date.now() / 1000),
  ) {
    this.table = table;
    this.db = db;
    this.now = now;
  }

  async create(sub: string, email?: string) {
    z.string().min(1).parse(sub);
    const userEmail = email === undefined ? undefined : z.email().parse(email);
    const token = randomBytes(32).toString("base64url");
    const hash = tokenHash(token);
    const expiresAt = this.now() + sessionLifetime;
    const updateValues: Record<string, string | number> = { ":active": "active", ":zero": 0 };
    let updateExpression =
      "SET #status = if_not_exists(#status, :active), sessionVersion = if_not_exists(sessionVersion, :zero)";
    if (userEmail) {
      updateExpression += ", email = :email";
      updateValues[":email"] = userEmail;
    }
    await this.db.send(
      new UpdateCommand({
        TableName: this.table,
        Key: { PK: `ACCOUNT#${sub}`, SK: "META" },
        UpdateExpression: updateExpression,
        ConditionExpression: "attribute_not_exists(#status) OR #status = :active",
        ExpressionAttributeNames: { "#status": "status" },
        ExpressionAttributeValues: updateValues,
      }),
    );
    const account = await this.db.send(
      new GetCommand({
        TableName: this.table,
        Key: { PK: `ACCOUNT#${sub}`, SK: "META" },
        ConsistentRead: true,
      }),
    );
    const sessionVersion = z.number().int().nonnegative().parse(account.Item?.sessionVersion);
    await this.db.send(
      new TransactWriteCommand({
        TransactItems: [
          {
            ConditionCheck: {
              TableName: this.table,
              Key: { PK: `ACCOUNT#${sub}`, SK: "META" },
              ConditionExpression: "#status = :active AND sessionVersion = :version",
              ExpressionAttributeNames: { "#status": "status" },
              ExpressionAttributeValues: { ":active": "active", ":version": sessionVersion },
            },
          },
          {
            Put: {
              TableName: this.table,
              Item: {
                PK: `SESSION#${hash}`,
                SK: "META",
                sub,
                expiresAt,
                sessionVersion,
              },
              ConditionExpression: "attribute_not_exists(PK)",
            },
          },
          {
            Put: {
              TableName: this.table,
              Item: {
                PK: `ACCOUNT#${sub}`,
                SK: `SESSION#${hash}`,
                sessionKey: hash,
                expiresAt,
              },
              ConditionExpression: "attribute_not_exists(PK)",
            },
          },
        ],
      }),
    );
    return { token, expiresAt };
  }

  async read(token: string) {
    if (!sessionToken.test(token)) return null;
    const result = await this.db.send(
      new GetCommand({
        TableName: this.table,
        Key: { PK: `SESSION#${tokenHash(token)}`, SK: "META" },
        ConsistentRead: true,
      }),
    );
    if (!result.Item) return null;
    const session = sessionRecord.parse(result.Item);
    if (session.expiresAt <= this.now()) return null;
    const account = await this.db.send(
      new GetCommand({
        TableName: this.table,
        Key: { PK: `ACCOUNT#${session.sub}`, SK: "META" },
        ConsistentRead: true,
      }),
    );
    return account.Item?.status === "active" &&
      (account.Item.sessionVersion ?? 0) === session.sessionVersion
      ? session
      : null;
  }

  async invalidateAll(sub: string) {
    z.string().min(1).parse(sub);
    await this.db.send(
      new UpdateCommand({
        TableName: this.table,
        Key: { PK: `ACCOUNT#${sub}`, SK: "META" },
        UpdateExpression:
          "SET #status = if_not_exists(#status, :active), sessionVersion = if_not_exists(sessionVersion, :zero) + :one",
        ConditionExpression: "attribute_not_exists(#status) OR #status = :active",
        ExpressionAttributeNames: { "#status": "status" },
        ExpressionAttributeValues: { ":active": "active", ":zero": 0, ":one": 1 },
      }),
    );
  }

  async revoke(token: string) {
    if (!sessionToken.test(token)) return;
    const hash = tokenHash(token);
    const result = await this.db.send(
      new GetCommand({
        TableName: this.table,
        Key: { PK: `SESSION#${hash}`, SK: "META" },
        ConsistentRead: true,
      }),
    );
    if (!result.Item) return;
    const sub = cognitoSubSchema.parse(result.Item.sub);
    await this.db.send(
      new TransactWriteCommand({
        TransactItems: [
          {
            Delete: {
              TableName: this.table,
              Key: { PK: `SESSION#${hash}`, SK: "META" },
            },
          },
          {
            Delete: {
              TableName: this.table,
              Key: { PK: `ACCOUNT#${sub}`, SK: `SESSION#${hash}` },
            },
          },
        ],
      }),
    );
  }
}

export function sessionCookie(token: string, maxAge: number, environment: Environment) {
  if (!sessionToken.test(token)) throw new Error("Invalid session token.");
  if (!Number.isSafeInteger(maxAge) || maxAge <= 0) throw new Error("Invalid session lifetime.");
  return `${cookieName}=${token}; Path=/; Max-Age=${maxAge}; HttpOnly; ${environment === "local" ? "" : "Secure; "}SameSite=Lax`;
}

export function clearSessionCookie(environment: Environment) {
  return `${cookieName}=; Path=/; Max-Age=0; HttpOnly; ${environment === "local" ? "" : "Secure; "}SameSite=Lax`;
}

export function readSessionCookie(cookies: string[] | undefined) {
  const matches = (cookies ?? [])
    .flatMap((header) => header.split(";"))
    .map((part) => part.trim())
    .filter((part) => part.startsWith(`${cookieName}=`));
  if (matches.length !== 1) return null;
  const token = matches[0].slice(cookieName.length + 1);
  return sessionToken.test(token) ? token : null;
}

export function csrfTokenForSession(token: string) {
  if (!sessionToken.test(token)) throw new Error("Invalid session token.");
  return createHash("sha256").update("podiumpanda-csrf:").update(token).digest("base64url");
}

export function verifyCsrf(
  origin: string | undefined,
  csrf: string | undefined,
  token: string,
  allowedOrigins: readonly string[],
) {
  if (!origin || !allowedOrigins.includes(origin) || !csrf || !sessionToken.test(token))
    return false;
  const expected = Buffer.from(csrfTokenForSession(token));
  const actual = Buffer.from(csrf);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
