import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { CalendarDays, ChevronLeft, ChevronRight, LayoutGrid, ListMusic } from "lucide-react";
import { z } from "zod";
import { ofKind, orderedEntries, type ReadOnlyConcert } from "../../shared/model";
import { formatUiDate } from "../../shared/dates";
import { RunSheetPageContent } from "../components/run-sheet";
import { PandaLoading } from "../components/panda-loading";
import { Picker } from "../components/picker";
import { Button } from "../components/ui/button";
import { PieceMedia } from "../components/media-player";
import { ApiError, getRunSheet } from "../lib/api";
import { useLanguage } from "../lib/language";
import { useAccount } from "../lib/account";
import { accountShortcutForConcert, saveAccountShortcut } from "../lib/account-shortcuts";

const Floorplans = lazy(() => import("../components/floorplans"));

export const Route = createFileRoute("/run-sheet/$concertId")({
  component: RunSheetPage,
  ssr: false,
});

function RunSheetPage() {
  const { concertId } = Route.useParams();
  const { t, dynamic } = useLanguage();
  const account = useAccount();
  const { authenticated, mutate } = account;
  const [key] = useState(() => new URLSearchParams(window.location.hash.slice(1)).get("key"));
  const savedAccountShortcut = useRef("");
  const [shortcutError, setShortcutError] = useState("");
  const [view] = useState(() => new URLSearchParams(window.location.search).get("view"));
  const [selectedPlanId, setSelectedPlanId] = useState(() =>
    new URLSearchParams(window.location.search).get("plan"),
  );
  const query = useQuery({
    queryKey: ["run-sheet", concertId, key],
    queryFn: () => getRunSheet(concertId, key!),
    enabled: !!key && z.uuid().safeParse(concertId).success,
    refetchInterval: 2000,
    refetchIntervalInBackground: false,
    retry: (count, error) => !(error instanceof ApiError && error.status < 500) && count < 2,
  });
  useEffect(() => {
    if (!authenticated) {
      savedAccountShortcut.current = "";
      return;
    }
    if (!query.data || !key) return;
    const signature = `${concertId}:${key}:${query.data.title}:concert-read-only`;
    if (savedAccountShortcut.current === signature) return;
    savedAccountShortcut.current = signature;
    void saveAccountShortcut(
      { mutate },
      accountShortcutForConcert(
        {
          id: concertId,
          key,
          title: query.data.title,
          visitedAt: new Date().toISOString(),
        },
        "concert-read-only",
      ),
    ).catch((error: unknown) => {
      console.warn("Could not save the read-only concert shortcut to the account.", error);
      savedAccountShortcut.current = "";
      setShortcutError("Could not save your concert shortcut to your account.");
    });
  }, [authenticated, concertId, key, mutate, query.data]);
  if (!key || !z.uuid().safeParse(concertId).success)
    return (
      <main className="mx-auto max-w-xl p-8" role="alert">
        {t("This run sheet link is incomplete or invalid.")}
      </main>
    );
  if (!query.data)
    return (
      <main className="mx-auto max-w-xl space-y-4 p-8">
        {query.error ? (
          <>
            <p role="alert">{dynamic(query.error.message)}</p>
            <Button onClick={() => query.refetch()}>{t("Try again")}</Button>
          </>
        ) : (
          <PandaLoading label={t("Loading run sheet…")} />
        )}
      </main>
    );
  return (
    <>
      {query.error && (
        <p role="alert" className="mx-auto max-w-4xl px-4 pt-4 text-destructive print:hidden">
          {t("Updates disconnected. Your view may be out of date.")}
        </p>
      )}
      {shortcutError && (
        <p
          role="alert"
          className="mx-auto max-w-4xl px-4 pt-4 text-sm text-destructive print:hidden"
        >
          {t(shortcutError)}
        </p>
      )}
      {view === "run-sheet" ? (
        <>
          <nav className="mx-auto max-w-4xl px-4 pt-4 print:hidden">
            <a className="inline-flex items-center gap-1 text-sm" href={link(concertId, key)}>
              <ChevronLeft size={16} /> {t("Concert overview")}
            </a>
          </nav>
          <RunSheetPageContent view={query.data} />
        </>
      ) : view === "setlist" || view === "floorplans" ? (
        <main className="mx-auto max-w-4xl space-y-4 px-4 py-6">
          <a className="inline-flex items-center gap-1 text-sm" href={link(concertId, key)}>
            <ChevronLeft size={16} /> {t("Concert overview")}
          </a>
          <h1 className="section-title">{t(view === "setlist" ? "Setlist" : "Floorplans")}</h1>
          {view === "setlist" ? (
            <SharedSetlist
              key={concertId}
              data={query.data}
              concertId={concertId}
              sharingKey={key}
            />
          ) : (
            <Suspense fallback={<PandaLoading label={t("Loading floorplans…")} />}>
              <Floorplans
                snapshot={query.data}
                busy={false}
                readOnly
                selectedPlanId={selectedPlanId ?? undefined}
                onPlanChange={setSelectedPlanId}
                onEdit={async () => {
                  throw new Error("Read-only views cannot edit floorplans.");
                }}
              />
            </Suspense>
          )}
        </main>
      ) : (
        <main className="mx-auto max-w-xl space-y-5 px-4 py-6">
          <header className="space-y-1">
            <p className="eyebrow">{t("Read-only view")}</p>
            <h1 className="section-title break-words">{query.data.title}</h1>
            {query.data.date && (
              <p className="text-sm text-muted-foreground">{formatUiDate(query.data.date)}</p>
            )}
          </header>
          <nav className="grid gap-3" aria-label={t("Concert planning")}>
            {(
              [
                ["setlist", "Setlist", ListMusic],
                ["run-sheet", "Run sheet", CalendarDays],
                ["floorplans", "Floorplans", LayoutGrid],
              ] as const
            ).map(([id, label, Icon]) => (
              <a key={id} href={link(concertId, key, id)} className="panel flex items-center gap-4">
                <Icon size={22} aria-hidden="true" />
                <span className="flex-1 font-semibold">{t(label)}</span>
                <ChevronRight size={18} aria-hidden="true" />
              </a>
            ))}
          </nav>
        </main>
      )}
    </>
  );
}

