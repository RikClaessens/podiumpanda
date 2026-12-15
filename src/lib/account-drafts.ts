import { z } from "zod";
import { draftKindSchema, draftSchema, type DraftKind } from "../../shared/personal";
import { snapshotSchema, type Snapshot } from "../../shared/model";
import type { AccountFetch } from "./account";

export type DraftFetch = AccountFetch;
export type DraftScope = "account" | "anonymous";
export type AnonymousOwnerCredentials = { ownerId: string; secret: string };
export type AccountDraftRecord = { versionId: string; snapshot: Snapshot };
type AccountDraftApi = {
  read: (path: string) => Promise<unknown>;
  mutate: (
    path: string,
    body: unknown,
    method?: "POST" | "PUT" | "PATCH" | "DELETE",
  ) => Promise<unknown>;
};
type DraftStorage = Pick<Storage, "getItem" | "setItem">;

const ownerStorageKey = "podiumpanda.anonymous-draft-owner.v1";
const ownerSchema = z.object({
  ownerId: z.uuid(),
  secret: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
});
const stageSchema = z.object({
  stagingId: z.uuid(),
  url: z.url(),
  fields: z.record(z.string(), z.string()),
});
const pointerSchema = z.object({
  versionId: z.uuid(),
  url: z.url(),
});
const responseErrorSchema = z.object({ error: z.string() });

export class AccountDraftError extends Error {
  readonly status: number;

  constructor(message: string, status = 0) {
    super(message);
    this.name = "AccountDraftError";
    this.status = status;
  }
}

export class AccountDraftSaveError extends Error {
  readonly canonical: AccountDraftRecord | null;
  readonly originalError: unknown;
  readonly reconciliationError: unknown;

  constructor(
    originalError: unknown,
    canonical: AccountDraftRecord | null,
    reconciliationError?: unknown,
  ) {
    super("The draft save could not be confirmed. Reload the current draft before trying again.");
    this.name = "AccountDraftSaveError";
    this.canonical = canonical;
    this.originalError = originalError;
    this.reconciliationError = reconciliationError;
  }
}

function assertUploadUrl(value: string) {
  const parsed = new URL(value);
  if (parsed.protocol !== "https:") throw new AccountDraftError("The draft upload URL is invalid.");
  return parsed.href;
}

function equalSnapshots(left: Snapshot, right: Snapshot) {
  return JSON.stringify(left) === JSON.stringify(right);
}

export class AccountDraftClient {
  private fetcher: DraftFetch;
  private storage: DraftStorage | null;
  private account?: AccountDraftApi;
  private owner: AnonymousOwnerCredentials | null = null;
  private pendingSaves = new Map<string, Promise<AccountDraftRecord>>();
  private reloadRequired = new Set<string>();
  private knownVersions = new Map<string, string | null>();

  constructor({
    fetcher = (input, init) => fetch(input, init),
    storage,
    account,
  }: {
    fetcher?: DraftFetch;
    storage?: DraftStorage;
    account?: AccountDraftApi;
  } = {}) {
    this.fetcher = fetcher;
    this.storage = storage ?? null;
    this.account = account;
  }

  async getAnonymousOwner(): Promise<AnonymousOwnerCredentials> {
    if (this.owner) return this.owner;
    const savedOwner = this.getSavedAnonymousOwner();
    if (savedOwner) return savedOwner;

    const response = await this.fetchJson("/api/anonymous/owners", {
      method: "POST",
      credentials: "same-origin",
      cache: "no-store",
    });
    const owner = ownerSchema.parse(response);
    this.getStorage().setItem(ownerStorageKey, JSON.stringify(owner));
    this.owner = owner;
    return owner;
  }

  getSavedAnonymousOwner(): AnonymousOwnerCredentials | null {
    if (this.owner) return this.owner;
    const saved = this.getStorage().getItem(ownerStorageKey);
    if (saved === null) return null;
    let parsed: unknown;
    try {
      parsed = JSON.parse(saved);
    } catch {
      throw new AccountDraftError(
        "The anonymous draft owner is unreadable. Keep using this browser until its data can be recovered.",
      );
    }
    const owner = ownerSchema.parse(parsed);
    this.owner = owner;
    return owner;
  }

