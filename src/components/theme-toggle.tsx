import { useEffect, useState } from "react";
import { useLanguage } from "../lib/language";
import { useAccount } from "../lib/account";
import { useHydrated } from "@tanstack/react-router";
import { useTheme } from "next-themes";
import { Moon, Sun } from "lucide-react";
import { Button } from "./ui/button";
export function ThemeToggle() {
  const { t } = useLanguage();
  const account = useAccount();
  const hydrated = useHydrated();
  const { resolvedTheme, setTheme } = useTheme();
  const [saveFailed, setSaveFailed] = useState(false);
  const dark = hydrated && resolvedTheme === "dark";
  useEffect(() => {
    let anonymousTheme: string | null = null;
    try {
      anonymousTheme = window.localStorage.getItem("podiumpanda.theme");
    } catch (error) {
      console.warn("Could not read the anonymous theme preference.", error);
    }
    const onSetting = (event: Event) => {
      const { key, value, source } =
        (
          event as CustomEvent<{
            key?: string;
            value?: string | null;
            source?: "account" | "anonymous";
          }>
        ).detail ?? {};
      if (key !== "podiumpanda.theme") return;
      setTheme(value === "dark" || value === "light" ? value : (anonymousTheme ?? "system"));
      try {
        if (anonymousTheme === null) window.localStorage.removeItem("podiumpanda.theme");
        else window.localStorage.setItem("podiumpanda.theme", anonymousTheme);
      } catch (error) {
        console.warn(
          source === "account"
            ? "Could not preserve the anonymous theme preference."
            : "Could not restore the anonymous theme preference.",
          error,
        );
      }
    };
    window.addEventListener("podiumpanda-setting", onSetting);
    return () => window.removeEventListener("podiumpanda-setting", onSetting);
  }, [account.authenticated, setTheme]);

  function changeTheme(next: "light" | "dark") {
    if (!account.authenticated) {
      setTheme(next);
      return;
    }
    let anonymousTheme: string | null = null;
    try {
      anonymousTheme = window.localStorage.getItem("podiumpanda.theme");
    } catch (error) {
      console.warn("Could not read the anonymous theme preference.", error);
      setSaveFailed(true);
    }
    setTheme(next);
    try {
      if (anonymousTheme === null) window.localStorage.removeItem("podiumpanda.theme");
      else window.localStorage.setItem("podiumpanda.theme", anonymousTheme);
    } catch (error) {
      console.warn("Could not preserve the anonymous theme preference.", error);
      setSaveFailed(true);
    }
    void account
      .saveSetting("podiumpanda.theme", next)
      .then(() => setSaveFailed(false))
      .catch((error: unknown) => {
        console.warn("Could not save the account theme preference.", error);
        setSaveFailed(true);
      });
  }
  return (
    <div>
      <Button
        variant="outline"
        size="icon"
        disabled={!hydrated}
        aria-label={dark ? t("Switch to light mode") : t("Switch to dark mode")}
        title={dark ? t("Switch to light mode") : t("Switch to dark mode")}
        onClick={() => changeTheme(dark ? "light" : "dark")}
      >
        {dark ? <Sun size={18} /> : <Moon size={18} />}
      </Button>
      {saveFailed && (
        <p role="alert" className="mt-2 text-xs text-destructive">
          {t("Your theme choice could not be saved to your account.")}
        </p>
      )}
    </div>
  );
}
