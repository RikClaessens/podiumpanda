import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { formatUiDate } from "../../shared/dates";
import { getGroupView } from "../lib/api";
import { useAccount } from "../lib/account";
import { useAccountShortcuts } from "../lib/account-data";
import { accountShortcutForGroup, saveAccountShortcut } from "../lib/account-shortcuts";
import { useLanguage } from "../lib/language";
import { recentReadOnlyGroups, rememberReadOnlyGroup } from "../lib/local";
import { GroupIcon } from "./group-icon";
import { PandaLoading } from "./panda-loading";
import { Button } from "./ui/button";

function Page({ children }: { children: React.ReactNode }) {
  return <main className="page-enter mx-auto max-w-5xl space-y-6 px-5 py-10">{children}</main>;
}

export function GroupView({ groupId }: { groupId: string }) {
  const { t, dynamic } = useLanguage();
  const { authenticated, mutate } = useAccount();
  const shortcuts = useAccountShortcuts();
  const queryClient = useQueryClient();
  const [initial] = useState(() => {
    const shared = new URLSearchParams(window.location.hash.slice(1)).get("key");
    if (shared) return { key: shared, error: "" };
    try {
      return {
        key: recentReadOnlyGroups().find((group) => group.id === groupId)?.key ?? "",
        error: "",
      };
    } catch (error) {
      return {
        key: "",
        error: error instanceof Error ? error.message : "Browser storage is unavailable.",
      };
    }
  });
  const accountKey = shortcuts.shortcuts.find(
    (shortcut) => shortcut.kind === "group-read-only" && shortcut.id === groupId,
  )?.key;
  const viewKey = initial.key || accountKey || "";
  const [saveError, setSaveError] = useState(initial.error);
  const query = useQuery({
    queryKey: ["group-view", groupId, viewKey],
    queryFn: () => getGroupView(groupId, viewKey),
    enabled: Boolean(viewKey),
    refetchInterval: 3000,
    retry: false,
  });

  useEffect(() => {
    if (!query.data || !viewKey) return;
    const group = {
      id: groupId,
      key: viewKey,
      title: query.data.group.name,
      icon: query.data.group.icon,
      visitedAt: new Date().toISOString(),
    };
    try {
      rememberReadOnlyGroup(group);
    } catch (error) {
      // oxlint-disable-next-line react/set-state-in-effect -- Report an external storage failure.
      setSaveError(error instanceof Error ? error.message : t("Could not save your group."));
    }
    if (authenticated) {
      void saveAccountShortcut({ mutate }, accountShortcutForGroup(group, "group-read-only"))
        .then(() => queryClient.invalidateQueries({ queryKey: ["account", "shortcuts"] }))
        .catch((error: unknown) =>
          setSaveError(error instanceof Error ? error.message : t("Could not save your group.")),
        );
    }
  }, [authenticated, groupId, mutate, query.data, queryClient, t, viewKey]);

  if (!viewKey)
    return (
      <Page>
        {shortcuts.loading ? (
          <PandaLoading label={t("Loading your group…")} />
        ) : (
          <p role="alert">
            {saveError || shortcuts.error
              ? dynamic(saveError || shortcuts.error || "")
              : t("Open the complete group sharing link to continue.")}
          </p>
        )}
      </Page>
    );
  if (!query.data)
    return (
      <Page>
        {query.error ? (
          <>
            <p role="alert">{dynamic(query.error.message)}</p>
            <Button onClick={() => query.refetch()}>{t("Try again")}</Button>
          </>
        ) : (
          <PandaLoading label={t("Loading your group…")} />
        )}
      </Page>
    );

  const { group, concerts } = query.data;
  return (
    <Page>
      <header className="flex items-center gap-3">
        <GroupIcon icon={group.icon} className="size-8 text-coral" />
        <div>
          <h1 className="font-heading text-3xl font-semibold">{group.name}</h1>
          <p className="text-sm text-muted-foreground">{t("Read-only view")}</p>
        </div>
      </header>
      {saveError && (
        <p role="alert" className="text-sm text-destructive">
          {dynamic(saveError)}
        </p>
      )}
      {query.error && (
        <p role="alert" className="text-sm text-destructive">
          {t("Updates disconnected. Your view may be out of date.")}
        </p>
      )}
      <section>
        <h2 className="font-heading text-xl font-semibold">{t("Concerts")}</h2>
        {concerts.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">{t("No concerts yet.")}</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {concerts.map((concert) => (
              <li key={concert.id}>
                <Link
                  className="block rounded-lg border p-4 hover:bg-accent"
                  to="/run-sheet/$concertId"
                  params={{ concertId: concert.id }}
                  hash={`key=${viewKey}`}
                >
                  <span className="font-medium">{concert.title}</span>
                  {concert.date && (
                    <span className="ml-2 text-sm text-muted-foreground">
                      {formatUiDate(concert.date)}
                    </span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
      {group.players.length > 0 && (
        <section>
          <h2 className="font-heading text-xl font-semibold">{t("Players")}</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            {group.players.map((player) => player.name).join(", ")}
          </p>
        </section>
      )}
    </Page>
  );
}
