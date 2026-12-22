import { useRef, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { formatUiDate } from "../../shared/dates";
import { ApiError, getHelp, signUpHelp } from "../lib/api";
import { groupRunSheet } from "../lib/run-sheet-sections";
import { useLanguage } from "../lib/language";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { PandaLoading } from "../components/panda-loading";

export const Route = createFileRoute("/help/$concertId")({
  component: HelpPage,
  ssr: false,
});

function HelpPage() {
  const { concertId } = Route.useParams();
  const { t, dynamic } = useLanguage();
  const [key] = useState(() => new URLSearchParams(window.location.hash.slice(1)).get("key"));
  const [name, setName] = useState("");
  const [active, setActive] = useState<{ name: string; revision: number; roles: string[] } | null>(
    null,
  );
  const [message, setMessage] = useState("");
  const [refreshFailed, setRefreshFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const saving = useRef(false);
  const client = useQueryClient();
  const queryKey = ["help", concertId, key];
  const query = useQuery({
    queryKey,
    queryFn: () => getHelp(concertId, key!),
    enabled: !!key && z.uuid().safeParse(concertId).success,
    retry: (count, error) => !(error instanceof ApiError && error.status < 500) && count < 2,
  });
  async function refreshChoices(name: string) {
    setRefreshing(true);
    try {
      const result = await query.refetch();
      if (result.isError || !result.data) {
        setRefreshFailed(true);
        setMessage(t("Could not refresh choices. Try again before making changes."));
        return false;
      }
      setActive({
        name,
        revision: result.data.revision,
        roles: result.data.items.flatMap((item) =>
          item.helpRoles.filter((role) => role.volunteers.includes(name)).map((role) => role.id),
        ),
      });
      setRefreshFailed(false);
      return true;
    } finally {
      setRefreshing(false);
    }
  }
  const save = useMutation({
    mutationFn: (signup: NonNullable<typeof active>) =>
      signUpHelp(concertId, key!, {
        name: signup.name,
        expectedRevision: signup.revision,
        roleIds: signup.roles,
      }),
    onSuccess: (view, signup) => {
      client.setQueryData(queryKey, view);
      setActive({ ...signup, revision: view.revision });
      setMessage(t("Your choices have been saved."));
    },
    onError: async (error, signup) => {
      const refreshed = await refreshChoices(signup.name);
      if (refreshed) {
        setMessage(
          `${dynamic(error.message)} ${t("Your change could not be confirmed. Choices have been reloaded; please check them.")}`,
        );
      }
    },
    onSettled: () => {
      saving.current = false;
    },
  });
  if (!key || !z.uuid().safeParse(concertId).success)
    return (
      <main className="mx-auto max-w-xl p-8" role="alert">
        {t("This helping hands link is incomplete or invalid.")}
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
          <PandaLoading label={t("Loading helping hands…")} />
        )}
      </main>
    );
  const view = query.data;
  const names = [
    ...new Set(view.items.flatMap((item) => item.helpRoles.flatMap((role) => role.volunteers))),
  ].sort();
  const sections = groupRunSheet(view.items);
  return (
    <main className="mx-auto max-w-3xl space-y-5 px-4 py-6">
      <header className="space-y-1">
        <p className="eyebrow">{t("Helping hands")}</p>
        <h1 className="section-title break-words">{view.title}</h1>
        {view.date && <p className="text-sm text-muted-foreground">{formatUiDate(view.date)}</p>}
        <p className="text-sm text-muted-foreground">
          {t("Anyone with this link can see and change volunteer sign-ups.")}
        </p>
      </header>
      {!active ? (
        <form
          className="panel space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            const trimmed = name.trim();
            if (!trimmed) return;
            setMessage("");
            setActive({
              name: trimmed,
              revision: view.revision,
              roles: view.items.flatMap((item) =>
                item.helpRoles
                  .filter((role) => role.volunteers.includes(trimmed))
                  .map((role) => role.id),
              ),
            });
          }}
        >
          <label className="field">
            {t("Your name")}
            <Input
              required
              maxLength={160}
              value={name}
              onChange={(event) => setName(event.target.value)}
              list="volunteer-names"
            />
          </label>
          <datalist id="volunteer-names">
            {names.map((entry) => (
              <option key={entry} value={entry}>
                {entry}
              </option>
            ))}
          </datalist>
          <p className="text-sm text-muted-foreground">
            {t("Enter your name or choose an existing name to change its sign-ups.")}
          </p>
          <Button>{t("Choose roles")}</Button>
        </form>
      ) : (
        <div className="panel space-y-3">
          <p>{t("Signing up as {name}", { name: active.name })}</p>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              disabled={save.isPending || refreshing || refreshFailed}
              onClick={() => {
                setActive(null);
                setMessage("");
              }}
            >
              {t("Change name")}
            </Button>
          </div>
        </div>
      )}
      {save.isPending && !refreshing && <output>{t("Saving…")}</output>}
      {message && (
        <p
          role={save.isError ? "alert" : "status"}
          className={save.isError ? "text-destructive" : ""}
        >
          {message}
        </p>
      )}
      {refreshFailed && active && (
        <Button
          type="button"
          variant="outline"
          disabled={refreshing || save.isPending}
          onClick={async () => {
            if (await refreshChoices(active.name))
              setMessage(t("Choices have been reloaded. Please check them."));
          }}
        >
          {t("Try again")}
        </Button>
      )}
      {sections
        .filter((section) => section.items.some((item) => item.helpRoles.length))
        .map((section) => (
          <section key={section.header?.id ?? "ungrouped"} className="panel space-y-3">
            {section.header && (
              <h2 className="font-bold">
                {section.header.title}
                {section.header.date && ` · ${formatUiDate(section.header.date)}`}
              </h2>
            )}
            {section.items
              .filter((item) => item.helpRoles.length)
              .map((item) => (
                <article key={item.id} className="space-y-2 border-t pt-3">
                  <h3 className="font-semibold">
                    {item.time && `${item.time} · `}
                    {item.title}
                  </h3>
                  {item.location && (
                    <p className="text-sm text-muted-foreground">{item.location}</p>
                  )}
                  {item.helpRoles.map((role) => (
                    <label key={role.id} className="flex items-start gap-2 rounded-lg border p-3">
                      {active && (
                        <input
                          type="checkbox"
                          className="mt-1"
                          disabled={save.isPending || refreshing || refreshFailed}
                          checked={active.roles.includes(role.id)}
                          onChange={(event) => {
                            if (saving.current) return;
                            const next = {
                              ...active,
                              roles: event.target.checked
                                ? [...active.roles, role.id]
                                : active.roles.filter((id) => id !== role.id),
                            };
                            saving.current = true;
                            setMessage("");
                            setActive(next);
                            save.mutate(next);
                          }}
                        />
                      )}
                      <span>
                        <span className="font-medium">{role.name}</span>
                        {" · "}
                        {t("{signed} of {needed}", {
                          signed: role.volunteers.length,
                          needed: role.needed,
                        })}
                        {role.volunteers.length > 0 && (
                          <span className="block text-sm text-muted-foreground">
                            {role.volunteers.join(", ")}
                          </span>
                        )}
                      </span>
                    </label>
                  ))}
                </article>
              ))}
          </section>
        ))}
      {!view.items.some((item) => item.helpRoles.length) && (
        <p>{t("No helping hands roles yet.")}</p>
      )}
    </main>
  );
}
