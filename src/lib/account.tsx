import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { QueryClient, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { AccountSettingsBridge } from "./account-settings";

export type AccountFetch = (input: string, init?: RequestInit) => Promise<Response>;
type SessionStatus = { authenticated: boolean };
type AccountSessionSnapshot = {
  loading: boolean;
  authenticated: boolean;
  error: string | null;
};

export interface AccountBroadcastChannel {
  addEventListener: (type: "message", listener: (event: { data: unknown }) => void) => void;
  removeEventListener: (type: "message", listener: (event: { data: unknown }) => void) => void;
  postMessage: (data: unknown) => void;
  close: () => void;
}

export class AccountApiError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "AccountApiError";
    this.status = status;
  }
}

export class AccountSessionChangedError extends Error {
  constructor() {
    super("The account session changed before the request completed.");
    this.name = "AccountSessionChangedError";
  }
}

const authenticatedSessionSchema = z.object({
  authenticated: z.literal(true),
  csrfToken: z.string().min(1),
});
const anonymousSessionSchema = z.object({ authenticated: z.literal(false) });
const errorSchema = z.object({ error: z.string() });

function assertApiPath(path: string) {
  if (!path.startsWith("/api/") || path.startsWith("//") || path.includes("://"))
    throw new Error("Account requests must use a same-origin API path.");
}

export class AccountClient {
  private fetcher: AccountFetch;
  private csrfToken: string | null = null;
  private generation = 0;

  constructor(fetcher: AccountFetch = (input, init) => fetch(input, init)) {
    this.fetcher = fetcher;
  }

  async loadSession(signal?: AbortSignal): Promise<SessionStatus> {
    let data: unknown;
    try {
      data = await this.execute("/api/session", "GET", undefined, false, signal);
    } catch (error) {
      if (error instanceof AccountApiError && error.status === 401) this.csrfToken = null;
      throw error;
    }
    const authenticated = authenticatedSessionSchema.safeParse(data);
    if (authenticated.success) {
      this.csrfToken = authenticated.data.csrfToken;
      return { authenticated: true };
    }
    if (anonymousSessionSchema.safeParse(data).success) {
      this.csrfToken = null;
      return { authenticated: false };
    }
    this.csrfToken = null;
    throw new AccountApiError(502, "The account session response was invalid.");
  }

  async read<T = unknown>(path: string, signal?: AbortSignal): Promise<T> {
    assertApiPath(path);
    await this.requireSession();
    return (await this.execute(path, "GET", undefined, false, signal)) as T;
  }

  async mutate<T = unknown>(
    path: string,
    body: unknown,
    method: "POST" | "PUT" | "PATCH" | "DELETE" = "PUT",
    signal?: AbortSignal,
  ): Promise<T> {
    assertApiPath(path);
    await this.requireSession();
    return (await this.execute(path, method, body, true, signal)) as T;
  }

  async authenticate<T = unknown>(path: string, body: unknown): Promise<T> {
    assertApiPath(path);
    if (!path.startsWith("/api/auth/"))
      throw new Error("Unauthenticated requests are limited to account-auth routes.");
    return (await this.execute(path, "POST", body, false)) as T;
  }

  async signOut() {
    if (!this.csrfToken) {
      const session = await this.loadSession();
      if (!session.authenticated) {
        this.invalidateSession();
        return;
      }
    }
    await this.execute("/api/auth/sign-out", "POST", undefined, true);
    this.invalidateSession();
  }

  invalidateSession() {
    this.generation++;
    this.csrfToken = null;
  }

  private async requireSession() {
    if (!this.csrfToken) {
      const session = await this.loadSession();
      if (!session.authenticated)
        throw new AccountApiError(401, "Your account session has expired. Sign in again.");
    }
  }

  private async execute(
    path: string,
    method: string,
    body: unknown,
    requireCsrf: boolean,
    signal?: AbortSignal,
  ): Promise<unknown> {
    const generation = this.generation;
    const headers: Record<string, string> = {};
    if (body !== undefined) headers["content-type"] = "application/json";
    if (requireCsrf) {
      if (!this.csrfToken) throw new AccountApiError(401, "Sign in to continue.");
      headers["x-csrf-token"] = this.csrfToken;
    }
    let response: Response;
    try {
      response = await this.fetcher(path, {
        method,
        credentials: "same-origin",
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        cache: "no-store",
        signal,
      });
    } catch (error) {
      if (generation !== this.generation) throw new AccountSessionChangedError();
      if (error instanceof Error && error.name === "AbortError") throw error;
      throw new AccountApiError(0, "Could not reach the account service. Check your connection.");
    }
    let data: unknown;
    try {
      data = await response.json();
    } catch {
      data = null;
    }
    if (generation !== this.generation) throw new AccountSessionChangedError();
    if (!response.ok) {
      const parsed = errorSchema.safeParse(data);
      throw new AccountApiError(
        response.status,
        parsed.success ? parsed.data.error : "The account request failed.",
      );
    }
    return data;
  }
}

