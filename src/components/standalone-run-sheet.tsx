import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  applyCommand,
  commandSchema,
  orderedRunSheetItems,
  type Edit,
  type Snapshot,
} from "../../shared/model";
import { editConcert, getConcert, getGroup } from "../lib/api";
import { useLanguage } from "../lib/language";
import { recentGroups } from "../lib/local";
import {
  createStandaloneRunSheet,
  parseStandaloneRunSheet,
  runSheetForConcert,
  runSheetFromConcert,
  STANDALONE_RUN_SHEET_STORAGE_KEY,
} from "../lib/standalone-run-sheet";
import { AppPage } from "./app-page";
import { Picker } from "./picker";
import { RunSheetEditor } from "./run-sheet";
import { Button } from "./ui/button";

export function StandaloneRunSheet() {
  const { t, dynamic } = useLanguage();
  const queryClient = useQueryClient();
  const [initial] = useState(() => {
    try {
      const saved = localStorage.getItem(STANDALONE_RUN_SHEET_STORAGE_KEY);
      return {
        snapshot: saved ? parseStandaloneRunSheet(JSON.parse(saved)) : createStandaloneRunSheet(),
        error: "",
      };
    } catch (error) {
      console.warn("Could not read the standalone run sheet.", error);
      return {
        snapshot: createStandaloneRunSheet(),
        error: error instanceof Error ? error.message : "Could not read the saved run sheet.",
      };
    }
  });
  const [groupsState] = useState(() => {
    try {
      return { groups: recentGroups(), error: "" };
    } catch (error) {
      console.warn("Could not read locally saved groups.", error);
      return {
        groups: [],
        error: error instanceof Error ? error.message : "Could not read locally saved groups.",
      };
    }
  });
  const [snapshot, setSnapshot] = useState(initial.snapshot);
  const [error, setError] = useState(initial.error || groupsState.error);
  const [message, setMessage] = useState("");
  const [selectedGroup, setSelectedGroup] = useState("");
  const [selectedConcert, setSelectedConcert] = useState("");
  const [confirm, setConfirm] = useState<"load" | "save" | null>(null);
  const [saveTarget, setSaveTarget] = useState<Snapshot | null>(null);
  const [busy, setBusy] = useState(false);
  const [editorVersion, setEditorVersion] = useState(0);
  const shortcut = groupsState.groups.find((group) => group.id === selectedGroup);
  const group = useQuery({
    queryKey: ["run-sheet-group", shortcut?.id, shortcut?.key],
    queryFn: () => getGroup(shortcut!.id, shortcut!.key),
    enabled: !!shortcut,
    retry: 1,
  });
  const concertKey = ["run-sheet-concert", selectedConcert, shortcut?.key] as const;
  const concert = useQuery({
    queryKey: concertKey,
    queryFn: () => getConcert(selectedConcert, shortcut!.key),
    enabled: !!selectedConcert && !!shortcut,
    retry: 1,
  });
  function persist(next: Snapshot) {
    localStorage.setItem(STANDALONE_RUN_SHEET_STORAGE_KEY, JSON.stringify({ snapshot: next }));
    setSnapshot(next);
  }
  async function localEdit(edit: Edit, revision?: number) {
    setError("");
    try {
      const command = commandSchema.parse({
        ...edit,
        expectedRevision: revision ?? snapshot.concert.revision,
      });
      persist(applyCommand(snapshot, command));
      setConfirm(null);
      return true;
    } catch (failure) {
      console.warn("Could not save the standalone run sheet.", failure);
      setError(failure instanceof Error ? failure.message : "Could not save the run sheet.");
      return false;
    }
  }
  async function load() {
    if (!shortcut || !selectedConcert || busy) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const source = await getConcert(selectedConcert, shortcut.key);
      const next = runSheetFromConcert(source);
      persist(next);
      queryClient.setQueryData(concertKey, source);
      setEditorVersion((version) => version + 1);
      setMessage(t("Run sheet loaded from {concert}.", { concert: source.concert.title }));
      setConfirm(null);
    } catch (failure) {
      console.error("Could not load the concert run sheet.", failure);
      setError(failure instanceof Error ? failure.message : "Could not load the run sheet.");
    } finally {
      setBusy(false);
    }
  }
  async function save() {
    if (!shortcut || !saveTarget || busy) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const destination = saveTarget;
      const { edit, unlinked } = runSheetForConcert(snapshot, destination);
      const updated = await editConcert(selectedConcert, shortcut.key, destination, edit);
      queryClient.setQueryData(concertKey, updated);
      setConfirm(null);
      setMessage(
        t("Run sheet saved to {concert}.", { concert: destination.concert.title }) +
          (unlinked
            ? ` ${t("{count} piece links were removed because they do not exist in this concert.", { count: unlinked })}`
            : ""),
      );
    } catch (failure) {
      console.error("Could not save the concert run sheet.", failure);
      setError(failure instanceof Error ? failure.message : "Could not save the run sheet.");
      setConfirm(null);
      void queryClient.invalidateQueries({ queryKey: concertKey });
    } finally {
      setBusy(false);
    }
  }
  return (
    <AppPage app="/apps/run-sheet" wide>
      <div className="space-y-5">
        {error && (
          <p role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">
            {dynamic(error)}
          </p>
        )}
        <p className="text-sm text-muted-foreground">
          {t("Your run sheet draft is saved on this device as you edit.")}
        </p>
        <RunSheetEditor key={editorVersion} snapshot={snapshot} busy={busy} onEdit={localEdit} />
        <section className="panel space-y-4">
          <div>
            <h2 className="section-title">{t("Concert run sheets")}</h2>
            <p className="text-sm text-muted-foreground">
              {t("Load a concert run sheet or save this draft to a concert.")}
            </p>
          </div>
          {!groupsState.groups.length ? (
            <p className="text-sm text-muted-foreground">
              {t("Open a group on this device to use its concert run sheets.")}
            </p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="field">
                <label htmlFor="run-sheet-group">{t("Group")}</label>
                <Picker
                  id="run-sheet-group"
                  className="w-full"
                  disabled={busy}
                  value={selectedGroup}
                  options={[
                    { value: "", label: t("Choose a group") },
                    ...groupsState.groups.map((item) => ({ value: item.id, label: item.title })),
                  ]}
                  onValueChange={(value) => {
                    setSelectedGroup(value);
                    setSelectedConcert("");
                    setConfirm(null);
                    setMessage("");
                  }}
                />
              </div>
              <div className="field">
                <label htmlFor="run-sheet-concert">{t("Concert")}</label>
                <Picker
                  id="run-sheet-concert"
                  className="w-full"
                  disabled={busy || !group.data?.concerts.length}
                  value={selectedConcert}
                  options={[
                    { value: "", label: t("Choose a concert") },
                    ...(group.data?.concerts.map((item) => ({
                      value: item.id,
                      label: item.title,
                    })) ?? []),
                  ]}
                  onValueChange={(value) => {
                    setSelectedConcert(value);
                    setConfirm(null);
                    setMessage("");
                  }}
                />
              </div>
            </div>
          )}
          {shortcut && group.error && (
            <p role="alert" className="text-sm text-destructive">
              {dynamic(group.error.message)}
            </p>
          )}
          {shortcut && group.isPending && (
            <p className="text-sm text-muted-foreground">{t("Loading your group…")}</p>
          )}
          {shortcut && group.data?.concerts.length === 0 && (
            <p className="text-sm text-muted-foreground">{t("This group has no concerts yet.")}</p>
          )}
          {selectedConcert && concert.isPending && (
            <p className="text-sm text-muted-foreground">{t("Loading your concert…")}</p>
          )}
          {selectedConcert && concert.error && (
            <p role="alert" className="text-sm text-destructive">
              {dynamic(concert.error.message)}
            </p>
          )}
          {concert.data && (
            <div className="grid gap-5 border-t pt-4 sm:grid-cols-2">
              <div className="space-y-3">
                <h3 className="font-semibold">{t("Load from concert")}</h3>
                <p className="text-sm text-muted-foreground">
                  {t("Loading replaces this device's draft, including any unsaved form.")}
                </p>
                {confirm === "load" ? (
                  <div className="flex flex-wrap gap-2">
                    <Button disabled={busy} onClick={() => void load()}>
                      {t("Confirm load")}
                    </Button>
                    <Button variant="ghost" disabled={busy} onClick={() => setConfirm(null)}>
                      {t("Cancel")}
                    </Button>
                  </div>
                ) : (
                  <Button variant="outline" disabled={busy} onClick={() => setConfirm("load")}>
                    {t("Load run sheet")}
                  </Button>
                )}
              </div>
              <div className="space-y-3">
                <h3 className="font-semibold">{t("Save to concert")}</h3>
                <p className="text-sm text-muted-foreground">
                  {t("Saving replaces the concert's run sheet with this saved draft.")}
                </p>
                {runSheetForConcert(snapshot, concert.data).unlinked > 0 && (
                  <p className="text-sm text-muted-foreground">
                    {t("Piece links not present in the destination concert will be removed.")}
                  </p>
                )}
                {confirm === "save" ? (
                  <div className="flex flex-wrap gap-2">
                    <Button disabled={busy} onClick={() => void save()}>
                      {t("Confirm replacement")}
                    </Button>
                    <Button variant="ghost" disabled={busy} onClick={() => setConfirm(null)}>
                      {t("Cancel")}
                    </Button>
                  </div>
                ) : (
                  <Button
                    disabled={busy || orderedRunSheetItems(snapshot).length > 80}
                    onClick={() => {
                      setSaveTarget(concert.data);
                      setConfirm("save");
                    }}
                  >
                    {t("Save run sheet to concert")}
                  </Button>
                )}
                {orderedRunSheetItems(snapshot).length > 80 && (
                  <p role="alert" className="text-sm text-destructive">
                    {t("A run sheet can contain at most 80 items when saving to a concert.")}
                  </p>
                )}
              </div>
            </div>
          )}
          {message && <output className="block text-sm text-muted-foreground">{message}</output>}
        </section>
      </div>
    </AppPage>
  );
}
