import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";
import {
  AccountApiError,
  AccountClient,
  AccountSessionChangedError,
  AccountSessionController,
  type AccountBroadcastChannel,
} from "./account";

const csrfToken = "c".repeat(43);
const sessionResponse = { authenticated: true, csrfToken };

function response(data: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => data,
  } as Response;
}

class BroadcastBus {
  private listeners = new Set<(event: { data: unknown }) => void>();

  createChannel(): AccountBroadcastChannel {
    return {
      addEventListener: (_type, listener) => this.listeners.add(listener),
      removeEventListener: (_type, listener) => this.listeners.delete(listener),
      postMessage: (data) => {
        for (const listener of this.listeners) listener({ data });
      },
      close: () => {},
    };
  }
}

describe("account session client", () => {
  it("uses the same-origin cookie session without exposing session credentials", async () => {
    const fetcher = vi.fn().mockResolvedValue(response(sessionResponse));
    const client = new AccountClient(fetcher);
    await expect(client.loadSession()).resolves.toEqual({ authenticated: true });
    expect(fetcher).toHaveBeenCalledWith(
      "/api/session",
      expect.objectContaining({
        method: "GET",
        credentials: "same-origin",
        cache: "no-store",
      }),
    );
    expect(JSON.stringify(await client.loadSession())).not.toContain(csrfToken);
  });

  it("discards cached CSRF material when the server returns an invalid session", async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(response(sessionResponse))
      .mockResolvedValueOnce(response({ authenticated: true }))
      .mockResolvedValueOnce(response({ authenticated: false }));
    const client = new AccountClient(fetcher);
    await client.loadSession();
    await expect(client.loadSession()).rejects.toMatchObject({ status: 502 });
    await expect(client.mutate("/api/me/settings/podiumpanda.language", {})).rejects.toMatchObject({
      status: 401,
    });
    expect(fetcher.mock.calls[2][0]).toBe("/api/session");
  });

  it("attaches CSRF material to authenticated mutations and surfaces API failures", async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(response(sessionResponse))
      .mockResolvedValueOnce(response({ setting: { key: "podiumpanda.language", value: "nl" } }))
      .mockResolvedValueOnce(response({ error: "Account is being removed." }, 409));
    const client = new AccountClient(fetcher);
    await client.loadSession();
    await client.mutate("/api/me/settings/podiumpanda.language", { value: "nl" });
    expect(fetcher.mock.calls[1][1]).toMatchObject({
      method: "PUT",
      credentials: "same-origin",
      headers: {
        "content-type": "application/json",
        "x-csrf-token": csrfToken,
      },
    });
    await expect(
      client.mutate("/api/me/settings/podiumpanda.language", { value: "en" }, "PUT"),
    ).rejects.toMatchObject({ status: 409, message: "Account is being removed." });
  });

  it("rejects account paths outside the same-origin API and requires a live session", async () => {
    const anonymous = new AccountClient(
      vi.fn().mockResolvedValue(response({ authenticated: false })),
    );
    await expect(anonymous.mutate("/api/me/settings/x", {})).rejects.toBeInstanceOf(
      AccountApiError,
    );
    await expect(anonymous.read("https://evil.example/collect")).rejects.toThrow();
  });

  it("does not allow a response started before sign-out to complete as current account data", async () => {
    let finishRead: (value: Response) => void = () => {};
    const fetcher = vi.fn((path: string) => {
      if (path === "/api/session") return Promise.resolve(response(sessionResponse));
      if (path === "/api/me/settings")
        return new Promise<Response>((resolve) => {
          finishRead = resolve;
        });
      if (path === "/api/auth/sign-out") return Promise.resolve(response({ ok: true }));
      throw new Error(`Unexpected request: ${path}`);
    });
    const client = new AccountClient(fetcher);
    await client.loadSession();
    const staleRequest = client.read("/api/me/settings");
    await client.signOut();
    finishRead(response({ settings: [{ key: "podiumpanda.language", value: "nl" }] }));
    await expect(staleRequest).rejects.toBeInstanceOf(AccountSessionChangedError);
  });

  it("clears account queries after sign-out and broadcasts without clearing shared-link data", async () => {
    const bus = new BroadcastBus();
    const firstQueryClient = new QueryClient();
    firstQueryClient.setQueryData(["account", "settings"], { language: "nl" });
    firstQueryClient.setQueryData(["concert", "shared-link"], { id: "shared" });
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(response(sessionResponse))
      .mockResolvedValueOnce(response({ ok: true }));
    const controller = new AccountSessionController(
      new AccountClient(fetcher),
      firstQueryClient,
      () => bus.createChannel(),
    );
    await controller.start();
    await controller.signOut();
    expect(controller.getSnapshot()).toMatchObject({ authenticated: false, error: null });
    expect(firstQueryClient.getQueryData(["account", "settings"])).toBeUndefined();
    expect(firstQueryClient.getQueryData(["concert", "shared-link"])).toEqual({ id: "shared" });
    expect(fetcher.mock.calls[1][0]).toBe("/api/auth/sign-out");
    controller.stop();
  });

  it("keeps authenticated state and cached account data when sign-out fails", async () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(["account", "settings"], { language: "nl" });
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(response(sessionResponse))
      .mockResolvedValueOnce(response({ error: "Try again." }, 502));
    const controller = new AccountSessionController(
      new AccountClient(fetcher),
      queryClient,
      () => null,
    );
    await controller.start();
    await expect(controller.signOut()).rejects.toMatchObject({ status: 502 });
    expect(controller.getSnapshot()).toMatchObject({ authenticated: true, error: "Try again." });
    expect(queryClient.getQueryData(["account", "settings"])).toEqual({ language: "nl" });
    controller.stop();
  });

  it("clears other tabs after a successful sign-out message", async () => {
    const bus = new BroadcastBus();
    const firstQueryClient = new QueryClient();
    const secondQueryClient = new QueryClient();
    secondQueryClient.setQueryData(["account", "profile"], { saved: true });
    const first = new AccountSessionController(
      new AccountClient(
        vi
          .fn()
          .mockResolvedValueOnce(response(sessionResponse))
          .mockResolvedValueOnce(response({})),
      ),
      firstQueryClient,
      () => bus.createChannel(),
    );
    const second = new AccountSessionController(
      new AccountClient(vi.fn().mockResolvedValue(response(sessionResponse))),
      secondQueryClient,
      () => bus.createChannel(),
    );
    await Promise.all([first.start(), second.start()]);
    await first.signOut();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(second.getSnapshot().authenticated).toBe(false);
    expect(secondQueryClient.getQueryData(["account", "profile"])).toBeUndefined();
    first.stop();
    second.stop();
  });
});