  async load(kind: DraftKind, scope: DraftScope = "anonymous"): Promise<AccountDraftRecord | null> {
    const parsedKind = draftKindSchema.parse(kind);
    const key = this.versionKey(parsedKind, scope);
    let canonical: AccountDraftRecord | null;
    try {
      canonical = await this.readCanonical(parsedKind, scope);
    } catch (error) {
      this.reloadRequired.add(key);
      throw error;
    }
    this.reloadRequired.delete(key);
    this.knownVersions.set(key, canonical?.versionId ?? null);
    return canonical;
  }

  async save(
    kind: DraftKind,
    snapshot: Snapshot,
    scope: DraftScope = "anonymous",
  ): Promise<AccountDraftRecord> {
    const parsed = draftSchema.parse({ kind, snapshot });
    const parsedKind = draftKindSchema.parse(parsed.kind);
    const key = this.versionKey(parsedKind, scope);
    const previous = this.pendingSaves.get(key);
    const operation = (async () => {
      if (previous) await previous;
      if (this.reloadRequired.has(key)) {
        let canonical: AccountDraftRecord | null;
        try {
          canonical = await this.readCanonical(parsedKind, scope);
        } catch (error) {
          throw new AccountDraftSaveError(error, null, error);
        }
        this.reloadRequired.delete(key);
        this.knownVersions.set(key, canonical?.versionId ?? null);
        if (!canonical) return this.saveOnce(parsedKind, parsed.snapshot, scope);
        if (canonical && equalSnapshots(canonical.snapshot, parsed.snapshot)) return canonical;
        throw new AccountDraftSaveError(
          new Error("The current draft differs from this edit."),
          canonical,
        );
      }
      let currentVersion: string | null;
      try {
        currentVersion = await this.readPointer(parsedKind, scope);
      } catch (error) {
        this.reloadRequired.add(key);
        throw new AccountDraftSaveError(error, null, error);
      }
      if (!this.knownVersions.has(key) && currentVersion === null) {
        this.knownVersions.set(key, null);
      } else if (currentVersion !== this.knownVersions.get(key)) {
        let canonical: AccountDraftRecord | null;
        try {
          canonical = await this.readCanonical(parsedKind, scope);
        } catch (error) {
          this.reloadRequired.add(key);
          throw new AccountDraftSaveError(error, null, error);
        }
        this.reloadRequired.add(key);
        throw new AccountDraftSaveError(
          new Error("The saved draft changed in another session."),
          canonical,
        );
      }
      return this.saveOnce(parsedKind, parsed.snapshot, scope);
    })();
    this.pendingSaves.set(key, operation);
    try {
      return await operation;
    } finally {
      if (this.pendingSaves.get(key) === operation) this.pendingSaves.delete(key);
    }
  }

  private async saveOnce(
    kind: DraftKind,
    snapshot: Snapshot,
    scope: DraftScope,
  ): Promise<AccountDraftRecord> {
    const basePath = await this.basePath(kind, scope);
    try {
      const serialized = JSON.stringify({ kind, snapshot });
      if (new TextEncoder().encode(serialized).byteLength > 5 * 1024 * 1024)
        throw new AccountDraftError("The draft is too large to save.");
      const stage = stageSchema.parse(
        await this.request(scope, `${basePath}/staging`, "POST", undefined),
      );
      const form = new FormData();
      for (const [key, value] of Object.entries(stage.fields)) form.append(key, value);
      form.append("file", new Blob([serialized], { type: "application/json" }), "draft.json");
      const upload = await this.fetcher(assertUploadUrl(stage.url), {
        method: "POST",
        body: form,
        credentials: "omit",
        cache: "no-store",
      });
      if (!upload.ok) throw new AccountDraftError("The draft upload failed.", upload.status);

      const validation = z.object({
        kind: draftKindSchema,
        byteLength: z.number().int().nonnegative(),
      });
      const checked = validation.parse(
        await this.request(scope, `${basePath}/staging/${stage.stagingId}/validate`, "POST"),
      );
      if (checked.kind !== kind)
        throw new AccountDraftError("The uploaded draft did not match the selected tool.");
      const committed = z
        .object({ versionId: z.uuid() })
        .parse(await this.request(scope, `${basePath}/staging/${stage.stagingId}/commit`, "POST"));
      this.knownVersions.set(this.versionKey(kind, scope), committed.versionId);
      return { versionId: committed.versionId, snapshot };
    } catch (error) {
      let canonical: AccountDraftRecord | null = null;
      try {
        canonical = await this.readCanonical(kind, scope);
      } catch (reconciliationError) {
        this.reloadRequired.add(this.versionKey(kind, scope));
        throw new AccountDraftSaveError(error, null, reconciliationError);
      }
      if (!canonical) throw new AccountDraftSaveError(error, null);
      if (equalSnapshots(canonical.snapshot, snapshot)) {
        this.knownVersions.set(this.versionKey(kind, scope), canonical.versionId);
        return canonical;
      }
      this.reloadRequired.add(this.versionKey(kind, scope));
      throw new AccountDraftSaveError(error, canonical);
    }
  }

