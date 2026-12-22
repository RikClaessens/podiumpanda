import type { APIGatewayProxyEventV2, APIGatewayProxyStructuredResultV2 } from "aws-lambda";
import { z } from "zod";
import {
  commandSchema,
  createConcertSchema,
  createGroupSchema,
  groupEditSchema,
  helpSignupSchema,
  DomainError,
} from "../shared/model.ts";
import { feedbackSchema } from "../shared/feedback.ts";
import {
  draftKindSchema,
  importInputSchema,
  importResultSchema,
  settingSchema,
  shortcutSchema,
} from "../shared/personal.ts";
import { ConcertStore, HttpError } from "./store.ts";
import { PersonalStore } from "./personal-store.ts";
import { DraftStore, type DraftOwner } from "./drafts.ts";
import { createSesFeedbackSender, type FeedbackSender } from "./feedback.ts";
import { AccountDeletionService, SqsDeletionQueue } from "./account-deletion.ts";
import {
  clearSessionCookie,
  csrfTokenForSession,
  readSessionCookie,
  sessionCookie,
  SessionStore,
  verifyCsrf,
} from "./session.ts";
import { AuthChallengeRequiredError, AuthService, UnverifiedEmailError } from "./auth.ts";

type Store = Pick<
  ConcertStore,
  | "create"
  | "read"
  | "edit"
  | "history"
  | "undo"
  | "createGroup"
  | "readGroup"
  | "shareGroupView"
  | "readGroupView"
  | "editGroup"
  | "createGroupConcert"
  | "shareRunSheet"
  | "readRunSheet"
  | "shareHelp"
  | "readHelp"
  | "signUpHelp"
>;
const json = (statusCode: number, body: unknown): APIGatewayProxyStructuredResultV2 => ({
  statusCode,
  headers: { "content-type": "application/json", "cache-control": "no-store" },
  body: JSON.stringify(body),
});
const authMutationPaths = [
  "/api/auth/register",
  "/api/auth/confirm",
  "/api/auth/resend",
  "/api/auth/sign-in",
  "/api/auth/sign-out",
  "/api/auth/password-reset",
  "/api/auth/password-reset/confirm",
];

function bodyOf(event: APIGatewayProxyEventV2): unknown {
  const body = event.isBase64Encoded
    ? Buffer.from(event.body ?? "", "base64").toString("utf8")
    : (event.body ?? "");
  if (Buffer.byteLength(body) > 64_000) throw new HttpError(413, "Request is too large.");
  try {
    return JSON.parse(body);
  } catch {
    throw new HttpError(400, "Request must contain valid JSON.");
  }
}

