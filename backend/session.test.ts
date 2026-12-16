import { randomUUID } from "node:crypto";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, GetCommand, TransactWriteCommand } from "@aws-sdk/lib-dynamodb";
import { describe, expect, it, vi } from "vitest";
import {
  SessionStore,
  sessionCookie,
  clearSessionCookie,
  readSessionCookie,
  csrfTokenForSession,
  verifyCsrf,
} from "./session";
import { tokenHash } from "./store";

const now = 1_800_000_000;

function setup(responses: unknown[] = []) {
  const db = DynamoDBDocumentClient.from(new DynamoDBClient({ region: "eu-west-1" }));
  const send = vi.spyOn(db, "send").mockImplementation(() => Promise.resolve(responses.shift()));
  return { store: new SessionStore("Concerts", db, () => now), send };
}

describe("server sessions", () => {
  it("creates random tokens but stores only their hash with an atomic deletion guard", async () => {
    const sub = randomUUID();
    const { store, send } = setup([{}, { Item: { status: "active", sessionVersion: 0 } }, {}]);
    const session = await store.create(sub, "musician@example.com");
    expect(session.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(session.expiresAt).toBeGreaterThan(now);
    expect(JSON.stringify(send.mock.calls[2][0].input)).not.toContain(session.token);
    expect(send.mock.calls[2][0].input).toMatchObject({
      TransactItems: [
        {
          ConditionCheck: {
            Key: { PK: `ACCOUNT#${sub}`, SK: "META" },
            ExpressionAttributeValues: { ":version": 0 },
          },
        },
        {
          Put: {
            Item: {
              PK: `SESSION#${tokenHash(session.token)}`,
              SK: "META",
              sub,
              sessionVersion: 0,
            },
          },
        },
        {
          Put: {
            Item: {
              PK: `ACCOUNT#${sub}`,
              SK: `SESSION#${tokenHash(session.token)}`,
              sessionKey: tokenHash(session.token),
            },
            ConditionExpression: "attribute_not_exists(PK)",
          },
        },
      ],
    });
    expect(send.mock.calls[0][0].input).toMatchObject({
      UpdateExpression: expect.stringContaining("email = :email"),
      ExpressionAttributeValues: expect.objectContaining({ ":email": "musician@example.com" }),
    });
  });

  it("rejects malformed, missing, expired and deleted-account sessions", async () => {
    const token = "A".repeat(43);
    const sub = randomUUID();
    const missing = setup([{}]);
    expect(await missing.store.read("bad")).toBeNull();
    expect(missing.send).not.toHaveBeenCalled();
    expect(await missing.store.read(token)).toBeNull();
    const expired = setup([{ Item: { sub, expiresAt: now } }]);
    expect(await expired.store.read(token)).toBeNull();
    const deleted = setup([
      { Item: { sub, expiresAt: now + 100 } },
      { Item: { status: "deleting" } },
    ]);
    expect(await deleted.store.read(token)).toBeNull();
    const valid = setup([
      { Item: { sub, expiresAt: now + 100, sessionVersion: 2 } },
      { Item: { status: "active", sessionVersion: 2 } },
    ]);
    expect(await valid.store.read(token)).toEqual({ sub, expiresAt: now + 100, sessionVersion: 2 });
    const reset = setup([
      { Item: { sub, expiresAt: now + 100, sessionVersion: 1 } },
      { Item: { status: "active", sessionVersion: 2 } },
    ]);
    expect(await reset.store.read(token)).toBeNull();
    expect(valid.send.mock.calls[0][0].input).toMatchObject({ ConsistentRead: true });
    expect(valid.send.mock.calls[1][0].input).toMatchObject({ ConsistentRead: true });
  });

  it("revokes both the hashed session and its account cleanup index", async () => {
    const token = "B".repeat(43);
    const sub = "00000000-0000-0000-0000-000000000001";
    const { store, send } = setup([{ Item: { sub } }, {}]);
    await store.revoke(token);
    expect(send.mock.calls[0][0]).toBeInstanceOf(GetCommand);
    expect(send.mock.calls[1][0]).toBeInstanceOf(TransactWriteCommand);
    expect(send.mock.calls[1][0].input).toMatchObject({
      TransactItems: [
        { Delete: { Key: { PK: `SESSION#${tokenHash(token)}`, SK: "META" } } },
        { Delete: { Key: { PK: `ACCOUNT#${sub}`, SK: `SESSION#${tokenHash(token)}` } } },
      ],
    });
  });

  it("refuses creation when the account deletion guard fails", async () => {
    const { store, send } = setup();
    send.mockRejectedValueOnce(new Error("Account is not active"));
    await expect(store.create(randomUUID())).rejects.toThrow("Account is not active");
    expect(send.mock.calls[0][0].input).toMatchObject({
      ConditionExpression: "attribute_not_exists(#status) OR #status = :active",
    });
  });

  it("increments the account session version to invalidate every prior session", async () => {
    const sub = randomUUID();
    const { store, send } = setup([{}]);
    await store.invalidateAll(sub);
    expect(send.mock.calls[0][0].input).toMatchObject({
      Key: { PK: `ACCOUNT#${sub}`, SK: "META" },
      UpdateExpression: expect.stringContaining("sessionVersion = if_not_exists"),
      ExpressionAttributeValues: { ":active": "active", ":zero": 0, ":one": 1 },
    });
  });

  it("uses secure host-only cookies and rejects ambiguous cookie headers", () => {
    const token = "C".repeat(43);
    expect(sessionCookie(token, 60, "prod")).toBe(
      `podiumpanda_session=${token}; Path=/; Max-Age=60; HttpOnly; Secure; SameSite=Lax`,
    );
    expect(sessionCookie(token, 60, "local")).not.toContain("Secure");
    expect(sessionCookie(token, 60, "dev")).toContain("Secure");
    expect(clearSessionCookie("prod")).toContain("Max-Age=0; HttpOnly; Secure; SameSite=Lax");
    expect(readSessionCookie([`other=value; podiumpanda_session=${token}`])).toBe(token);
    expect(
      readSessionCookie([`podiumpanda_session=${token}; podiumpanda_session=${token}`]),
    ).toBeNull();
    expect(readSessionCookie(["podiumpanda_session=invalid"])).toBeNull();
  });

  it("binds CSRF tokens to the session and requires an allowed origin", () => {
    const token = "C".repeat(43);
    const csrf = csrfTokenForSession(token);
    expect(csrf).not.toBe(token);
    expect(verifyCsrf("https://podiumpanda.com", csrf, token, ["https://podiumpanda.com"])).toBe(
      true,
    );
    expect(verifyCsrf("https://evil.example", csrf, token, ["https://podiumpanda.com"])).toBe(
      false,
    );
    expect(verifyCsrf(undefined, csrf, token, ["https://podiumpanda.com"])).toBe(false);
    expect(
      verifyCsrf("https://podiumpanda.com", undefined, token, ["https://podiumpanda.com"]),
    ).toBe(false);
    expect(
      verifyCsrf("https://podiumpanda.com", csrf, "D".repeat(43), ["https://podiumpanda.com"]),
    ).toBe(false);
    expect(verifyCsrf("https://podiumpanda.com", "x", token, ["https://podiumpanda.com"])).toBe(
      false,
    );
  });
});