  private async readCanonical(
    kind: DraftKind,
    scope: DraftScope,
  ): Promise<AccountDraftRecord | null> {
    const pointer = await this.readPointerRecord(kind, scope);
    if (!pointer) return null;
    const url = assertUploadUrl(pointer.url);
    const response = await this.fetcher(url, { credentials: "omit", cache: "no-store" });
    const payload = await this.readJsonResponse(response);
    const draft = draftSchema.parse(payload);
    if (draft.kind !== kind)
      throw new AccountDraftError("The saved draft does not match the selected tool.");
    return {
      versionId: pointer.versionId,
      snapshot: snapshotSchema.parse(draft.snapshot),
    };
  }

  private async readPointer(kind: DraftKind, scope: DraftScope): Promise<string | null> {
    return (await this.readPointerRecord(kind, scope))?.versionId ?? null;
  }

  private async readPointerRecord(kind: DraftKind, scope: DraftScope) {
    const basePath = await this.basePath(kind, scope);
    return z
      .object({ draft: z.union([pointerSchema, z.null()]) })
      .parse(await this.request(scope, basePath, "GET")).draft;
  }

  private async request(
    scope: DraftScope,
    path: string,
    method: "GET" | "POST",
    body?: unknown,
  ): Promise<unknown> {
    if (scope === "account") {
      if (!this.account) throw new AccountDraftError("Sign in to access account drafts.", 401);
      return method === "GET" ? this.account.read(path) : this.account.mutate(path, body, method);
    }
    const owner = await this.getAnonymousOwner();
    return this.fetchJson(path, {
      method,
      credentials: "same-origin",
      cache: "no-store",
      headers: { authorization: `Anonymous ${owner.secret}` },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  }

  private async basePath(kind: DraftKind, scope: DraftScope) {
    if (scope === "account") return `/api/me/drafts/${kind}`;
    const owner = await this.getAnonymousOwner();
    return `/api/anonymous/owners/${encodeURIComponent(owner.ownerId)}/drafts/${kind}`;
  }

  private versionKey(kind: DraftKind, scope: DraftScope) {
    return `${scope}:${kind}`;
  }

  private async fetchJson(path: string, init?: RequestInit): Promise<unknown> {
    const response = await this.fetcher(path, {
      ...init,
      headers: {
        ...(init?.body ? { "content-type": "application/json" } : {}),
        ...init?.headers,
      },
    });
    return this.readJsonResponse(response);
  }

  private getStorage(): DraftStorage {
    if (this.storage) return this.storage;
    if (typeof window === "undefined")
      throw new AccountDraftError("Online drafts are only available in a browser.");
    try {
      this.storage = window.localStorage;
      return this.storage;
    } catch (error) {
      throw new AccountDraftError(
        error instanceof Error
          ? `Browser storage is unavailable: ${error.message}`
          : "Browser storage is unavailable.",
      );
    }
  }

  private async readJsonResponse(response: Response): Promise<unknown> {
    let data: unknown;
    try {
      data = await response.json();
    } catch {
      data = null;
    }
    if (!response.ok) {
      const parsed = responseErrorSchema.safeParse(data);
      throw new AccountDraftError(
        parsed.success ? parsed.data.error : "The online draft request failed.",
        response.status,
      );
    }
    return data;
  }
}
