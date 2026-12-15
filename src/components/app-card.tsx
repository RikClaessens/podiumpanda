import { Link } from "@tanstack/react-router";
import { AppIcon } from "./app-icon";
import { useLanguage } from "../lib/language";
import type { apps } from "../lib/apps";

type AppDefinition = (typeof apps)[number];

export function AppCard({ app }: { app: AppDefinition }) {
  const { t } = useLanguage();
  return (
    <Link
      to={app.to}
      aria-label={t(app.name)}
      className="app-card concert-card group flex min-h-24 min-w-0 flex-col justify-between gap-2 rounded-2xl border border-l-4 border-l-coral bg-secondary/60 p-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:min-h-44 sm:gap-6 sm:p-5"
    >
      <span className="block size-9 overflow-hidden text-primary sm:size-16">
        <AppIcon app={app.to} />
      </span>
      <span className="block text-xs font-semibold leading-tight wrap-break-word sm:text-2xl">
        {t(app.name)}
      </span>
    </Link>
  );
}