const accountChannelName = "podiumpanda-account";

function createAccountChannel(): AccountBroadcastChannel | null {
  if (typeof BroadcastChannel === "undefined") return null;
  return new BroadcastChannel(accountChannelName);
}

export class AccountSessionController {
  private client: AccountClient;
  private queryClient: QueryClient;
  private channelFactory: () => AccountBroadcastChannel | null;
  private channel: AccountBroadcastChannel | null = null;
  private listeners = new Set<() => void>();
  private settingsBridge: AccountSettingsBridge | null = null;
  private state: AccountSessionSnapshot = {
    loading: true,
    authenticated: false,
    error: null,
  };
  private started = false;
  private messageHandler = (event: { data: unknown }) => {
    if (
      typeof event.data === "object" &&
      event.data !== null &&
      "type" in event.data &&
      event.data.type === "signed-out"
    )
      void this.clearSession(false);
  };

  constructor(
    client: AccountClient,
    queryClient: QueryClient,
    channelFactory: () => AccountBroadcastChannel | null = createAccountChannel,
  ) {
    this.client = client;
    this.queryClient = queryClient;
    this.channelFactory = channelFactory;
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = () => this.state;
  getServerSnapshot = () => this.state;

  async start() {
    if (this.started) return;
    this.started = true;
    if (typeof window !== "undefined" && !this.settingsBridge)
      this.settingsBridge = new AccountSettingsBridge();
    this.channel = this.channelFactory();
    this.channel?.addEventListener("message", this.messageHandler);
    await this.refresh();
  }

  stop() {
    this.started = false;
    this.channel?.removeEventListener("message", this.messageHandler);
    this.channel?.close();
    this.channel = null;
  }

  async refresh(): Promise<boolean> {
    this.update({ loading: true, error: null });
    try {
      const session = await this.client.loadSession();
      if (session.authenticated) {
        let error: string | null = null;
        if (this.settingsBridge) {
          try {
            await this.settingsBridge.activate({ read: (path) => this.client.read(path) });
          } catch (failure) {
            error = this.messageFor(failure);
          }
        }
        this.update({ loading: false, authenticated: true, error });
      } else {
        this.settingsBridge?.restore();
        if (this.state.authenticated) await this.clearAccountQueries();
        this.update({ loading: false, authenticated: false, error: null });
      }
      return true;
    } catch (error) {
      if (error instanceof AccountSessionChangedError) return false;
      this.update({ loading: false, error: this.messageFor(error) });
      return false;
    }
  }

  async read<T = unknown>(path: string, signal?: AbortSignal): Promise<T> {
    try {
      const result = await this.client.read<T>(path, signal);
      this.update({ error: null });
      return result;
    } catch (error) {
      await this.handleRequestError(error);
      throw error;
    }
  }

  async mutate<T = unknown>(
    path: string,
    body: unknown,
    method: "POST" | "PUT" | "PATCH" | "DELETE" = "PUT",
    signal?: AbortSignal,
  ): Promise<T> {
    try {
      const result = await this.client.mutate<T>(path, body, method, signal);
      this.update({ error: null });
      return result;
    } catch (error) {
      await this.handleRequestError(error);
      throw error;
    }
  }

  async authenticate<T = unknown>(path: string, body: unknown): Promise<T> {
    try {
      const result = await this.client.authenticate<T>(path, body);
      this.update({ error: null });
      if (path === "/api/auth/sign-in" && !(await this.refresh()))
        throw new AccountApiError(
          0,
          "Sign-in succeeded, but the account session could not be loaded.",
        );
      return result;
    } catch (error) {
      this.update({ error: this.messageFor(error) });
      throw error;
    }
  }

  async saveSetting(key: string, value: string) {
    if (!this.state.authenticated)
      throw new AccountApiError(401, "Sign in to save account settings.");
    if (!this.settingsBridge && typeof window !== "undefined")
      this.settingsBridge = new AccountSettingsBridge();
    if (!this.settingsBridge) throw new AccountApiError(0, "Account settings are not available.");
    try {
      await this.settingsBridge.save(this, key, value);
      this.update({ error: null });
    } catch (error) {
      await this.handleRequestError(error);
      throw error;
    }
  }

  async signOut() {
    try {
      await this.client.signOut();
    } catch (error) {
      this.update({ error: this.messageFor(error) });
      throw error;
    }
    await this.clearSession(true);
  }

  private async handleRequestError(error: unknown) {
    if (error instanceof AccountApiError && error.status === 401) {
      await this.clearSession(true);
      this.update({ error: this.messageFor(error) });
      return;
    }
    if (!(error instanceof AccountSessionChangedError))
      this.update({ error: this.messageFor(error) });
  }

  private async clearSession(broadcast: boolean) {
    this.settingsBridge?.restore();
    this.client.invalidateSession();
    await this.clearAccountQueries();
    this.update({ loading: false, authenticated: false, error: null });
    if (broadcast) this.channel?.postMessage({ type: "signed-out" });
  }

  private async clearAccountQueries() {
    const accountQuery = {
      predicate: (query: { queryKey: readonly unknown[] }) => query.queryKey[0] === "account",
    };
    await this.queryClient.cancelQueries(accountQuery);
    this.queryClient.removeQueries(accountQuery);
  }

  private update(patch: Partial<AccountSessionSnapshot>) {
    this.state = { ...this.state, ...patch };
    for (const listener of this.listeners) listener();
  }

  private messageFor(error: unknown) {
    return error instanceof Error ? error.message : "The account request failed.";
  }
}

type AccountContextValue = AccountSessionSnapshot & {
  refresh: () => Promise<boolean>;
  read: <T = unknown>(path: string, signal?: AbortSignal) => Promise<T>;
  mutate: <T = unknown>(
    path: string,
    body: unknown,
    method?: "POST" | "PUT" | "PATCH" | "DELETE",
    signal?: AbortSignal,
  ) => Promise<T>;
  authenticate: <T = unknown>(path: string, body: unknown) => Promise<T>;
  saveSetting: (key: string, value: string) => Promise<void>;
  signOut: () => Promise<void>;
};

const AccountContext = createContext<AccountContextValue | null>(null);
const disabledAccountSnapshot: AccountSessionSnapshot = {
  loading: false,
  authenticated: false,
  error: null,
};

export function AccountProvider({
  children,
  client,
  enabled = true,
}: {
  children: ReactNode;
  client?: AccountClient;
  enabled?: boolean;
}) {
  const queryClient = useQueryClient();
  const [controller] = useState(
    () => new AccountSessionController(client ?? new AccountClient(), queryClient),
  );
  const controllerSnapshot = useSyncExternalStore(
    controller.subscribe,
    controller.getSnapshot,
    controller.getServerSnapshot,
  );
  const snapshot = enabled ? controllerSnapshot : disabledAccountSnapshot;
  const actions = useMemo(
    () => ({
      refresh: () => controller.refresh(),
      read: <T,>(path: string, signal?: AbortSignal) => controller.read<T>(path, signal),
      mutate: <T,>(
        path: string,
        body: unknown,
        method: "POST" | "PUT" | "PATCH" | "DELETE" = "PUT",
        signal?: AbortSignal,
      ) => controller.mutate<T>(path, body, method, signal),
      authenticate: <T,>(path: string, body: unknown) => controller.authenticate<T>(path, body),
      saveSetting: (key: string, value: string) => controller.saveSetting(key, value),
      signOut: () => controller.signOut(),
    }),
    [controller],
  );
  const value = useMemo<AccountContextValue>(
    () => ({ ...snapshot, ...actions }),
    [actions, snapshot],
  );
  useEffect(() => {
    if (!enabled) return;
    void controller.start();
    return () => controller.stop();
  }, [controller, enabled]);
  return (
    <AccountContext.Provider value={value}>
      {snapshot.error && (
        <p role="alert" className="mx-auto max-w-7xl px-5 pt-3 text-sm text-destructive">
          {snapshot.error}
        </p>
      )}
      {children}
    </AccountContext.Provider>
  );
}

export function useAccount() {
  const account = useContext(AccountContext);
  if (!account) throw new Error("AccountProvider is required.");
  return account;
}
