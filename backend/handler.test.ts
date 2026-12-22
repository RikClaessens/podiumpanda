import type { APIGatewayProxyEventV2 } from "aws-lambda";
import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { createHandler } from "./handler";
import { HttpError } from "./store";
import { csrfTokenForSession } from "./session";
import { fixture } from "../shared/test-fixtures";

function event(
  method: string,
  path: string,
  body?: string,
  token?: string,
): APIGatewayProxyEventV2 {
  return {
    version: "2.0",
    routeKey: "$default",
    rawPath: path,
    rawQueryString: "",
    headers: token ? { authorization: `Bearer ${token}` } : {},
    requestContext: {
      accountId: "test",
      apiId: "test",
      domainName: "test",
      domainPrefix: "test",
      requestId: "test",
      routeKey: "$default",
      stage: "$default",
      time: "",
      timeEpoch: 0,
      http: { method, path, protocol: "HTTP/1.1", sourceIp: "127.0.0.1", userAgent: "test" },
    },
    body,
    isBase64Encoded: false,
  };
}

function store() {
  return {
    create: vi.fn().mockResolvedValue({ id: randomUUID(), key: "a".repeat(43) }),
    read: vi.fn().mockResolvedValue(fixture()),
    edit: vi.fn().mockResolvedValue(fixture()),
    history: vi.fn().mockResolvedValue([]),
    undo: vi.fn().mockResolvedValue(fixture()),
    createGroup: vi.fn().mockResolvedValue({ id: randomUUID(), key: "a".repeat(43) }),
    readGroup: vi.fn(),
    shareGroupView: vi.fn(),
    readGroupView: vi.fn(),
    editGroup: vi.fn(),
    createGroupConcert: vi.fn(),
    shareRunSheet: vi.fn(),
    readRunSheet: vi.fn(),
    shareHelp: vi.fn(),
    readHelp: vi.fn(),
    signUpHelp: vi.fn(),
  };
}