function link(concertId: string, key: string, view?: string, plan?: string) {
  const search = view ? `?${new URLSearchParams(plan ? { view, plan } : { view })}` : "";
  return `/run-sheet/${concertId}${search}#${new URLSearchParams({ key })}`;
}

export function SharedSetlist({
  data,
  concertId,
  sharingKey,
}: {
  data: ReadOnlyConcert;
  concertId: string;
  sharingKey: string;
}) {
  const { t } = useLanguage();
  const entries = orderedEntries(data);
  const parts = ofKind(data, "part");
  const players = ofKind(data, "player");
  const assignments = ofKind(data, "assignment");
  const plans = ofKind(data, "floorplan");
  const [initialSelection] = useState(() => {
    if (typeof window === "undefined") return { player: "", error: false };
    try {
      return {
        player: window.localStorage.getItem(`podiumpanda.me.${concertId}`) ?? "",
        error: false,
      };
    } catch {
      return { player: "", error: true };
    }
  });
  const [selectedPlayer, setSelectedPlayer] = useState(initialSelection.player);
  const [storageError, setStorageError] = useState(initialSelection.error);
  if (!entries.length) return <p>{t("No pieces yet.")}</p>;
  return (
    <div className="space-y-4">
      <div className="field max-w-sm">
        <label htmlFor="selected-player">{t("I’m playing as")}</label>
        <Picker
          id="selected-player"
          className="min-w-44 max-w-full"
          value={players.some((player) => player.id === selectedPlayer) ? selectedPlayer : ""}
          onValueChange={(value) => {
            setSelectedPlayer(value);
            try {
              window.localStorage.setItem(`podiumpanda.me.${concertId}`, value);
              setStorageError(false);
            } catch {
              setStorageError(true);
            }
          }}
          options={[
            { value: "", label: t("Choose your name") },
            ...players.map((player) => ({ value: player.id, label: player.name })),
          ]}
        />
        {storageError && (
          <p role="alert" className="text-sm text-destructive">
            {t("Your player selection could not be remembered on this device.")}
          </p>
        )}
      </div>
      <ol className="space-y-2">
        {entries.map((entry, index) => {
          const entryParts = parts.filter((part) => part.entryId === entry.id);
          return (
            <li key={entry.id} className="piece-card space-y-2 rounded-xl border bg-card p-3">
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="min-w-0 font-semibold break-words">
                  {index + 1}. {entry.title}
                </h2>
                {entry.durationMinutes > 0 && (
                  <span className="shrink-0 text-sm text-muted-foreground">
                    {entry.durationMinutes} min
                  </span>
                )}
              </div>
              {entry.notes && (
                <p className="whitespace-pre-wrap break-words text-sm">{entry.notes}</p>
              )}
              <PieceMedia id={entry.id} mediaUrl={entry.mediaUrl} mediaUrls={entry.mediaUrls} />
              {entry.floorplanId && plans.some((plan) => plan.id === entry.floorplanId) && (
                <a
                  className="block text-sm text-primary underline"
                  href={link(concertId, sharingKey, "floorplans", entry.floorplanId)}
                >
                  {t("Floorplan")}: {plans.find((plan) => plan.id === entry.floorplanId)?.name}
                </a>
              )}
              {entryParts.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {entryParts.map((part) => {
                    const assignedPlayers = players.filter((player) =>
                      assignments.some(
                        (assignment) =>
                          assignment.partId === part.id && assignment.playerId === player.id,
                      ),
                    );
                    return (
                      <div
                        key={part.id}
                        className="max-w-full rounded-lg border px-2 py-1 text-sm dark:border-[#705b84] dark:bg-[#4b3560]"
                      >
                        <p className="break-words">
                          {part.name}
                          {assignedPlayers.length > 0 && (
                            <span className="text-muted-foreground">
                              {" · "}
                              <strong className="font-bold">
                                {assignedPlayers.map((player, index) => (
                                  <span key={player.id}>
                                    {index > 0 && ", "}
                                    <span
                                      className={
                                        player.id === selectedPlayer
                                          ? "underline decoration-coral decoration-2 underline-offset-2"
                                          : undefined
                                      }
                                    >
                                      {player.name}
                                    </span>
                                  </span>
                                ))}
                              </strong>
                            </span>
                          )}
                        </p>
                        {part.notes && (
                          <p className="whitespace-pre-wrap break-words text-muted-foreground">
                            {part.notes}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
