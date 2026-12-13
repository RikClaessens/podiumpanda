import { lazy, Suspense, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { CalendarDays, ChevronLeft, ChevronRight, LayoutGrid, ListMusic } from "lucide-react";
import { z } from "zod";
import { ofKind, orderedEntries, type ReadOnlyConcert } from "../../shared/model";
import { formatUiDate } from "../../shared/dates";
import { RunSheetPageContent } from "../components/run-sheet";
import { PandaLoading } from "../components/panda-loading";
import { Button } from "../components/ui/button";
import { MediaPlayer } from "../components/media-player";
import { ApiError, getRunSheet } from "../lib/api";
import { useLanguage } from "../lib/language";

const Floorplans = lazy(() => import("../components/floorplans"));

export const Route = createFileRoute("/run-sheet/$concertId")({
  component: RunSheetPage,
  ssr: false,
});

function RunSheetPage() {
  const { concertId } = Route.useParams();
  const { t, dynamic } = useLanguage();
  const [key] = useState(() => new URLSearchParams(window.location.hash.slice(1)).get("key"));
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
            <SharedSetlist data={query.data} concertId={concertId} sharingKey={key} />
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
                ["run-sheet", "Run sheet", CalendarDays],
                ["setlist", "Setlist", ListMusic],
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
  if (!entries.length) return <p>{t("No pieces yet.")}</p>;
  return (
    <ol className="space-y-3">
      {entries.map((entry, index) => (
        <li key={entry.id} className="panel space-y-3">
          <h2 className="font-semibold break-words">
            {index + 1}. {entry.title}
          </h2>
          {entry.durationMinutes > 0 && (
            <p className="text-sm text-muted-foreground">{entry.durationMinutes} min</p>
          )}
          {entry.notes && <p className="whitespace-pre-wrap break-words text-sm">{entry.notes}</p>}
          {entry.mediaUrl && <MediaPlayer id={entry.id} url={entry.mediaUrl} />}
          {entry.floorplanId && plans.some((plan) => plan.id === entry.floorplanId) && (
            <a
              className="block text-sm text-primary underline"
              href={link(concertId, sharingKey, "floorplans", entry.floorplanId)}
            >
              {t("Floorplan")}: {plans.find((plan) => plan.id === entry.floorplanId)?.name}
            </a>
          )}
          {parts
            .filter((part) => part.entryId === entry.id)
            .map((part) => (
              <div key={part.id} className="rounded-md border p-2 text-sm">
                <p className="font-medium break-words">{part.name}</p>
                {part.notes && <p className="whitespace-pre-wrap break-words">{part.notes}</p>}
                <p className="text-muted-foreground break-words">
                  {players
                    .filter((player) =>
                      assignments.some(
                        (assignment) =>
                          assignment.partId === part.id && assignment.playerId === player.id,
                      ),
                    )
                    .map((player) => player.name)
                    .join(", ")}
                </p>
              </div>
            ))}
        </li>
      ))}
    </ol>
  );
}