describe("HTTP concert interface", () => {
  it("routes the scoped helping hands link and validates sign-up requests", async () => {
    const db = store();
    const id = randomUUID();
    const key = "a".repeat(43);
    const roleId = randomUUID();
    const signup = { expectedRevision: 1, name: "Alex", roleIds: [roleId] };
    db.shareHelp.mockResolvedValue({ key });
    db.readHelp.mockResolvedValue({ title: "Concert" });
    db.signUpHelp.mockResolvedValue({ title: "Concert" });
    const handler = createHandler(db);
    expect(
      (await handler(event("POST", `/api/concerts/${id}/help-share`, undefined, key))).statusCode,
    ).toBe(200);
    expect((await handler(event("GET", `/api/help/${id}`, undefined, key))).statusCode).toBe(200);
    expect(
      (await handler(event("PATCH", `/api/help/${id}`, JSON.stringify(signup), key))).statusCode,
    ).toBe(200);
    expect(db.signUpHelp).toHaveBeenCalledWith(id, key, signup);
    expect(
      (
        await handler(
          event("PATCH", `/api/help/${id}`, JSON.stringify({ ...signup, roleIds: ["bad"] }), key),
        )
      ).statusCode,
    ).toBe(400);
    expect((await handler(event("POST", `/api/help/${id}`, undefined, key))).statusCode).toBe(405);
    expect((await handler(event("GET", `/api/help/${id}`))).statusCode).toBe(401);
  });

  it("only creates group view links via the editor route and only reads the view route", async () => {
    const db = store();
    const id = randomUUID();
    const key = "a".repeat(43);
    db.shareGroupView.mockResolvedValue({ key: "b".repeat(43) });
    db.readGroupView.mockResolvedValue({ group: {}, concerts: [] });
    const handler = createHandler(db);
    expect(
      (await handler(event("POST", `/api/groups/${id}/view-share`, undefined, key))).statusCode,
    ).toBe(200);
    expect(db.shareGroupView).toHaveBeenCalledWith(id, key);
    expect((await handler(event("GET", `/api/group-views/${id}`, undefined, key))).statusCode).toBe(
      200,
    );
    expect(db.readGroupView).toHaveBeenCalledWith(id, key);
    expect((await handler(event("PATCH", `/api/group-views/${id}`, "{}", key))).statusCode).toBe(
      405,
    );
    expect((await handler(event("GET", `/api/group-views/${id}`))).statusCode).toBe(401);
  });

  it("routes registration and verification without leaking provider errors", async () => {
    const auth = {
      register: vi.fn().mockResolvedValue(undefined),
      confirm: vi
        .fn()
        .mockRejectedValue(
          Object.assign(new Error("secret-code"), { name: "CodeMismatchException" }),
        ),
      resend: vi.fn().mockResolvedValue(undefined),
    };
    const handler = createHandler(store(), undefined, undefined, ["https://podiumpanda.com"], auth);
    const registration = event(
      "POST",
      "/api/auth/register",
      JSON.stringify({
        email: "musician@example.com",
        password: "A-secure-password1!",
        locale: "en",
      }),
    );
    registration.headers.origin = "https://podiumpanda.com";
    expect((await handler(registration)).statusCode).toBe(200);
    expect(auth.register).toHaveBeenCalledWith("musician@example.com", "A-secure-password1!", "en");
    const confirm = event(
      "POST",
      "/api/auth/confirm",
      JSON.stringify({
        email: "musician@example.com",
        code: "123456",
      }),
    );
    confirm.headers.origin = "https://podiumpanda.com";
    const failed = await handler(confirm);
    expect(failed.statusCode).toBe(400);
    expect(failed.body).not.toContain("secret-code");
    confirm.headers.origin = "https://evil.example";
    expect((await handler(confirm)).statusCode).toBe(403);
    expect(auth.confirm).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["ExpiredCodeException", 400],
    ["LimitExceededException", 429],
    ["TooManyRequestsException", 429],
  ])("returns sanitized errors for %s", async (name, status) => {
    const auth = {
      register: vi.fn(),
      confirm: vi.fn().mockRejectedValue(Object.assign(new Error("private code"), { name })),
      resend: vi.fn(),
    };
    const handler = createHandler(store(), undefined, undefined, ["https://podiumpanda.com"], auth);
    const request = event(
      "POST",
      "/api/auth/confirm",
      JSON.stringify({ email: "musician@example.com", code: "123456" }),
    );
    request.headers.origin = "https://podiumpanda.com";
    const response = await handler(request);
    expect(response.statusCode).toBe(status);
    expect(response.body).not.toContain("private code");
  });
  it("creates verified sign-in sessions and revokes them with a CSRF-protected sign-out", async () => {
    const sub = randomUUID();
    const token = "t".repeat(43);
    const auth = {
      register: vi.fn(),
      confirm: vi.fn(),
      resend: vi.fn(),
      signIn: vi.fn().mockResolvedValue({ sub, email: "musician@example.com" }),
    };
    const sessions = {
      read: vi
        .fn()
        .mockResolvedValueOnce({ sub, expiresAt: Math.floor(Date.now() / 1000) + 3600 })
        .mockResolvedValue(null),
      create: vi.fn().mockResolvedValue({ token, expiresAt: Math.floor(Date.now() / 1000) + 3600 }),
      revoke: vi.fn().mockResolvedValue(undefined),
    };
    const handler = createHandler(
      store(),
      undefined,
      sessions,
      ["https://podiumpanda.com"],
      auth,
      "prod",
    );
    const signIn = event(
      "POST",
      "/api/auth/sign-in",
      JSON.stringify({ email: "musician@example.com", password: "A-secure-password1!" }),
    );
    signIn.headers.origin = "https://podiumpanda.com";
    const signedIn = await handler(signIn);
    expect(signedIn.statusCode).toBe(200);
    expect(signedIn.cookies?.[0]).toContain(`podiumpanda_session=${token}`);
    expect(signedIn.cookies?.[0]).toContain("HttpOnly; Secure; SameSite=Lax");
    expect(signedIn.body).not.toContain(token);
    expect(sessions.create).toHaveBeenCalledWith(sub, "musician@example.com");

    const signOut = event("POST", "/api/auth/sign-out");
    signOut.headers.origin = "https://podiumpanda.com";
    signOut.headers["x-csrf-token"] = csrfTokenForSession(token);
    signOut.cookies = [`podiumpanda_session=${token}`];
    const signedOut = await handler(signOut);
    expect(signedOut.statusCode).toBe(200);
    expect(signedOut.cookies?.[0]).toContain("Max-Age=0");
    expect(sessions.revoke).toHaveBeenCalledWith(token);
    expect((await handler(signOut)).statusCode).toBe(401);
    expect(sessions.revoke).toHaveBeenCalledTimes(1);
  });

  it("keeps password recovery responses uniform and invalidates account sessions after reset", async () => {
    const sub = randomUUID();
    const auth = {
      register: vi.fn(),
      confirm: vi.fn(),
      resend: vi.fn(),
      requestPasswordReset: vi.fn().mockResolvedValue(undefined),
      confirmPasswordReset: vi.fn().mockResolvedValue(sub),
    };
    const sessions = {
      read: vi.fn(),
      invalidateAll: vi.fn().mockResolvedValue(undefined),
    };
    const handler = createHandler(store(), undefined, sessions, ["https://podiumpanda.com"], auth);
    const request = event(
      "POST",
      "/api/auth/password-reset",
      JSON.stringify({ email: "musician@example.com", locale: "en" }),
    );
    request.headers.origin = "https://podiumpanda.com";
    expect((await handler(request)).statusCode).toBe(200);
    expect(JSON.parse((await handler(request)).body!)).toEqual({ ok: true });

    const confirm = event(
      "POST",
      "/api/auth/password-reset/confirm",
      JSON.stringify({
        email: "musician@example.com",
        code: "123456",
        password: "A-new-secure-password1!",
      }),
    );
    confirm.headers.origin = "https://podiumpanda.com";
    expect((await handler(confirm)).statusCode).toBe(200);
    expect(sessions.invalidateAll).toHaveBeenCalledWith(sub);
    auth.confirmPasswordReset.mockRejectedValue(
      Object.assign(new Error("invalid code"), { name: "CodeMismatchException" }),
    );
    const invalidReset = await handler(confirm);
    expect(invalidReset.statusCode).toBe(400);
    expect(invalidReset.body).toContain("email or reset code");
    auth.confirmPasswordReset.mockRejectedValue(
      Object.assign(new Error("unknown account"), { name: "UserNotFoundException" }),
    );
    const unknownAccount = await handler(confirm);
    expect(unknownAccount.statusCode).toBe(invalidReset.statusCode);
    expect(unknownAccount.body).toBe(invalidReset.body);
    confirm.headers.origin = "https://evil.example";
    expect((await handler(confirm)).statusCode).toBe(403);
  });

  it("reports the browser session without exposing its credential", async () => {
    const token = "s".repeat(43);
    const sessions = {
      read: vi.fn().mockResolvedValue({ sub: randomUUID(), expiresAt: 1800000100 }),
    };
    const handler = createHandler(store(), undefined, sessions);
    const request = event("GET", "/api/session");
    request.cookies = [`podiumpanda_session=${token}`];
    const result = await handler(request);
    expect(result.statusCode).toBe(200);
    expect(result.headers).toMatchObject({ "cache-control": "no-store" });
    expect(JSON.parse(result.body!)).toEqual({
      authenticated: true,
      csrfToken: expect.any(String),
    });
    expect(result.body).not.toContain(token);
    expect(sessions.read).toHaveBeenCalledWith(token);
    request.cookies = ["podiumpanda_session=invalid"];
    expect(JSON.parse((await handler(request)).body!)).toEqual({ authenticated: false });
  });

  it("requires a valid session, origin and matching CSRF token for account mutations", async () => {
    const token = "s".repeat(43);
    const sessions = {
      read: vi
        .fn()
        .mockImplementation(async (value: string) =>
          value === token ? { sub: randomUUID(), expiresAt: 1800000100 } : null,
        ),
    };
    const handler = createHandler(store(), undefined, sessions, ["https://podiumpanda.com"]);
    const request = event("POST", "/api/me/settings", "{}");
    expect((await handler(request)).statusCode).toBe(401);
    request.cookies = [`podiumpanda_session=${token}`];
    expect((await handler(request)).statusCode).toBe(403);
    request.headers.origin = "https://evil.example";
    request.headers["x-csrf-token"] = csrfTokenForSession(token);
    expect((await handler(request)).statusCode).toBe(403);
    request.headers.origin = "https://podiumpanda.com";
    request.headers["x-csrf-token"] = csrfTokenForSession("x".repeat(43));
    expect((await handler(request)).statusCode).toBe(403);
    request.headers["x-csrf-token"] = csrfTokenForSession(token);
    expect((await handler(request)).statusCode).toBe(503);
  });

  it("derives shortcut and setting ownership from the signed-in session", async () => {
    const sub = randomUUID();
    const shortcutId = randomUUID();
    const token = "p".repeat(43);
    const sessions = {
      read: vi.fn().mockResolvedValue({ sub, expiresAt: 1800000100 }),
    };
    const personal = {
      listShortcuts: vi.fn().mockResolvedValue([]),
      getShortcut: vi.fn(),
      putShortcut: vi.fn().mockImplementation(async (_sub, shortcut) => shortcut),
      deleteShortcut: vi.fn(),
      listSettings: vi.fn(),
      getSetting: vi.fn(),
      putSetting: vi.fn().mockImplementation(async (_sub, setting) => setting),
      deleteSetting: vi.fn(),
    };
    const handler = createHandler(
      store(),
      undefined,
      sessions,
      ["https://podiumpanda.com"],
      undefined,
      "prod",
      personal,
    );

    const list = event("GET", "/api/me/shortcuts");
    list.cookies = [`podiumpanda_session=${token}`];
    expect((await handler(list)).statusCode).toBe(200);
    expect(personal.listShortcuts).toHaveBeenCalledWith(sub);

    const shortcut = {
      kind: "concert-read-only",
      id: shortcutId,
      key: "k".repeat(43),
      title: "Friday set",
      visitedAt: "2026-03-10T12:00:00.000Z",
    };
    const update = event(
      "PUT",
      `/api/me/shortcuts/${shortcutId}`,
      JSON.stringify({ ...shortcut, sub: randomUUID() }),
    );
    update.cookies = [`podiumpanda_session=${token}`];
    update.headers.origin = "https://podiumpanda.com";
    update.headers["x-csrf-token"] = csrfTokenForSession(token);
    expect((await handler(update)).statusCode).toBe(200);
    expect(personal.putShortcut).toHaveBeenCalledWith(sub, shortcut);

    const setting = event(
      "PUT",
      "/api/me/settings/podiumpanda%3Aclick-track",
      JSON.stringify({ value: "enabled" }),
    );
    setting.cookies = [`podiumpanda_session=${token}`];
    setting.headers.origin = "https://podiumpanda.com";
    setting.headers["x-csrf-token"] = csrfTokenForSession(token);
    expect((await handler(setting)).statusCode).toBe(200);
    expect(personal.putSetting).toHaveBeenCalledWith(sub, {
      key: "podiumpanda:click-track",
      value: "enabled",
    });

    sessions.read.mockResolvedValue(null);
    expect((await handler(list)).statusCode).toBe(401);
  });

  it("imports only missing account data and reports draft failures per item", async () => {
    const sub = randomUUID();
    const ownerId = randomUUID();
    const token = "i".repeat(43);
    const sessions = { read: vi.fn().mockResolvedValue({ sub, expiresAt: 1800000100 }) };
    const shortcut = {
      kind: "concert-read-only",
      id: randomUUID(),
      key: "k".repeat(43),
      title: "Friday set",
      visitedAt: "2026-03-10T12:00:00.000Z",
    };
    const personal = {
      listShortcuts: vi.fn(),
      getShortcut: vi.fn(),
      putShortcut: vi.fn(),
      putShortcutIfAbsent: vi.fn().mockResolvedValue(true),
      deleteShortcut: vi.fn(),
      listSettings: vi.fn(),
      getSetting: vi.fn(),
      putSetting: vi.fn(),
      putSettingIfAbsent: vi.fn().mockResolvedValue(false),
      deleteSetting: vi.fn(),
      authenticateAnonymousOwner: vi.fn().mockResolvedValue({ ownerId }),
    };
    const drafts = {
      createStage: vi.fn(),
      createDownload: vi.fn(),
      validateStage: vi.fn(),
      commitStage: vi.fn(),
      getDraft: vi.fn(),
      importDraft: vi
        .fn()
        .mockResolvedValueOnce({ status: "imported", versionId: randomUUID() })
        .mockRejectedValueOnce(new HttpError(404, "The source draft was not found.")),
    };
    const handler = createHandler(
      store(),
      undefined,
      sessions,
      ["https://podiumpanda.com"],
      undefined,
      "prod",
      personal,
      drafts,
    );
    const request = event(
      "POST",
      "/api/me/import",
      JSON.stringify({
        shortcuts: [shortcut],
        settings: [{ key: "podiumpanda.language", value: "nl" }],
        anonymousDrafts: {
          ownerId,
          secret: "s".repeat(43),
          kinds: ["run-sheet", "stage-plan"],
        },
      }),
    );
    request.cookies = [`podiumpanda_session=${token}`];
    request.headers.origin = "https://podiumpanda.com";
    request.headers["x-csrf-token"] = csrfTokenForSession(token);
    const response = await handler(request);
    expect(response.statusCode).toBe(200);
    expect(JSON.parse(response.body!)).toEqual({
      items: [
        { type: "shortcut", id: shortcut.id, status: "imported" },
        { type: "setting", id: "podiumpanda.language", status: "existing" },
        { type: "draft", id: "run-sheet", status: "imported" },
        {
          type: "draft",
          id: "stage-plan",
          status: "failed",
          error: "The source draft was not found.",
        },
      ],
    });
    expect(personal.putShortcutIfAbsent).toHaveBeenCalledWith(sub, shortcut);
    expect(personal.putSettingIfAbsent).toHaveBeenCalledWith(sub, {
      key: "podiumpanda.language",
      value: "nl",
    });
    expect(personal.authenticateAnonymousOwner).toHaveBeenCalledWith(
      ownerId,
      `Anonymous ${"s".repeat(43)}`,
    );
    expect(drafts.importDraft).toHaveBeenNthCalledWith(
      1,
      { scope: "anonymous", id: ownerId },
      { scope: "account", id: sub },
      "run-sheet",
    );
  });

  it("rejects an invalid anonymous import secret before writing account data", async () => {
    const sub = randomUUID();
    const ownerId = randomUUID();
    const token = "j".repeat(43);
    const sessions = { read: vi.fn().mockResolvedValue({ sub, expiresAt: 1800000100 }) };
    const personal = {
      listShortcuts: vi.fn(),
      getShortcut: vi.fn(),
      putShortcut: vi.fn(),
      putShortcutIfAbsent: vi.fn(),
      deleteShortcut: vi.fn(),
      listSettings: vi.fn(),
      getSetting: vi.fn(),
      putSetting: vi.fn(),
      putSettingIfAbsent: vi.fn(),
      deleteSetting: vi.fn(),
      authenticateAnonymousOwner: vi
        .fn()
        .mockRejectedValue(new HttpError(401, "Anonymous access is invalid.")),
    };
    const drafts = {
      createStage: vi.fn(),
      createDownload: vi.fn(),
      validateStage: vi.fn(),
      commitStage: vi.fn(),
      getDraft: vi.fn(),
      importDraft: vi.fn(),
    };
    const handler = createHandler(
      store(),
      undefined,
      sessions,
      ["https://podiumpanda.com"],
      undefined,
      "prod",
      personal,
      drafts,
    );
    const request = event(
      "POST",
      "/api/me/import",
      JSON.stringify({
        shortcuts: [
          {
            kind: "concert-read-only",
            id: randomUUID(),
            key: "k".repeat(43),
            title: "X",
            visitedAt: "now",
          },
        ],
        settings: [],
        anonymousDrafts: { ownerId, secret: "s".repeat(43), kinds: ["run-sheet"] },
      }),
    );
    request.cookies = [`podiumpanda_session=${token}`];
    request.headers.origin = "https://podiumpanda.com";
    request.headers["x-csrf-token"] = csrfTokenForSession(token);
    expect((await handler(request)).statusCode).toBe(401);
    expect(personal.putShortcutIfAbsent).not.toHaveBeenCalled();
    expect(drafts.importDraft).not.toHaveBeenCalled();
  });

  it("requires CSRF for deletion, clears the session, and exposes only receipt progress", async () => {
    const sub = randomUUID();
    const token = "d".repeat(43);
    const jobId = randomUUID();
    const receipt = "r".repeat(43);
    const sessions = { read: vi.fn().mockResolvedValue({ sub, expiresAt: 1800000100 }) };
    const personal = {
      listShortcuts: vi.fn(),
      getShortcut: vi.fn(),
      putShortcut: vi.fn(),
      deleteShortcut: vi.fn(),
      listSettings: vi.fn(),
      getSetting: vi.fn(),
      putSetting: vi.fn(),
      deleteSetting: vi.fn(),
    };
    const deletion = {
      request: vi.fn().mockResolvedValue({ jobId, receipt }),
      readReceipt: vi
        .fn()
        .mockResolvedValue({ status: "in_progress", progress: "removing-drafts" }),
      retry: vi.fn().mockResolvedValue({ status: "queued", progress: "queued" }),
    };
    const handler = createHandler(
      store(),
      undefined,
      sessions,
      ["https://podiumpanda.com"],
      undefined,
      "prod",
      personal,
      undefined,
      deletion,
    );
    const request = event("POST", "/api/me/deletion");
    request.cookies = [`podiumpanda_session=${token}`];
    request.headers.origin = "https://podiumpanda.com";
    expect((await handler(request)).statusCode).toBe(403);
    request.headers["x-csrf-token"] = csrfTokenForSession(token);
    const response = await handler(request);
    expect(response.statusCode).toBe(202);
    expect(response.cookies).toEqual([
      "podiumpanda_session=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax",
    ]);
    expect(deletion.request).toHaveBeenCalledWith(sub);

    const status = event("GET", `/api/account-deletions/${jobId}`);
    status.headers["x-deletion-receipt"] = receipt;
    expect(JSON.parse((await handler(status)).body!)).toEqual({
      status: "in_progress",
      progress: "removing-drafts",
    });
    expect(deletion.readReceipt).toHaveBeenCalledWith(jobId, receipt);
    const retry = event("POST", `/api/account-deletions/${jobId}/retry`);
    retry.headers.origin = "https://podiumpanda.com";
    retry.headers["x-deletion-receipt"] = receipt;
    expect(JSON.parse((await handler(retry)).body!)).toEqual({
      status: "queued",
      progress: "queued",
    });
    expect(deletion.retry).toHaveBeenCalledWith(jobId, receipt);
  });

  it("creates anonymous owners only for allowed origins and never treats their secret as an account session", async () => {
    const owner = { ownerId: randomUUID(), secret: "s".repeat(43) };
    const personal = {
      listShortcuts: vi.fn(),
      getShortcut: vi.fn(),
      putShortcut: vi.fn(),
      deleteShortcut: vi.fn(),
      listSettings: vi.fn(),
      getSetting: vi.fn(),
      putSetting: vi.fn(),
      deleteSetting: vi.fn(),
      createAnonymousOwner: vi.fn().mockResolvedValue(owner),
    };
    const sessions = { read: vi.fn().mockResolvedValue(null) };
    const handler = createHandler(
      store(),
      undefined,
      sessions,
      ["https://podiumpanda.com"],
      undefined,
      "prod",
      personal,
    );
    const create = event("POST", "/api/anonymous/owners");
    expect((await handler(create)).statusCode).toBe(403);
    create.headers.origin = "https://podiumpanda.com";
    const response = await handler(create);
    expect(response.statusCode).toBe(201);
    expect(JSON.parse(response.body!)).toEqual(owner);
    expect(personal.createAnonymousOwner).toHaveBeenCalledOnce();

    const accountRoute = event("GET", "/api/me/settings");
    accountRoute.headers.authorization = `Anonymous ${owner.secret}`;
    expect((await handler(accountRoute)).statusCode).toBe(401);
  });

  it("isolates account and anonymous draft staging behind their matching credentials", async () => {
    const sub = randomUUID();
    const ownerId = randomUUID();
    const stageId = randomUUID();
    const token = "q".repeat(43);
    const sessions = {
      read: vi.fn().mockResolvedValue({ sub, expiresAt: 1800000100 }),
    };
    const personal = {
      listShortcuts: vi.fn(),
      getShortcut: vi.fn(),
      putShortcut: vi.fn(),
      deleteShortcut: vi.fn(),
      listSettings: vi.fn(),
      getSetting: vi.fn(),
      putSetting: vi.fn(),
      deleteSetting: vi.fn(),
      authenticateAnonymousOwner: vi.fn().mockResolvedValue({ ownerId }),
    };
    const drafts = {
      createStage: vi
        .fn()
        .mockResolvedValue({ stagingId: stageId, url: "https://s3/upload", fields: {} }),
      createDownload: vi.fn().mockResolvedValue({ url: "https://s3/download" }),
      validateStage: vi.fn().mockResolvedValue({ kind: "stage-plan", byteLength: 900 }),
      commitStage: vi.fn().mockResolvedValue({ versionId: stageId }),
      getDraft: vi.fn().mockResolvedValue({ versionId: stageId, url: "https://s3/draft" }),
    };
    const handler = createHandler(
      store(),
      undefined,
      sessions,
      ["https://podiumpanda.com"],
      undefined,
      "prod",
      personal,
      drafts,
    );
    const accountStage = event("POST", "/api/me/drafts/run-sheet/staging");
    accountStage.cookies = [`podiumpanda_session=${token}`];
    accountStage.headers.origin = "https://podiumpanda.com";
    accountStage.headers["x-csrf-token"] = csrfTokenForSession(token);
    expect((await handler(accountStage)).statusCode).toBe(201);
    expect(drafts.createStage).toHaveBeenCalledWith({ scope: "account", id: sub }, "run-sheet");

    const anonymousPath = `/api/anonymous/owners/${ownerId}/drafts/stage-plan/staging`;
    const anonymousStage = event("POST", anonymousPath);
    anonymousStage.headers.authorization = `Anonymous ${"a".repeat(43)}`;
    anonymousStage.headers.origin = "https://podiumpanda.com";
    expect((await handler(anonymousStage)).statusCode).toBe(201);
    expect(personal.authenticateAnonymousOwner).toHaveBeenCalledWith(
      ownerId,
      `Anonymous ${"a".repeat(43)}`,
    );
    expect(drafts.createStage).toHaveBeenCalledWith(
      { scope: "anonymous", id: ownerId },
      "stage-plan",
    );

    const stagedItemPath = `${anonymousPath}/${stageId}`;
    const download = event("GET", stagedItemPath);
    download.headers.authorization = `Anonymous ${"a".repeat(43)}`;
    expect((await handler(download)).statusCode).toBe(200);
    expect(drafts.createDownload).toHaveBeenCalledWith(
      { scope: "anonymous", id: ownerId },
      "stage-plan",
      stageId,
    );
    const validate = event("POST", `${stagedItemPath}/validate`);
    validate.headers.authorization = `Anonymous ${"a".repeat(43)}`;
    validate.headers.origin = "https://podiumpanda.com";
    expect((await handler(validate)).statusCode).toBe(200);
    expect(drafts.validateStage).toHaveBeenCalledWith(
      { scope: "anonymous", id: ownerId },
      "stage-plan",
      stageId,
    );
    const anonymousCommit = event("POST", `${stagedItemPath}/commit`);
    anonymousCommit.headers.authorization = `Anonymous ${"a".repeat(43)}`;
    anonymousCommit.headers.origin = "https://podiumpanda.com";
    expect((await handler(anonymousCommit)).statusCode).toBe(200);
    expect(drafts.commitStage).toHaveBeenCalledWith(
      { scope: "anonymous", id: ownerId },
      "stage-plan",
      stageId,
    );
    const anonymousRead = event("GET", `/api/anonymous/owners/${ownerId}/drafts/stage-plan`);
    anonymousRead.headers.authorization = `Anonymous ${"a".repeat(43)}`;
    expect((await handler(anonymousRead)).statusCode).toBe(200);
    expect(drafts.getDraft).toHaveBeenCalledWith({ scope: "anonymous", id: ownerId }, "stage-plan");
    const accountRead = event("GET", "/api/me/drafts/run-sheet");
    accountRead.cookies = [`podiumpanda_session=${token}`];
    expect((await handler(accountRead)).statusCode).toBe(200);
    expect(drafts.getDraft).toHaveBeenCalledWith({ scope: "account", id: sub }, "run-sheet");
    const accountCommit = event("POST", `/api/me/drafts/run-sheet/staging/${stageId}/commit`);
    accountCommit.cookies = [`podiumpanda_session=${token}`];
    accountCommit.headers.origin = "https://podiumpanda.com";
    accountCommit.headers["x-csrf-token"] = csrfTokenForSession(token);
    expect((await handler(accountCommit)).statusCode).toBe(200);
    expect(drafts.commitStage).toHaveBeenCalledWith(
      { scope: "account", id: sub },
      "run-sheet",
      stageId,
    );

    personal.authenticateAnonymousOwner.mockRejectedValue(
      new HttpError(401, "Anonymous access is invalid."),
    );
    const denied = await handler(anonymousStage);
    expect(denied.statusCode).toBe(401);
    expect(drafts.createStage).toHaveBeenCalledTimes(2);
  });

  it("only exposes GET on the read-only run sheet route", async () => {
    const db = store();
    db.readRunSheet.mockResolvedValue({ title: "Concert", date: "", items: [] });
    const handler = createHandler(db);
    const id = randomUUID();
    const key = "a".repeat(43);
    expect((await handler(event("GET", `/api/run-sheets/${id}`, undefined, key))).statusCode).toBe(
      200,
    );
    expect(db.readRunSheet).toHaveBeenCalledWith(id, key);
    expect((await handler(event("PATCH", `/api/run-sheets/${id}`, "{}", key))).statusCode).toBe(
      405,
    );
    expect((await handler(event("GET", `/api/run-sheets/${id}`))).statusCode).toBe(401);
    expect(db.edit).not.toHaveBeenCalled();
  });
  it("only creates a run sheet link through the authenticated concert route", async () => {
    const db = store();
    db.shareRunSheet.mockResolvedValue({ key: "b".repeat(43) });
    const handler = createHandler(db);
    const id = randomUUID();
    expect((await handler(event("POST", `/api/concerts/${id}/run-sheet-share`))).statusCode).toBe(
      401,
    );
    expect(
      (
        await handler(
          event("POST", `/api/concerts/${id}/run-sheet-share`, undefined, "a".repeat(43)),
        )
      ).statusCode,
    ).toBe(200);
    expect(db.shareRunSheet).toHaveBeenCalledWith(id, "a".repeat(43));
  });
  it("accepts a combined group details edit and rejects invalid icon choices", async () => {
    const db = store();
    db.editGroup.mockResolvedValue({});
    const handler = createHandler(db);
    const id = randomUUID();
    const token = "a".repeat(43);
    const details = { type: "details", name: "New", icon: "drum", expectedRevision: 3 };
    expect(
      (await handler(event("PATCH", `/api/groups/${id}`, JSON.stringify(details), token)))
        .statusCode,
    ).toBe(200);
    expect(db.editGroup).toHaveBeenCalledWith(id, token, details);
    expect(
      (
        await handler(
          event(
            "PATCH",
            `/api/groups/${id}`,
            JSON.stringify({ ...details, icon: "invalid" }),
            token,
          ),
        )
      ).statusCode,
    ).toBe(400);
    expect(db.editGroup).toHaveBeenCalledTimes(1);
  });
  it("accepts group icon selections on creation and editing and rejects unknown icons", async () => {
    const db = store();
    db.editGroup.mockResolvedValue({});
    const handler = createHandler(db);
    const id = randomUUID();
    const token = "a".repeat(43);
    expect(
      (
        await handler(
          event("POST", "/api/groups", JSON.stringify({ name: "Percussion", icon: "drum" })),
        )
      ).statusCode,
    ).toBe(201);
    expect(db.createGroup).toHaveBeenCalledWith({ name: "Percussion", icon: "drum" });
    expect(
      (
        await handler(
          event(
            "PATCH",
            `/api/groups/${id}`,
            JSON.stringify({ type: "icon", icon: "guitar", expectedRevision: 0 }),
            token,
          ),
        )
      ).statusCode,
    ).toBe(200);
    expect(db.editGroup).toHaveBeenCalledWith(id, token, {
      type: "icon",
      icon: "guitar",
      expectedRevision: 0,
    });
    expect(
      (
        await handler(
          event("POST", "/api/groups", JSON.stringify({ name: "Bad", icon: "unknown" })),
        )
      ).statusCode,
    ).toBe(400);
  });
  it.each(["square", "rectangle", "instrument"])(
    "accepts a %s floorplan object through the concert edit endpoint",
    async (type) => {
      const db = store();
      const id = randomUUID();
      const entity = {
        kind: "object",
        id: randomUUID(),
        floorplanId: randomUUID(),
        type,
        label: "",
        playerId: null,
        partId: null,
        x: 100,
        y: 120,
        width: 180,
        height: 70,
        rotation: 0,
      };
      const result = await createHandler(db)(
        event(
          "PATCH",
          `/api/concerts/${id}`,
          JSON.stringify({ type: "put", expectedRevision: 0, entity }),
          "a".repeat(43),
        ),
      );
      expect(result.statusCode).toBe(200);
      expect(db.edit).toHaveBeenCalledWith(
        id,
        "a".repeat(43),
        expect.objectContaining({ type: "put", entity }),
      );
    },
  );
  it("accepts the favorite preference through the concert edit endpoint", async () => {
    const db = store();
    const id = randomUUID();
    const entity = {
      kind: "preference",
      id: randomUUID(),
      playerId: randomUUID(),
      partId: randomUUID(),
      value: "favorite",
      note: "",
    };
    const result = await createHandler(db)(
      event(
        "PATCH",
        `/api/concerts/${id}`,
        JSON.stringify({ type: "put", expectedRevision: 0, entity }),
        "a".repeat(43),
      ),
    );
    expect(result.statusCode).toBe(200);
    expect(db.edit).toHaveBeenCalledWith(
      id,
      "a".repeat(43),
      expect.objectContaining({ type: "put", entity }),
    );
  });
  it("creates groups and requires their key for roster and concert operations", async () => {
    const db = store();
    const handler = createHandler(db);
    const id = randomUUID();
    expect(
      (await handler(event("POST", "/api/groups", JSON.stringify({ name: "Orchestra" }))))
        .statusCode,
    ).toBe(201);
    expect(
      (await handler(event("POST", "/api/groups", JSON.stringify({ name: "" })))).statusCode,
    ).toBe(400);
    for (const [method, suffix] of [
      ["GET", ""],
      ["PATCH", ""],
      ["POST", "/concerts"],
    ]) {
      expect((await handler(event(method, `/api/groups/${id}${suffix}`, "{}"))).statusCode).toBe(
        401,
      );
    }
    db.createGroupConcert.mockResolvedValue({ id: randomUUID() });
    expect(
      (
        await handler(
          event(
            "POST",
            `/api/groups/${id}/concerts`,
            JSON.stringify({ title: "Concert", date: "" }),
            "a".repeat(43),
          ),
        )
      ).statusCode,
    ).toBe(201);
    expect(db.createGroupConcert).toHaveBeenCalledWith(
      id,
      "a".repeat(43),
      expect.objectContaining({ title: "Concert" }),
    );
  });
  it("creates without a login but validates the request before storing it", async () => {
    const db = store();
    const handler = createHandler(db);
    expect(
      (await handler(event("POST", "/api/concerts", '{"title":"Evening","date":""}'))).statusCode,
    ).toBe(201);
    expect((await handler(event("POST", "/api/concerts", '{"title":""}'))).statusCode).toBe(400);
    expect((await handler(event("POST", "/api/concerts", "{bad"))).statusCode).toBe(400);
    expect(db.create).toHaveBeenCalledTimes(1);
  });
  it("requires a key for reads, edits, history and undo", async () => {
    const db = store();
    const handler = createHandler(db);
    const id = randomUUID();
    for (const [method, suffix] of [
      ["GET", ""],
      ["PATCH", ""],
      ["GET", "/history"],
      ["POST", "/undo"],
    ]) {
      expect((await handler(event(method, `/api/concerts/${id}${suffix}`, "{}"))).statusCode).toBe(
        401,
      );
    }
    expect(db.read).not.toHaveBeenCalled();
    expect(db.edit).not.toHaveBeenCalled();
  });
  it("propagates invalid keys without exposing concert data", async () => {
    const db = store();
    db.read.mockRejectedValue(
      new HttpError(404, "Concert not found or the sharing key is invalid."),
    );
    const result = await createHandler(db)(
      event("GET", `/api/concerts/${randomUUID()}`, undefined, "b".repeat(43)),
    );
    expect(result.statusCode).toBe(404);
    expect(result.body).not.toContain("Summer concert");
  });
  it("reports conditional write conflicts rather than success", async () => {
    const db = store();
    db.edit.mockRejectedValue(
      Object.assign(new Error("conflict"), {
        name: "TransactionCanceledException",
        CancellationReasons: [{ Code: "ConditionalCheckFailed" }],
      }),
    );
    const result = await createHandler(db)(
      event(
        "PATCH",
        `/api/concerts/${randomUUID()}`,
        JSON.stringify({
          type: "put",
          expectedRevision: 0,
          entity: { kind: "player", id: randomUUID(), name: "Alex", instrument: "" },
        }),
        "b".repeat(43),
      ),
    );
    expect(result.statusCode).toBe(409);
    expect(result.headers?.["cache-control"]).toBe("no-store");
  });
  it("emails feedback with optional details, skips honeypot spam and reports send failures", async () => {
    const send = vi.fn().mockResolvedValue(undefined);
    const handler = createHandler(store(), send);
    const ok = await handler(
      event(
        "POST",
        "/api/feedback",
        JSON.stringify({ message: "  More tuners please ", name: "", email: "" }),
      ),
    );
    expect(ok.statusCode).toBe(202);
    expect(send).toHaveBeenCalledWith({ message: "More tuners please" });
    expect(
      (
        await handler(
          event("POST", "/api/feedback", JSON.stringify({ message: "Hi", email: "not-an-email" })),
        )
      ).statusCode,
    ).toBe(400);
    expect(
      (await handler(event("POST", "/api/feedback", JSON.stringify({ message: " " })))).statusCode,
    ).toBe(400);
    expect(
      (
        await handler(
          event("POST", "/api/feedback", JSON.stringify({ message: "Buy now", website: "spam" })),
        )
      ).statusCode,
    ).toBe(202);
    expect(send).toHaveBeenCalledTimes(1);
    send.mockRejectedValueOnce(new Error("SES down"));
    const failed = await handler(event("POST", "/api/feedback", JSON.stringify({ message: "Hi" })));
    expect(failed.statusCode).toBe(502);
    expect(JSON.parse(failed.body ?? "{}").error).toBe(
      "Your feedback could not be sent. Please try again.",
    );
  });
});
