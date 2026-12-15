import { useEffect, useMemo, useRef, useState } from "react";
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
import { AccountDraftClient, type DraftScope } from "../lib/account-drafts";
import { useAccount } from "../lib/account";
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
  const account = useAccount();
  const queryClient = useQueryClient();
  const draftScope = account.authenticated ? "account" : "anonymous";
  const draftScopeRef = useRef<DraftScope>(draftScope);
  const draftSaveLock = useRef(false);
  const draftClient = useMemo(
    () =>
      new AccountDraftClient({
        account: { read: account.read, mutate: account.mutate },
      }),
    [account.read, account.mutate],
  );
  const [initial] = useState(() => {
    try {
      const saved = localStorage.getItem(STANDALONE_RUN_SHEET_STORAGE_KEY);
      return {
        snapshot: saved ? parseStandaloneRunSheet(JSON.parse(saved)) : createStandaloneRunSheet(),
        savedDraft: Boolean(saved),
        error: "",
      };
    } catch (error) {
      console.warn("Could not read the standalone run sheet.", error);
      return {
        snapshot: createStandaloneRunSheet(),
        savedDraft: false,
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
  const [draftSaving, setDraftSaving] = useState(false);
  const [loadedScope, setLoadedScope] = useState<DraftScope | null>(null);
  const [pendingMigrationScope, setPendingMigrationScope] = useState<DraftScope | null>(null);
  const draftReady = !account.loading && loadedScope === draftScope;
  const migrationPending = pendingMigrationScope === draftScope;
  const [editorVersion, setEditorVersion] = useState(0);
  const [refreshPrompt, setRefreshPrompt] = useState(false);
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
  useEffect(() => {
    draftScopeRef.current = draftScope;
  }, [draftScope]);
  useEffect(() => {
    if (account.loading) return;
    let active = true;
    void (async () => {
      try {
        const canonical = await draftClient.load("run-sheet", draftScope);
        if (!active) return;
        if (canonical) {
          setSnapshot(canonical.snapshot);
          setPendingMigrationScope(null);
          setEditorVersion((version) => version + 1);
        } else if (draftScope === "anonymous" && initial.savedDraft) {
          setPendingMigrationScope(draftScope);
          try {
            await draftClient.save("run-sheet", initial.snapshot, draftScope);
            if (!active) return;
            setSnapshot(initial.snapshot);
            setPendingMigrationScope(null);
          } catch (failure) {
            if (!active) return;
            setSnapshot(initial.snapshot);
            setError(
              failure instanceof Error
                ? failure.message
                : "Could not migrate your saved run sheet.",
            );
          }
        } else {
          setSnapshot(createStandaloneRunSheet());
          setPendingMigrationScope(null);
          setEditorVersion((version) => version + 1);
        }
      } catch (failure) {
        if (!active) return;
        setError(
          failure instanceof Error ? failure.message : "Could not load your saved run sheet.",
        );
        if (draftScope === "anonymous" && initial.savedDraft) {
          setSnapshot(initial.snapshot);
          setPendingMigrationScope(draftScope);
        } else {
          setSnapshot(createStandaloneRunSheet());
          setPendingMigrationScope(null);
        }
      } finally {
        if (active) setLoadedScope(draftScope);
      }
    })();
    return () => {
      active = false;
    };
  }, [account.loading, draftClient, draftScope, initial]);
  async function persist(next: Snapshot) {
    draftSaveLock.current = true;
    setDraftSaving(true);
    setError("");
    const savingScope = draftScope;
    try {
      await draftClient.save("run-sheet", next, savingScope);
      if (draftScopeRef.current === savingScope) {
        setSnapshot(next);
        setPendingMigrationScope(null);
      }
      return true;
    } catch (failure) {
      console.warn("Could not save the standalone run sheet online.", failure);
      if (draftScopeRef.current === savingScope) {
        setSnapshot(next);
        setError(
          failure instanceof Error ? failure.message : "Could not save your run sheet online.",
        );
      }
      return false;
    } finally {
      draftSaveLock.current = false;
      setDraftSaving(false);
    }
  }
  async function refreshDraft() {
    if (draftSaving || draftSaveLock.current) return;
    setDraftSaving(true);
    setError("");
    try {
      const canonical = await draftClient.load("run-sheet", draftScope);
      setSnapshot(
        canonical?.snapshot ??
          (draftScope === "anonymous" && initial.savedDraft
            ? initial.snapshot
            : createStandaloneRunSheet()),
      );
      setEditorVersion((version) => version + 1);
      setConfirm(null);
      setRefreshPrompt(false);
    } catch (failure) {
      setError(
        failure instanceof Error
          ? dynamic(failure.message)
          : t("Could not load your saved run sheet."),
      );
    } finally {
      setDraftSaving(false);
    }
  }
  async function localEdit(edit: Edit, revision?: number) {
    if (!draftReady || draftSaving || draftSaveLock.current || busy) return false;
    setError("");
    try {
      const command = commandSchema.parse({
        ...edit,
        expectedRevision: revision ?? snapshot.concert.revision,
      });
      const saved = await persist(applyCommand(snapshot, command));
      if (saved) setConfirm(null);
      return saved;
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
      if (!(await persist(next))) return;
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
          {draftScope === "anonymous"
            ? t(
                "Anonymous drafts are saved online for this browser. Clearing browser storage or losing this device makes them inaccessible; sign in to use drafts across devices.",
              )
            : t("Your run sheet draft is saved to your account online.")}
        </p>
        {migrationPending && (
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-sm text-muted-foreground">
              {t(
                "Your previous local run sheet is still on this device and could not be uploaded.",
              )}
            </p>
            <Button
              variant="outline"
              disabled={draftSaving}
              onClick={() => void persist(initial.snapshot).then((saved) => saved && setError(""))}
            >
              {draftSaving ? t("Saving…") : t("Retry upload")}
            </Button>
          </div>
        )}
        {!draftReady && (
          <p className="text-sm text-muted-foreground">{t("Loading your run sheet…")}</p>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={!draftReady || draftSaving || busy}
            onClick={() => setRefreshPrompt(true)}
          >
            {t("Refresh saved draft")}
          </Button>
          {refreshPrompt && (
            <>
              <span className="text-sm text-muted-foreground">
                {t("Refreshing replaces the open editor and any unsaved form.")}
              </span>
              <Button type="button" disabled={draftSaving} onClick={() => void refreshDraft()}>
                {t("Confirm refresh")}
              </Button>
              <Button
                type="button"
                variant="ghost"
                disabled={draftSaving}
                onClick={() => setRefreshPrompt(false)}
              >
                {t("Cancel")}
              </Button>
            </>
          )}
        </div>
        <RunSheetEditor
          key={editorVersion}
          snapshot={snapshot}
          busy={busy || !draftReady || draftSaving}
          onEdit={localEdit}
        />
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