export function createHandler(
  store: Store,
  sendFeedback?: FeedbackSender,
  sessions?: Pick<SessionStore, "read"> &
    Partial<Pick<SessionStore, "create" | "revoke" | "invalidateAll">>,
  allowedOrigins: readonly string[] = [],
  auth?: Pick<AuthService, "register" | "confirm" | "resend"> &
    Partial<Pick<AuthService, "signIn" | "requestPasswordReset" | "confirmPasswordReset">>,
  environment: "prod" | "dev" | "local" = "dev",
  personal?: Pick<
    PersonalStore,
    | "listShortcuts"
    | "getShortcut"
    | "putShortcut"
    | "deleteShortcut"
    | "listSettings"
    | "getSetting"
    | "putSetting"
    | "deleteSetting"
  > &
    Partial<
      Pick<
        PersonalStore,
        | "createAnonymousOwner"
        | "authenticateAnonymousOwner"
        | "putShortcutIfAbsent"
        | "putSettingIfAbsent"
      >
    >,
  drafts?: Pick<
    DraftStore,
    "createStage" | "createDownload" | "validateStage" | "commitStage" | "getDraft"
  > &
    Partial<Pick<DraftStore, "importDraft">>,
  deletion?: Pick<AccountDeletionService, "request" | "readReceipt" | "retry">,
) {
  return async (event: APIGatewayProxyEventV2): Promise<APIGatewayProxyStructuredResultV2> => {
    try {
      const method = event.requestContext.http.method;
      if (authMutationPaths.includes(event.rawPath)) {
        if (method !== "POST") return json(405, { error: "Method not allowed." });
        if (!event.headers.origin || !allowedOrigins.includes(event.headers.origin))
          throw new HttpError(403, "The request could not be verified.");
        if (!auth) throw new HttpError(503, "Accounts are not available right now.");
        try {
          if (event.rawPath === "/api/auth/sign-out") {
            if (!sessions?.revoke)
              throw new HttpError(503, "Accounts are not available right now.");
            const token = readSessionCookie(event.cookies);
            const session = token ? await sessions.read(token) : null;
            if (!token || !session) throw new HttpError(401, "Sign in required.");
            if (
              !verifyCsrf(
                event.headers.origin,
                event.headers["x-csrf-token"],
                token,
                allowedOrigins,
              )
            )
              throw new HttpError(403, "The request could not be verified.");
            await sessions.revoke(token);
            return { ...json(200, { ok: true }), cookies: [clearSessionCookie(environment)] };
          } else if (event.rawPath === "/api/auth/sign-in") {
            if (!auth.signIn || !sessions?.create)
              throw new HttpError(503, "Accounts are not available right now.");
            const input = z
              .object({ email: z.string(), password: z.string() })
              .parse(bodyOf(event));
            const identity = await auth.signIn(input.email, input.password);
            const created = await sessions.create(identity.sub, identity.email);
            const maxAge = created.expiresAt - Math.floor(Date.now() / 1000);
            return {
              ...json(200, { ok: true }),
              cookies: [sessionCookie(created.token, maxAge, environment)],
            };
          } else if (event.rawPath === "/api/auth/password-reset") {
            if (!auth.requestPasswordReset)
              throw new HttpError(503, "Accounts are not available right now.");
            const input = z.object({ email: z.string(), locale: z.string() }).parse(bodyOf(event));
            await auth.requestPasswordReset(input.email, input.locale);
          } else if (event.rawPath === "/api/auth/password-reset/confirm") {
            if (!auth.confirmPasswordReset || !sessions?.invalidateAll)
              throw new HttpError(503, "Accounts are not available right now.");
            const input = z
              .object({ email: z.string(), code: z.string(), password: z.string() })
              .parse(bodyOf(event));
            const sub = await auth.confirmPasswordReset(input.email, input.code, input.password);
            await sessions.invalidateAll(sub);
          } else if (event.rawPath === "/api/auth/confirm") {
            const input = z.object({ email: z.string(), code: z.string() }).parse(bodyOf(event));
            await auth.confirm(input.email, input.code);
          } else if (event.rawPath === "/api/auth/resend") {
            const input = z.object({ email: z.string(), locale: z.string() }).parse(bodyOf(event));
            await auth.resend(input.email, input.locale);
          } else {
            const input = z
              .object({ email: z.string(), password: z.string(), locale: z.string() })
              .parse(bodyOf(event));
            await auth.register(input.email, input.password, input.locale);
          }
        } catch (error) {
          if (error instanceof Error) {
            if (
              event.rawPath === "/api/auth/password-reset/confirm" &&
              [
                "NotAuthorizedException",
                "UserNotFoundException",
                "CodeMismatchException",
                "ExpiredCodeException",
              ].includes(error.name)
            )
              throw new HttpError(400, "The email or reset code is incorrect or has expired.");
            if (error.name === "CodeMismatchException")
              throw new HttpError(400, "The verification code is incorrect.");
            if (error.name === "ExpiredCodeException")
              throw new HttpError(400, "The verification code has expired. Request a new code.");
            if (["TooManyRequestsException", "LimitExceededException"].includes(error.name))
              throw new HttpError(429, "Too many attempts. Please try again later.");
            if (error.name === "UsernameExistsException")
              throw new HttpError(409, "An account with this email already exists.");
            if (error.name === "InvalidPasswordException")
              throw new HttpError(400, "The password does not meet the requirements.");
            if (error instanceof UnverifiedEmailError) throw new HttpError(403, error.message);
            if (error instanceof AuthChallengeRequiredError)
              throw new HttpError(400, error.message);
            if (error.name === "NotAuthorizedException")
              throw new HttpError(401, "The email or password is incorrect.");
            if (error.name === "UserNotConfirmedException")
              throw new HttpError(403, "Verify your email address before signing in.");
          }
          throw error;
        }
        return json(200, { ok: true });
      }
      if (event.rawPath === "/api/session") {
        if (method !== "GET") return json(405, { error: "Method not allowed." });
        if (!sessions) throw new HttpError(503, "Accounts are not available right now.");
        const token = readSessionCookie(event.cookies);
        const session = token ? await sessions.read(token) : null;
        return session && token
          ? json(200, { authenticated: true, csrfToken: csrfTokenForSession(token) })
          : json(200, { authenticated: false });
      }
      if (event.rawPath === "/api/anonymous/owners") {
        if (method !== "POST") return json(405, { error: "Method not allowed." });
        if (!event.headers.origin || !allowedOrigins.includes(event.headers.origin))
          throw new HttpError(403, "The request could not be verified.");
        if (!personal?.createAnonymousOwner)
          throw new HttpError(503, "Anonymous drafts are not available right now.");
        return json(201, await personal.createAnonymousOwner());
      }
      const anonymousDraftReadRoute =
        /^\/api\/anonymous\/owners\/([^/]+)\/drafts\/(run-sheet|stage-plan)$/.exec(event.rawPath);
      if (anonymousDraftReadRoute) {
        if (!drafts || !personal?.authenticateAnonymousOwner)
          throw new HttpError(503, "Anonymous drafts are not available right now.");
        if (method !== "GET") return json(405, { error: "Method not allowed." });
        const owner = await personal.authenticateAnonymousOwner(
          decodePathPart(anonymousDraftReadRoute[1]),
          event.headers.authorization,
        );
        const draft = await drafts.getDraft(
          { scope: "anonymous", id: owner.ownerId },
          draftKindSchema.parse(anonymousDraftReadRoute[2]),
        );
        return json(200, { draft });
      }
      const anonymousDraftRoute =
        /^\/api\/anonymous\/owners\/([^/]+)\/drafts\/(run-sheet|stage-plan)\/staging(?:\/([^/]+)(?:\/(validate|commit))?)?$/.exec(
          event.rawPath,
        );
      if (anonymousDraftRoute) {
        if (!drafts || !personal?.authenticateAnonymousOwner)
          throw new HttpError(503, "Anonymous drafts are not available right now.");
        const owner = await personal.authenticateAnonymousOwner(
          decodePathPart(anonymousDraftRoute[1]),
          event.headers.authorization,
        );
        const draftOwner: DraftOwner = { scope: "anonymous", id: owner.ownerId };
        const kind = draftKindSchema.parse(anonymousDraftRoute[2]);
        const stageId = anonymousDraftRoute[3];
        const validate = anonymousDraftRoute[4] === "validate";
        const commit = anonymousDraftRoute[4] === "commit";
        if (!stageId) {
          if (method !== "POST") return json(405, { error: "Method not allowed." });
          if (!event.headers.origin || !allowedOrigins.includes(event.headers.origin))
            throw new HttpError(403, "The request could not be verified.");
          return json(201, await drafts.createStage(draftOwner, kind));
        }
        const id = z.uuid().parse(decodePathPart(stageId));
        if (validate) {
          if (method !== "POST") return json(405, { error: "Method not allowed." });
          if (!event.headers.origin || !allowedOrigins.includes(event.headers.origin))
            throw new HttpError(403, "The request could not be verified.");
          return json(200, await drafts.validateStage(draftOwner, kind, id));
        }
        if (commit) {
          if (method !== "POST") return json(405, { error: "Method not allowed." });
          if (!event.headers.origin || !allowedOrigins.includes(event.headers.origin))
            throw new HttpError(403, "The request could not be verified.");
          return json(200, await drafts.commitStage(draftOwner, kind, id));
        }
        if (method !== "GET") return json(405, { error: "Method not allowed." });
        return json(200, await drafts.createDownload(draftOwner, kind, id));
      }
      const deletionRetryMatch = /^\/api\/account-deletions\/([^/]+)\/retry$/.exec(event.rawPath);
      if (deletionRetryMatch) {
        if (method !== "POST") return json(405, { error: "Method not allowed." });
        if (!event.headers.origin || !allowedOrigins.includes(event.headers.origin))
          throw new HttpError(403, "The request could not be verified.");
        if (!deletion) throw new HttpError(503, "Account deletion is not available right now.");
        return json(
          202,
          await deletion.retry(
            decodePathPart(deletionRetryMatch[1]),
            event.headers["x-deletion-receipt"],
          ),
        );
      }
      const deletionReceiptMatch = /^\/api\/account-deletions\/([^/]+)$/.exec(event.rawPath);
      if (deletionReceiptMatch) {
        if (method !== "GET") return json(405, { error: "Method not allowed." });
        if (!deletion) throw new HttpError(503, "Account deletion is not available right now.");
        return json(
          200,
          await deletion.readReceipt(
            decodePathPart(deletionReceiptMatch[1]),
            event.headers["x-deletion-receipt"],
          ),
        );
      }
      if (event.rawPath === "/api/me" || event.rawPath.startsWith("/api/me/")) {
        if (!sessions) throw new HttpError(503, "Accounts are not available right now.");
        const token = readSessionCookie(event.cookies);
        const session = token ? await sessions.read(token) : null;
        if (!token || !session) throw new HttpError(401, "Sign in required.");
        if (
          !["GET", "HEAD", "OPTIONS"].includes(method) &&
          !verifyCsrf(event.headers.origin, event.headers["x-csrf-token"], token, allowedOrigins)
        )
          throw new HttpError(403, "The request could not be verified.");
        if (!personal) throw new HttpError(503, "Account data is not available right now.");

        if (event.rawPath === "/api/me/deletion") {
          if (method !== "POST") return json(405, { error: "Method not allowed." });
          if (!deletion) throw new HttpError(503, "Account deletion is not available right now.");
          const result = await deletion.request(session.sub);
          return {
            ...json(202, result),
            cookies: [clearSessionCookie(environment)],
          };
        }

        if (event.rawPath === "/api/me/import") {
          if (method !== "POST") return json(405, { error: "Method not allowed." });
          const putShortcutIfAbsent = personal.putShortcutIfAbsent?.bind(personal);
          const putSettingIfAbsent = personal.putSettingIfAbsent?.bind(personal);
          const authenticateAnonymousOwner = personal.authenticateAnonymousOwner?.bind(personal);
          const importDraft = drafts?.importDraft?.bind(drafts);
          if (!putShortcutIfAbsent || !putSettingIfAbsent)
            throw new HttpError(503, "Account import is not available right now.");
          const input = importInputSchema.parse(bodyOf(event));
          let sourceOwner: DraftOwner | undefined;
          if (input.anonymousDrafts) {
            if (!authenticateAnonymousOwner || !importDraft)
              throw new HttpError(503, "Anonymous draft import is not available right now.");
            const authenticated = await authenticateAnonymousOwner(
              input.anonymousDrafts.ownerId,
              `Anonymous ${input.anonymousDrafts.secret}`,
            );
            sourceOwner = { scope: "anonymous", id: authenticated.ownerId };
          }
          const items: Array<{
            type: "shortcut" | "setting" | "draft";
            id: string;
            status: "imported" | "existing" | "failed";
            error?: string;
          }> = [];
          const recordItem = async (
            type: "shortcut" | "setting" | "draft",
            id: string,
            operation: () => Promise<"imported" | "existing">,
          ) => {
            try {
              items.push({ type, id, status: await operation() });
            } catch (error) {
              if (!(error instanceof HttpError))
                console.error("Account import item failed", {
                  requestId: event.requestContext.requestId,
                  type,
                  id,
                  error: error instanceof Error ? error.name : "UnknownError",
                });
              items.push({
                type,
                id,
                status: "failed",
                error:
                  error instanceof HttpError
                    ? error.message
                    : "This item could not be imported. Please try again.",
              });
            }
          };
          for (const shortcut of input.shortcuts) {
            await recordItem("shortcut", shortcut.id, async () =>
              (await putShortcutIfAbsent(session.sub, shortcut)) ? "imported" : "existing",
            );
          }
          for (const setting of input.settings) {
            await recordItem("setting", setting.key, async () =>
              (await putSettingIfAbsent(session.sub, setting)) ? "imported" : "existing",
            );
          }
          if (input.anonymousDrafts && sourceOwner && importDraft) {
            const source = sourceOwner;
            const destination: DraftOwner = { scope: "account", id: session.sub };
            for (const kind of input.anonymousDrafts.kinds) {
              await recordItem(
                "draft",
                kind,
                async () => (await importDraft(source, destination, kind)).status,
              );
            }
          }
          return json(200, importResultSchema.parse({ items }));
        }

        if (event.rawPath === "/api/me/shortcuts") {
          if (method !== "GET") return json(405, { error: "Method not allowed." });
          return json(200, { shortcuts: await personal.listShortcuts(session.sub) });
        }
        if (event.rawPath === "/api/me/settings") {
          if (method !== "GET") return json(405, { error: "Method not allowed." });
          return json(200, { settings: await personal.listSettings(session.sub) });
        }
        const shortcutMatch = /^\/api\/me\/shortcuts\/([^/]+)$/.exec(event.rawPath);
        if (shortcutMatch) {
          const id = z.uuid().parse(decodePathPart(shortcutMatch[1]));
          if (method === "GET")
            return json(200, { shortcut: await personal.getShortcut(session.sub, id) });
          if (method === "PUT") {
            const shortcut = shortcutSchema.parse(bodyOf(event));
            if (shortcut.id !== id) throw new HttpError(400, "The shortcut ID does not match.");
            return json(200, { shortcut: await personal.putShortcut(session.sub, shortcut) });
          }
          if (method === "DELETE") {
            await personal.deleteShortcut(session.sub, id);
            return json(200, { ok: true });
          }
          return json(405, { error: "Method not allowed." });
        }
        const settingMatch = /^\/api\/me\/settings\/([^/]+)$/.exec(event.rawPath);
        if (settingMatch) {
          const key = decodePathPart(settingMatch[1]);
          if (method === "GET")
            return json(200, { setting: await personal.getSetting(session.sub, key) });
          if (method === "PUT") {
            const input = z.object({ value: z.string() }).parse(bodyOf(event));
            const setting = settingSchema.parse({ key, value: input.value });
            return json(200, { setting: await personal.putSetting(session.sub, setting) });
          }
          if (method === "DELETE") {
            await personal.deleteSetting(session.sub, key);
            return json(200, { ok: true });
          }
          return json(405, { error: "Method not allowed." });
        }
        const draftReadMatch = /^\/api\/me\/drafts\/(run-sheet|stage-plan)$/.exec(event.rawPath);
        if (draftReadMatch) {
          if (!drafts) throw new HttpError(503, "Account drafts are not available right now.");
          if (method !== "GET") return json(405, { error: "Method not allowed." });
          const draft = await drafts.getDraft(
            { scope: "account", id: session.sub },
            draftKindSchema.parse(draftReadMatch[1]),
          );
          return json(200, { draft });
        }
        const draftStageMatch =
          /^\/api\/me\/drafts\/(run-sheet|stage-plan)\/staging(?:\/([^/]+)(?:\/(validate|commit))?)?$/.exec(
            event.rawPath,
          );
        if (draftStageMatch) {
          if (!drafts) throw new HttpError(503, "Account drafts are not available right now.");
          const draftOwner: DraftOwner = { scope: "account", id: session.sub };
          const kind = draftKindSchema.parse(draftStageMatch[1]);
          const stageId = draftStageMatch[2];
          const validate = draftStageMatch[3] === "validate";
          const commit = draftStageMatch[3] === "commit";
          if (!stageId) {
            if (method !== "POST") return json(405, { error: "Method not allowed." });
            return json(201, await drafts.createStage(draftOwner, kind));
          }
          const id = z.uuid().parse(decodePathPart(stageId));
          if (validate) {
            if (method !== "POST") return json(405, { error: "Method not allowed." });
            return json(200, await drafts.validateStage(draftOwner, kind, id));
          }
          if (commit) {
            if (method !== "POST") return json(405, { error: "Method not allowed." });
            return json(200, await drafts.commitStage(draftOwner, kind, id));
          }
          if (method !== "GET") return json(405, { error: "Method not allowed." });
          return json(200, await drafts.createDownload(draftOwner, kind, id));
        }
        return json(404, { error: "Route not found." });
      }
      if (event.rawPath === "/api/feedback") {
        if (method !== "POST") return json(405, { error: "Method not allowed." });
        if (!sendFeedback) throw new HttpError(503, "Feedback is not available right now.");
        const feedback = feedbackSchema.parse(bodyOf(event));
        if (!feedback.website) {
          try {
            await sendFeedback(feedback);
          } catch (error) {
            console.error("Feedback could not be sent", {
              requestId: event.requestContext.requestId,
              error: error instanceof Error ? error.name : "UnknownError",
            });
            throw new HttpError(502, "Your feedback could not be sent. Please try again.");
          }
        }
        return json(202, { ok: true });
      }
      if (method === "POST" && event.rawPath === "/api/groups") {
        return json(201, await store.createGroup(createGroupSchema.parse(bodyOf(event))));
      }
      if (method === "POST" && event.rawPath === "/api/concerts") {
        return json(201, await store.create(createConcertSchema.parse(bodyOf(event))));
      }
      const groupMatch = /^\/api\/groups\/([^/]+)(?:\/(concerts|view-share))?$/.exec(event.rawPath);
      const groupViewMatch = /^\/api\/group-views\/([^/]+)$/.exec(event.rawPath);
      const match =
        /^\/api\/concerts\/([^/]+)(?:\/(history|undo|run-sheet-share|help-share))?$/.exec(
          event.rawPath,
        );
      const runSheetMatch = /^\/api\/run-sheets\/([^/]+)$/.exec(event.rawPath);
      const helpMatch = /^\/api\/help\/([^/]+)$/.exec(event.rawPath);
      if (!match && !groupMatch && !groupViewMatch && !runSheetMatch && !helpMatch)
        return json(404, { error: "Route not found." });
      const id = z
        .uuid()
        .parse((groupMatch ?? groupViewMatch ?? match ?? runSheetMatch ?? helpMatch)![1]);
      const authorization = event.headers.authorization;
      if (!authorization?.startsWith("Bearer "))
        throw new HttpError(401, "A sharing key is required.");
      const token = authorization.slice(7);
      if (!/^[A-Za-z0-9_-]{43}$/.test(token))
        throw new HttpError(401, "The sharing key is malformed.");
      if (helpMatch) {
        if (method === "GET") return json(200, await store.readHelp(id, token));
        if (method === "PATCH")
          return json(
            200,
            await store.signUpHelp(id, token, helpSignupSchema.parse(bodyOf(event))),
          );
        return json(405, { error: "Method not allowed." });
      }
      if (groupViewMatch) {
        if (method === "GET") return json(200, await store.readGroupView(id, token));
        return json(405, { error: "Method not allowed." });
      }
      if (runSheetMatch) {
        if (method === "GET") return json(200, await store.readRunSheet(id, token));
        return json(405, { error: "Method not allowed." });
      }
      if (groupMatch) {
        if (method === "POST" && groupMatch[2] === "view-share")
          return json(200, await store.shareGroupView(id, token));
        if (method === "GET" && !groupMatch[2]) return json(200, await store.readGroup(id, token));
        if (method === "PATCH" && !groupMatch[2])
          return json(200, await store.editGroup(id, token, groupEditSchema.parse(bodyOf(event))));
        if (method === "POST" && groupMatch[2] === "concerts")
          return json(
            201,
            await store.createGroupConcert(id, token, createConcertSchema.parse(bodyOf(event))),
          );
        return json(405, { error: "Method not allowed." });
      }
      if (!match) return json(404, { error: "Route not found." });
      if (method === "POST" && match[2] === "help-share")
        return json(200, await store.shareHelp(id, token));
      if (method === "POST" && match[2] === "run-sheet-share")
        return json(200, await store.shareRunSheet(id, token));
      if (method === "GET" && match[2] === "history")
        return json(200, await store.history(id, token));
      if (method === "POST" && match[2] === "undo") {
        const input = z
          .object({ expectedRevision: z.number().int().nonnegative() })
          .parse(bodyOf(event));
        return json(200, await store.undo(id, token, input.expectedRevision));
      }
      if (method === "GET" && !match[2]) return json(200, await store.read(id, token));
      if (method === "PATCH" && !match[2])
        return json(200, await store.edit(id, token, commandSchema.parse(bodyOf(event))));
      return json(405, { error: "Method not allowed." });
    } catch (error) {
      if (error instanceof HttpError) return json(error.status, { error: error.message });
      if (error instanceof z.ZodError)
        return json(400, {
          error: "Invalid input.",
          details: error.issues.map((issue) => issue.message),
        });
      if (error instanceof DomainError) return json(409, { error: error.message });
      if (
        error instanceof Error &&
        error.name === "TransactionCanceledException" &&
        "CancellationReasons" in error &&
        Array.isArray(error.CancellationReasons) &&
        error.CancellationReasons.some(
          (reason: { Code?: string }) => reason.Code === "ConditionalCheckFailed",
        )
      ) {
        return json(
          409,
          event.rawPath.startsWith("/api/me/")
            ? { error: "Your account is being removed or the data changed. Refresh and try again." }
            : { error: "Someone else saved an edit first. Refresh and try again." },
        );
      }
      console.error("Concert request failed", {
        requestId: event.requestContext.requestId,
        error: error instanceof Error ? error.name : "UnknownError",
      });
      return json(
        500,
        event.rawPath.startsWith("/api/me/")
          ? { error: "Your account data could not be loaded or saved. Please try again." }
          : { error: "The concert could not be saved or loaded. Please try again." },
      );
    }
  };
}

