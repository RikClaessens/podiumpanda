import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useAccount } from "../lib/account";
import { useAccountShortcuts } from "../lib/account-data";
import {
  resendAccountVerification,
  submitAccountAuth,
  type AccountAuthMode,
} from "../lib/account-auth";
import { AccountDraftClient } from "../lib/account-drafts";
import { importAccountData, localSettingsForImport } from "../lib/account-import";
import { accountShortcutForConcert, accountShortcutForGroup } from "../lib/account-shortcuts";
import { allRecentGroups, recents } from "../lib/local";
import {
  clearDeletionReceipt,
  loadDeletionReceipt,
  readDeletionStatus,
  requestAccountDeletion,
  retryAccountDeletion,
  saveDeletionReceipt,
  type DeletionReceipt,
  type DeletionStatus,
} from "../lib/account-deletion";
import { useLanguage } from "../lib/language";
import { Button } from "./ui/button";
import { Input } from "./ui/input";

export function AccountAccess({ open, onClose }: { open: boolean; onClose: () => void }) {
  const account = useAccount();
  const accountShortcuts = useAccountShortcuts();
  const { t, dynamic, locale } = useLanguage();
  const draftClient = useMemo(
    () =>
      new AccountDraftClient({
        account: { read: account.read, mutate: account.mutate },
      }),
    [account.read, account.mutate],
  );
  const [mode, setMode] = useState<AccountAuthMode>("sign-in");
  const [authExpanded, setAuthExpanded] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [importPrompt, setImportPrompt] = useState(true);
  const [importBusy, setImportBusy] = useState(false);
  const [importError, setImportError] = useState("");
  const [importFailures, setImportFailures] = useState<string[]>([]);
  const [initialDeletion] = useState(() => {
    try {
      return {
        receipt: typeof window === "undefined" ? null : loadDeletionReceipt(window.localStorage),
        error: "",
      };
    } catch (loadError) {
      return {
        receipt: null,
        error:
          loadError instanceof Error
            ? loadError.message
            : "Could not read the account deletion status.",
      };
    }
  });
  const [deletionReceipt, setDeletionReceipt] = useState<DeletionReceipt | null>(
    initialDeletion.receipt,
  );
  const [deletionStatus, setDeletionStatus] = useState<DeletionStatus | null>(null);
  const [deletionError, setDeletionError] = useState(initialDeletion.error);
  const [deletionBusy, setDeletionBusy] = useState(false);
  const [confirmDeletion, setConfirmDeletion] = useState(false);
  const [deletionComplete, setDeletionComplete] = useState(false);

  const refreshAccount = account.refresh;
  useEffect(() => {
    if (!deletionReceipt) return;
    const receipt = deletionReceipt;
    let active = true;
    async function updateStatus() {
      try {
        const status = await readDeletionStatus(receipt);
        if (!active) return;
        setDeletionStatus(status);
        setDeletionError("");
        if (status.status === "completed") {
          clearDeletionReceipt(window.localStorage);
          setDeletionReceipt(null);
          setDeletionComplete(true);
          await refreshAccount();
        }
      } catch (statusError) {
        if (active)
          setDeletionError(
            statusError instanceof Error
              ? statusError.message
              : "Could not read the account deletion status.",
          );
      }
    }
    void updateStatus();
    const timer = window.setInterval(() => void updateStatus(), 3000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [deletionReceipt, refreshAccount]);

  async function deleteAccount() {
    if (deletionBusy) return;
    setDeletionBusy(true);
    setDeletionError("");
    try {
      const receipt = await requestAccountDeletion(account);
      setDeletionReceipt(receipt);
      setDeletionStatus({ status: "queued", progress: "queued" });
      setConfirmDeletion(false);
      try {
        saveDeletionReceipt(window.localStorage, receipt);
      } catch (storageError) {
        setDeletionError(
          storageError instanceof Error
            ? storageError.message
            : "Could not save the account deletion status on this device.",
        );
      }
      await account.refresh();
    } catch (requestError) {
      setDeletionError(
        requestError instanceof Error
          ? requestError.message
          : "Could not start account deletion. Please try again.",
      );
    } finally {
      setDeletionBusy(false);
    }
  }

  async function retryDeletion() {
    if (!deletionReceipt || deletionBusy) return;
    setDeletionBusy(true);
    setDeletionError("");
    try {
      const status = await retryAccountDeletion(deletionReceipt);
      setDeletionStatus(status);
    } catch (retryError) {
      setDeletionError(
        retryError instanceof Error
          ? retryError.message
          : "Could not retry account deletion. Please try again.",
      );
    } finally {
      setDeletionBusy(false);
    }
  }

  async function importAnonymousData() {
    if (importBusy) return;
    setImportBusy(true);
    setImportError("");
    try {
      const owner = draftClient.getSavedAnonymousOwner();
      const anonymousDrafts = owner
        ? {
            ...owner,
            kinds: (
              await Promise.all(
                (["run-sheet", "stage-plan"] as const).map(async (kind) =>
                  (await draftClient.load(kind, "anonymous")) ? kind : null,
                ),
              )
            ).filter((kind): kind is "run-sheet" | "stage-plan" => kind !== null),
          }
        : undefined;
      const result = await importAccountData(account, {
        shortcuts: [
          ...allRecentGroups().map(({ kind, ...group }) => accountShortcutForGroup(group, kind)),
          ...recents().map((recent) => accountShortcutForConcert(recent, "concert-edit")),
        ],
        settings: localSettingsForImport(window.localStorage),
        ...(anonymousDrafts?.kinds.length ? { anonymousDrafts } : {}),
      });
      const failures = result.items
        .filter((item) => item.status === "failed")
        .map((item) => `${item.type}: ${item.id} — ${item.error}`);
      setImportFailures(failures);
      if (result.items.some((item) => item.type === "draft" && item.status !== "failed"))
        window.dispatchEvent(new Event("podiumpanda-drafts-imported"));
      if (failures.length) {
        setImportError(
          t("Some items could not be imported. You can retry without losing the source data."),
        );
      } else {
        setImportPrompt(false);
        await accountShortcuts.refresh();
      }
    } catch (requestError) {
      setImportError(
        requestError instanceof Error
          ? dynamic(requestError.message)
          : t("Your data could not be imported. Please try again."),
      );
    } finally {
      setImportBusy(false);
    }
  }

  function changeMode(next: AccountAuthMode) {
    setMode(next);
    setCode("");
    setPassword("");
    setMessage("");
    setError("");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setMessage("");
    setError("");
    try {
      const result = await submitAccountAuth(mode, { email, password, code }, locale, account);
      changeMode(result.mode);
      if (mode === "sign-in") {
        setAuthExpanded(false);
        setImportPrompt(true);
        setImportError("");
        setImportFailures([]);
      }
      setMessage(t(result.message));
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? dynamic(requestError.message)
          : t("The account request failed. Please try again."),
      );
    } finally {
      setBusy(false);
    }
  }

  async function resendCode() {
    setBusy(true);
    setMessage("");
    setError("");
    try {
      await resendAccountVerification(email, locale, account);
      setMessage(t("A new verification code has been sent."));
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? dynamic(requestError.message)
          : t("The account request failed. Please try again."),
      );
    } finally {
      setBusy(false);
    }
  }

  const deletionProgressLabel = deletionStatus
    ? t(
        {
          queued: "Deletion is queued.",
          "removing-personal-data": "Removing your personal data…",
          "removing-drafts": "Removing your saved drafts…",
          "revoking-sessions": "Revoking your sessions…",
          "removing-identity": "Removing your account identity…",
          completed: "Account deletion is complete.",
          failed: "Account deletion needs attention.",
          cancelled: "Account deletion was cancelled.",
        }[deletionStatus.progress],
      )
    : t("Checking account deletion progress…");

  useEffect(() => {
    if (!open || account.authenticated || !authExpanded) return;
    const target = mode === "verify" || mode === "reset-confirm" ? "account-code" : "account-email";
    document.getElementById(target)?.focus();
  }, [account.authenticated, authExpanded, mode, open]);

  return (
    <section className="space-y-4 border-t pt-4" aria-label={t("Account options")}>
      {deletionComplete && (
        <output className="mb-4 block text-sm">
          {t("Your account and personal data have been removed.")}
        </output>
      )}
      {deletionReceipt && (
        <section className="mb-4 space-y-3 rounded-lg border p-3">
          <h3 className="font-semibold">{t("Account deletion in progress")}</h3>
          <p className="text-sm text-muted-foreground">{deletionProgressLabel}</p>
          {deletionError && (
            <p role="alert" className="text-sm text-destructive">
              {dynamic(deletionError)}
            </p>
          )}
          {deletionStatus?.status === "failed" && (
            <Button type="button" disabled={deletionBusy} onClick={() => void retryDeletion()}>
              {deletionBusy ? t("Please wait…") : t("Retry cleanup")}
            </Button>
          )}
        </section>
      )}
      {account.authenticated ? (
        <div className="space-y-4">
          {importPrompt && !deletionReceipt && (
            <section className="space-y-3 rounded-lg border p-3">
              <h3 className="font-semibold">{t("Import data from this browser?")}</h3>
              <p className="text-sm text-muted-foreground">
                {t("Add missing data from this browser? Existing account data is kept.")}
              </p>
              {importError && (
                <p role="alert" className="text-sm text-destructive">
                  {importError}
                </p>
              )}
              {importFailures.length > 0 && (
                <ul className="list-disc space-y-1 pl-5 text-sm text-destructive">
                  {importFailures.map((failure) => (
                    <li key={failure}>{dynamic(failure)}</li>
                  ))}
                </ul>
              )}
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  disabled={importBusy}
                  onClick={() => void importAnonymousData()}
                >
                  {importBusy ? t("Importing…") : t("Import")}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  disabled={importBusy}
                  onClick={() => setImportPrompt(false)}
                >
                  {t("Not now")}
                </Button>
              </div>
            </section>
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setError("");
                try {
                  await account.signOut();
                  setImportPrompt(false);
                  onClose();
                } catch (signOutError) {
                  setError(
                    signOutError instanceof Error
                      ? dynamic(signOutError.message)
                      : t("Could not sign out. Please try again."),
                  );
                } finally {
                  setBusy(false);
                }
              }}
            >
              {busy ? t("Signing out…") : t("Sign out")}
            </Button>
            {!deletionReceipt && !confirmDeletion && (
              <Button
                type="button"
                variant="outline"
                disabled={deletionBusy}
                onClick={() => setConfirmDeletion(true)}
              >
                {t("Delete account")}
              </Button>
            )}
          </div>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          {deletionError && !deletionReceipt && (
            <p role="alert" className="text-sm text-destructive">
              {dynamic(deletionError)}
            </p>
          )}
          {!deletionReceipt && confirmDeletion && (
            <section className="space-y-3 rounded-lg border border-destructive/40 p-3">
              <p className="text-sm text-muted-foreground">
                {t(
                  "Deleting your account removes your personal data and drafts. Shared groups and concerts remain available through their existing links. This cannot be undone.",
                )}
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="destructive"
                  disabled={deletionBusy}
                  onClick={() => void deleteAccount()}
                >
                  {deletionBusy ? t("Please wait…") : t("Delete my account")}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  disabled={deletionBusy}
                  onClick={() => setConfirmDeletion(false)}
                >
                  {t("Cancel")}
                </Button>
              </div>
            </section>
          )}
        </div>
      ) : deletionReceipt ? null : !authExpanded ? (
        <Button
          type="button"
          variant="ghost"
          className="w-full justify-start"
          onClick={() => setAuthExpanded(true)}
        >
          {t("Sign in or create an account")}
        </Button>
      ) : (
        <div className="space-y-4">
          <p className="text-sm leading-relaxed text-muted-foreground">
            {t(
              "Accounts are optional. You can keep using PodiumPanda and shared links without signing in.",
            )}
          </p>
          <fieldset className="flex flex-wrap gap-2">
            <legend className="sr-only">{t("Account options")}</legend>
            <Button
              type="button"
              size="sm"
              variant={mode === "sign-in" ? "default" : "outline"}
              onClick={() => changeMode("sign-in")}
            >
              {t("Sign in")}
            </Button>
            <Button
              type="button"
              size="sm"
              variant={mode === "register" ? "default" : "outline"}
              onClick={() => changeMode("register")}
            >
              {t("Create account")}
            </Button>
          </fieldset>
          <form className="space-y-4" onSubmit={(event) => void submit(event)}>
            <div className="field">
              <label htmlFor="account-email">{t("Email")}</label>
              <Input
                autoComplete="email"
                id="account-email"
                name="email"
                type="email"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </div>
            {(mode === "sign-in" || mode === "register" || mode === "reset-confirm") && (
              <div className="field">
                <label htmlFor="account-password">
                  {mode === "reset-confirm" ? t("New password") : t("Password")}
                </label>
                <Input
                  autoComplete={mode === "sign-in" ? "current-password" : "new-password"}
                  id="account-password"
                  name="password"
                  type="password"
                  minLength={mode === "sign-in" ? undefined : 8}
                  required
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                />
              </div>
            )}
            {(mode === "verify" || mode === "reset-confirm") && (
              <div className="field">
                <label htmlFor="account-code">{t("Email verification code")}</label>
                <Input
                  autoComplete="one-time-code"
                  id="account-code"
                  name="code"
                  inputMode="numeric"
                  required
                  value={code}
                  onChange={(event) => setCode(event.target.value)}
                />
              </div>
            )}
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
            {message && <output className="text-sm">{message}</output>}
            {account.error && !error && (
              <p role="alert" className="text-sm text-destructive">
                {dynamic(account.error)}
              </p>
            )}
            <Button type="submit" className="w-full" disabled={busy}>
              {busy
                ? t("Please wait…")
                : mode === "register"
                  ? t("Create account")
                  : mode === "verify"
                    ? t("Verify email")
                    : mode === "reset"
                      ? t("Send reset code")
                      : mode === "reset-confirm"
                        ? t("Update password")
                        : t("Sign in")}
            </Button>
          </form>
          <div className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
            {mode === "sign-in" && (
              <>
                <button
                  className="underline underline-offset-4"
                  type="button"
                  onClick={() => changeMode("reset")}
                >
                  {t("Forgot password?")}
                </button>
                <button
                  className="underline underline-offset-4"
                  type="button"
                  onClick={() => changeMode("verify")}
                >
                  {t("Already have a verification code?")}
                </button>
                <button
                  className="underline underline-offset-4"
                  type="button"
                  onClick={() => changeMode("reset-confirm")}
                >
                  {t("Already have a reset code?")}
                </button>
              </>
            )}
            {mode === "verify" && (
              <button
                className="underline underline-offset-4"
                type="button"
                disabled={busy}
                onClick={() => void resendCode()}
              >
                {t("Resend verification code")}
              </button>
            )}
            {(mode === "verify" || mode === "reset-confirm") && (
              <button
                className="underline underline-offset-4"
                type="button"
                onClick={() => changeMode("sign-in")}
              >
                {t("Back to sign in")}
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
