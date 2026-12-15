import { describe, expect, it, vi } from "vitest";
import { submitAccountAuth, type AccountAuthMode } from "./account-auth";

describe("account auth flow", () => {
  const form = { email: "music@example.com", password: "A-secure-password1!", code: "123456" };
  const authenticate = vi.fn().mockResolvedValue({});

  it.each([
    ["register", "/api/auth/register", "verify"],
    ["verify", "/api/auth/confirm", "sign-in"],
    ["sign-in", "/api/auth/sign-in", "sign-in"],
    ["reset", "/api/auth/password-reset", "reset-confirm"],
    ["reset-confirm", "/api/auth/password-reset/confirm", "sign-in"],
  ] as const)(
    "%s submits to the matching endpoint and advances to %s",
    async (mode: AccountAuthMode, path, nextMode) => {
      authenticate.mockClear();
      const result = await submitAccountAuth(mode, form, "en", { authenticate });
      expect(authenticate).toHaveBeenCalledWith(
        path,
        mode === "register"
          ? { email: form.email, password: form.password, locale: "en" }
          : mode === "verify"
            ? { email: form.email, code: form.code }
            : mode === "sign-in"
              ? { email: form.email, password: form.password }
              : mode === "reset"
                ? { email: form.email, locale: "en" }
                : { email: form.email, code: form.code, password: form.password },
      );
      expect(result.mode).toBe(nextMode);
    },
  );
});
