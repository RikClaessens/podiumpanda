import type { Locale } from "../../shared/i18n";

export type AccountAuthMode = "sign-in" | "register" | "verify" | "reset" | "reset-confirm";
export type AccountAuthForm = { email: string; password: string; code: string };
export interface AccountAuthApi {
  authenticate: <T = unknown>(path: string, body: unknown) => Promise<T>;
}

const nextMode: Record<AccountAuthMode, AccountAuthMode> = {
  "sign-in": "sign-in",
  register: "verify",
  verify: "sign-in",
  reset: "reset-confirm",
  "reset-confirm": "sign-in",
};

const successMessage: Record<AccountAuthMode, string> = {
  "sign-in": "You’re signed in. Your shared links still work as before.",
  register: "Check your email for a verification code.",
  verify: "Your email is verified. You can now sign in.",
  reset: "If an account exists, a reset code is on its way.",
  "reset-confirm": "Your password has been updated. Sign in with your new password.",
};

export async function submitAccountAuth(
  mode: AccountAuthMode,
  form: AccountAuthForm,
  locale: Locale,
  api: AccountAuthApi,
): Promise<{ mode: AccountAuthMode; message: string }> {
  if (mode === "register") {
    await api.authenticate("/api/auth/register", {
      email: form.email,
      password: form.password,
      locale,
    });
  } else if (mode === "verify") {
    await api.authenticate("/api/auth/confirm", { email: form.email, code: form.code });
  } else if (mode === "sign-in") {
    await api.authenticate("/api/auth/sign-in", { email: form.email, password: form.password });
  } else if (mode === "reset") {
    await api.authenticate("/api/auth/password-reset", { email: form.email, locale });
  } else {
    await api.authenticate("/api/auth/password-reset/confirm", {
      email: form.email,
      code: form.code,
      password: form.password,
    });
  }
  return { mode: nextMode[mode], message: successMessage[mode] };
}

export async function resendAccountVerification(
  email: string,
  locale: Locale,
  api: AccountAuthApi,
) {
  await api.authenticate("/api/auth/resend", { email, locale });
}
