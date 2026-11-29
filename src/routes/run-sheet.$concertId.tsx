import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { RunSheetPageContent } from "../components/run-sheet";
import { PandaLoading } from "../components/panda-loading";
import { Button } from "../components/ui/button";
import { ApiError, getRunSheet } from "../lib/api";
import { useLanguage } from "../lib/language";

export const Route = createFileRoute("/run-sheet/$concertId")({
  component: RunSheetPage,
  ssr: false,
});

function RunSheetPage() {
  const { concertId } = Route.useParams();
  const { t, dynamic } = useLanguage();
  const [key] = useState(() => new URLSearchParams(window.location.hash.slice(1)).get("key"));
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
      <RunSheetPageContent view={query.data} />
    </>
  );
}