let store: ConcertStore | undefined;
let sendFeedback: FeedbackSender | undefined;
let sessions: SessionStore | undefined;
let auth: AuthService | undefined;
let personal: PersonalStore | undefined;
let drafts: DraftStore | undefined;
let deletion: AccountDeletionService | undefined;
export async function handler(event: APIGatewayProxyEventV2) {
  const table = process.env.TABLE_NAME;
  if (!table) throw new Error("TABLE_NAME must be configured.");
  store ??= new ConcertStore(table);
  sessions ??= new SessionStore(table);
  personal ??= new PersonalStore(table);
  if (process.env.DRAFT_BUCKET)
    drafts ??= new DraftStore(process.env.DRAFT_BUCKET, undefined, undefined, personal);
  if (process.env.ACCOUNT_DELETION_QUEUE_URL)
    deletion ??= new AccountDeletionService(
      table,
      new SqsDeletionQueue(process.env.ACCOUNT_DELETION_QUEUE_URL),
    );
  if (process.env.USER_POOL_CLIENT_ID)
    auth ??= new AuthService(process.env.USER_POOL_CLIENT_ID, undefined, process.env.USER_POOL_ID);
  const feedbackAddress = process.env.FEEDBACK_EMAIL;
  if (feedbackAddress) sendFeedback ??= createSesFeedbackSender(feedbackAddress, process.env.STAGE);
  const allowedOrigins = process.env.ACCOUNT_ALLOWED_ORIGINS?.split(",").filter(Boolean) ?? [];
  return createHandler(
    store,
    sendFeedback,
    sessions,
    allowedOrigins,
    auth,
    (process.env.STAGE as "prod" | "dev" | "local" | undefined) ?? "dev",
    personal,
    drafts,
    deletion,
  )(event);
}

function decodePathPart(value: string) {
  try {
    return decodeURIComponent(value);
  } catch {
    throw new HttpError(400, "The request path is invalid.");
  }
}
