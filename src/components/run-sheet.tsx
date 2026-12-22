import { Fragment, useEffect, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  MapPin,
  Music2,
  Pencil,
  Plus,
  Printer,
  Trash2,
  UserRound,
} from "lucide-react";
import { ofKind, orderedRunSheetItems, type OfKind, type RunSheetView } from "../../shared/model";
import { formatUiDate } from "../../shared/dates";
import { currentTimeLabel } from "../lib/run-sheet-time";
import {
  flattenRunSheet,
  groupRunSheet,
  removeRunSheetSection,
  saveRunSheetItem,
  sectionTimePosition,
} from "../lib/run-sheet-sections";
import { useLanguage } from "../lib/language";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Textarea } from "./ui/textarea";
import { DeleteButton, type EditorProps } from "./editors";
import { Picker } from "./picker";
import { DatePicker } from "./date-picker";

type Item = OfKind<"runSheetItem">;

export function RunSheetTimeline({ view }: { view: RunSheetView }) {
  const { t } = useLanguage();
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const update = () => setNow(new Date());
    const interval = window.setInterval(update, 15000);
    window.addEventListener("focus", update);
    document.addEventListener("visibilitychange", update);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", update);
      document.removeEventListener("visibilitychange", update);
    };
  }, []);
  const clock = currentTimeLabel(now);
  const cards = groupRunSheet(view.items);
  const marker = (
    <div className="flex items-center gap-2 px-3 py-1 text-xs font-semibold text-coral-foreground print:hidden">
      <span className="sr-only">{t("Current time: {time}", { time: clock })}</span>
      <span className="shrink-0" aria-hidden="true">
        {t("Now")} · {clock}
      </span>
      <span aria-hidden="true" className="h-0.5 flex-1 rounded-full bg-coral" />
    </div>
  );
  return (
    <div className="space-y-4">
      {!view.items.length && (
        <div className="divide-y overflow-hidden rounded-lg border">
          <p className="px-3 py-2 text-sm text-muted-foreground">{t("No run sheet items yet.")}</p>
        </div>
      )}
      {cards.map((card) => {
        const position = sectionTimePosition(card, now);
        return (
          <div
            key={card.header?.id ?? card.items[0].id}
            className="divide-y overflow-hidden rounded-lg border"
          >
            {card.header && (
              <section className="bg-muted/50 px-3 py-3">
                <h2 className="text-lg font-bold leading-6 break-words">{card.header.title}</h2>
                {card.header.date && (
                  <p className="text-sm text-muted-foreground">
                    <time dateTime={card.header.date}>{formatUiDate(card.header.date)}</time>
                  </p>
                )}
                {card.header.time && <ItemTime time={card.header.time} />}
                <ItemDetails item={card.header} />
              </section>
            )}
            {card.items.map((item, index) => (
              <Fragment key={item.id}>
                {position === index && marker}
                <article className="px-3 py-2">
                  <div className="flex items-start gap-3">
                    <ItemTime time={item.time} />
                    <div className="min-w-0 flex-1">
                      <h3 className="font-semibold leading-5 break-words">{item.title}</h3>
                      <ItemDetails item={item} />
                    </div>
                  </div>
                </article>
              </Fragment>
            ))}
            {position === card.items.length && marker}
          </div>
        );
      })}
    </div>
  );
}

function ItemTime({ time }: { time: string }) {
  return (
    <div className="w-11 shrink-0 text-sm leading-5 font-semibold text-primary">
      {time && <time dateTime={time}>{time}</time>}
    </div>
  );
}

function ItemDetails({ item }: { item: RunSheetView["items"][number] }) {
  const { t } = useLanguage();
  return (
    <div className="text-sm leading-5 break-words">
      {(item.durationMinutes !== null ||
        item.pieceTitle ||
        item.location ||
        item.responsible ||
        item.url) && (
        <div className="flex flex-wrap gap-x-3 text-muted-foreground">
          {item.durationMinutes !== null && (
            <span className="min-w-0">{t("{minutes} min", { minutes: item.durationMinutes })}</span>
          )}
          {item.pieceTitle && (
            <span className="inline-flex min-w-0 items-start gap-1" title={t("Piece")}>
              <Music2 size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
              <span className="sr-only">{t("Piece")}: </span>
              <span className="min-w-0">{item.pieceTitle}</span>
            </span>
          )}
          {item.location && (
            <span className="inline-flex min-w-0 items-start gap-1" title={t("Location")}>
              <MapPin size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
              <span className="sr-only">{t("Location")}: </span>
              <span className="min-w-0">{item.location}</span>
            </span>
          )}
          {item.responsible && (
            <span className="inline-flex min-w-0 items-start gap-1" title={t("Responsible")}>
              <UserRound size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
              <span className="sr-only">{t("Responsible")}: </span>
              <span className="min-w-0">{item.responsible}</span>
            </span>
          )}
          {item.url && (
            <a
              className="text-primary underline"
              href={item.url}
              target="_blank"
              rel="noopener noreferrer"
            >
              {t("Open link")}
            </a>
          )}
        </div>
      )}
      {item.notes && <p className="whitespace-pre-wrap">{item.notes}</p>}
      {!!item.helpRoles?.length && (
        <div className="mt-2 space-y-1">
          <p className="font-semibold">{t("Helping hands")}</p>
          {item.helpRoles.map((role) => (
            <p key={role.id}>
              {role.name} ·{" "}
              {t("{signed} of {needed}", { signed: role.volunteers.length, needed: role.needed })}
              {role.volunteers.length > 0 && `: ${role.volunteers.join(", ")}`}
            </p>
          ))}
        </div>
      )}
    </div>
  );
}

export function RunSheetEditor({
  snapshot,
  busy,
  onEdit,
  editorKey,
}: EditorProps & { editorKey?: string }) {
  const { t } = useLanguage();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<{
    item: Item;
    revision: number;
    sectionId: string;
  } | null>(null);
  const [deleting, setDeleting] = useState<{ id: string; revision: number } | null>(null);
  const [destination, setDestination] = useState("");
  const [sectionError, setSectionError] = useState("");
  const items = orderedRunSheetItems(snapshot);
  const sections = groupRunSheet(items);
  const sectionOptions = [
    { value: "", label: t("Ungrouped") },
    ...sections.flatMap(({ header }) =>
      header ? [{ value: header.id, label: header.title }] : [],
    ),
  ];
  const pieces = ofKind(snapshot, "entry");
  const view: RunSheetView = {
    title: snapshot.concert.title,
    date: snapshot.concert.date,
    items: items.map((item) => ({
      ...item,
      pieceTitle: pieces.find((piece) => piece.id === item.entryId)?.title ?? null,
    })),
  };
  function add(section: boolean, sectionId = "") {
    setSectionError("");
    setDraft({
      revision: snapshot.concert.revision,
      sectionId,
      item: {
        kind: "runSheetItem",
        id: crypto.randomUUID(),
        title: "",
        section,
        ...(section ? { date: snapshot.concert.date } : {}),
        order: Math.max(-1, ...items.map((item) => item.order)) + 1,
        time: "",
        durationMinutes: null,
        notes: "",
        location: "",
        responsible: "",
        url: "",
        entryId: null,
      },
    });
  }
  async function moveSection(index: number, offset: number) {
    const groups = [...sections];
    const target = index + offset;
    if (target < 0 || target >= groups.length || !groups[target].header) return;
    [groups[index], groups[target]] = [groups[target], groups[index]];
    await onEdit({
      type: "reorderRunSheet",
      itemIds: flattenRunSheet(groups).map((item) => item.id),
    });
  }
  async function saveItem(item: Item, sectionId: string, revision: number) {
    const ordered = saveRunSheetItem(items, item, sectionId);
    if (!ordered) {
      setSectionError(t("The selected section no longer exists. Cancel and try again."));
      return false;
    }
    return onEdit({ type: "replaceRunSheet", items: ordered }, revision);
  }
  async function deleteSection(id: string, revision: number, moveItems: boolean) {
    const ordered = removeRunSheetSection(items, id, moveItems ? destination : null);
    if (!ordered) {
      setSectionError(t("The selected section no longer exists. Cancel and try again."));
      return false;
    }
    return onEdit({ type: "replaceRunSheet", items: ordered }, revision);
  }
  return (
    <section className="panel space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="section-title">{t("Run sheet")}</h2>
          <p className="text-sm text-muted-foreground">
            {editorKey
              ? t("Plan the day and share a read-only timeline.")
              : t("Plan the day with a flexible timeline.")}
          </p>
        </div>
        <div className="flex min-w-0 max-w-full flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setEditing(!editing);
              setDraft(null);
              setDeleting(null);
              setSectionError("");
            }}
          >
            <Pencil size={16} />
            {editing ? t("Done editing") : t("Edit run sheet")}
          </Button>
        </div>
      </div>
      {sectionError && (
        <p role="alert" className="text-sm text-destructive">
          {sectionError}
        </p>
      )}
      {editing ? (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              disabled={busy || !!draft || !!deleting}
              onClick={() => add(false, sections.find(({ header }) => header)?.header?.id ?? "")}
            >
              <Plus size={16} />
              {t("Add item")}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={busy || !!draft || !!deleting}
              onClick={() => add(true)}
            >
              <Plus size={16} />
              {t("Add section")}
            </Button>
          </div>
          {draft && (
            <ItemForm
              key={draft.item.id}
              item={draft.item}
              pieces={pieces}
              sectionId={draft.sectionId}
              sectionOptions={sectionOptions}
              busy={busy}
              onCancel={() => {
                setDraft(null);
                setSectionError("");
              }}
              onSave={async (item, sectionId) => {
                if (await saveItem(item, sectionId, draft.revision)) setDraft(null);
              }}
            />
          )}
          {sections.map((group, index) => (
            <div
              key={group.header?.id ?? "ungrouped"}
              className="divide-y overflow-hidden rounded-lg border"
            >
              <div className="flex flex-wrap items-center gap-2 bg-muted/50 p-3">
                <div className="min-w-0 flex-1">
                  <h3 className="text-lg font-bold break-words">
                    {group.header?.title ?? t("Ungrouped")}
                  </h3>
                  {group.header?.date && (
                    <p className="text-sm text-muted-foreground">
                      {formatUiDate(group.header.date)}
                    </p>
                  )}
                  {group.header && !group.header.date && (
                    <p className="text-sm text-muted-foreground">{t("No section date set")}</p>
                  )}
                </div>
                {group.header && (
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      disabled={
                        busy || !!draft || !!deleting || index === 0 || !sections[index - 1].header
                      }
                      aria-label={t("Move {name} up", { name: group.header.title })}
                      onClick={() => void moveSection(index, -1)}
                    >
                      <ArrowUp size={16} />
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      disabled={busy || !!draft || !!deleting || index === sections.length - 1}
                      aria-label={t("Move {name} down", { name: group.header.title })}
                      onClick={() => void moveSection(index, 1)}
                    >
                      <ArrowDown size={16} />
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      disabled={busy || !!draft || !!deleting}
                      aria-label={t("Edit {name}", { name: group.header.title })}
                      onClick={() => {
                        if (group.header)
                          setDraft({
                            item: group.header,
                            sectionId: "",
                            revision: snapshot.concert.revision,
                          });
                      }}
                    >
                      <Pencil size={16} />
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      disabled={busy || !!draft || !!deleting}
                      aria-label={t("Delete {name}", { name: group.header.title })}
                      onClick={() => {
                        if (group.header) {
                          setSectionError("");
                          setDestination("");
                          setDeleting({ id: group.header.id, revision: snapshot.concert.revision });
                        }
                      }}
                    >
                      <Trash2 size={16} />
                    </Button>
                  </div>
                )}
              </div>
              {deleting && deleting.id === group.header?.id && (
                <div className="space-y-3 p-3">
                  <p>{t("Delete this section and its items, or move its items elsewhere?")}</p>
                  <div className="field">
                    <label htmlFor="run-sheet-destination">{t("Move items to")}</label>
                    <Picker
                      id="run-sheet-destination"
                      value={destination}
                      onValueChange={setDestination}
                      options={sectionOptions.filter((option) => option.value !== deleting.id)}
                    />
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="destructive"
                      disabled={busy}
                      onClick={async () => {
                        if (await deleteSection(deleting.id, deleting.revision, false))
                          setDeleting(null);
                      }}
                    >
                      {t("Delete section and items")}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={busy}
                      onClick={async () => {
                        if (await deleteSection(deleting.id, deleting.revision, true))
                          setDeleting(null);
                      }}
                    >
                      {t("Move items and delete section")}
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      disabled={busy}
                      onClick={() => {
                        setDeleting(null);
                        setSectionError("");
                      }}
                    >
                      {t("Cancel")}
                    </Button>
                  </div>
                </div>
              )}
              {group.items.map((item) => (
                <div key={item.id} className="flex flex-wrap items-center gap-2 p-3">
                  <p className="min-w-0 flex-1 font-semibold break-words">
                    {item.time && `${item.time} · `}
                    {item.title}
                  </p>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    disabled={busy || !!draft || !!deleting}
                    aria-label={t("Edit {name}", { name: item.title })}
                    onClick={() =>
                      setDraft({
                        item,
                        sectionId: group.header?.id ?? "",
                        revision: snapshot.concert.revision,
                      })
                    }
                  >
                    <Pencil size={16} />
                  </Button>
                  <DeleteButton
                    label={item.title}
                    busy={busy || !!draft || !!deleting}
                    onDelete={() => onEdit({ type: "delete", id: item.id })}
                  />
                </div>
              ))}
              <div className="p-3">
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy || !!draft || !!deleting}
                  onClick={() => add(false, group.header?.id ?? "")}
                >
                  <Plus size={16} />
                  {t("Add item")}
                </Button>
              </div>
            </div>
          ))}
          {!items.length && !draft && (
            <p className="text-sm text-muted-foreground">{t("No run sheet items yet.")}</p>
          )}
        </div>
      ) : (
        <RunSheetTimeline view={view} />
      )}
    </section>
  );
}

function ItemForm({
  item,
  pieces,
  sectionId,
  sectionOptions,
  busy,
  onSave,
  onCancel,
}: {
  item: Item;
  pieces: OfKind<"entry">[];
  sectionId: string;
  sectionOptions: { value: string; label: string }[];
  busy: boolean;
  onSave: (item: Item, sectionId: string) => Promise<void>;
  onCancel: () => void;
}) {
  const { t } = useLanguage();
  const [value, setValue] = useState(item);
  const [roles, setRoles] = useState(() =>
    (item.helpRoles ?? []).map((role) => ({ ...role, names: role.volunteers.join("\n") })),
  );
  const [rolesError, setRolesError] = useState("");
  const [selectedSection, setSelectedSection] = useState(sectionId);
  const [dateError, setDateError] = useState(false);
  const field = (changes: Partial<Item>) => setValue((previous) => ({ ...previous, ...changes }));
  return (
    <form
      className="space-y-4 rounded-lg border bg-muted/30 p-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (item.section && !value.date) {
          setDateError(true);
          return;
        }
        const helpRoles = roles.map(({ names, ...role }) => ({
          ...role,
          volunteers: names
            .split("\n")
            .map((name) => name.trim())
            .filter(Boolean),
        }));
        if (helpRoles.some((role) => new Set(role.volunteers).size !== role.volunteers.length)) {
          setRolesError(t("A volunteer can only sign up once for each role."));
          return;
        }
        void onSave({ ...value, ...(item.section ? {} : { helpRoles }) }, selectedSection);
      }}
    >
      <h3 className="font-semibold">{item.section ? t("Section details") : t("Item details")}</h3>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        <label className="field md:col-span-2">
          {t("Title")}
          <Input
            value={value.title}
            required
            maxLength={160}
            onChange={(event) => field({ title: event.target.value })}
          />
        </label>
        {item.section ? (
          <div className="field">
            <label htmlFor="run-sheet-date">{t("Date")}</label>
            <DatePicker
              id="run-sheet-date"
              value={value.date ?? ""}
              required
              invalid={dateError}
              onChange={(date) => {
                field({ date });
                setDateError(false);
              }}
            />
            {dateError && (
              <p id="run-sheet-date-error" role="alert" className="text-sm text-destructive">
                {t("Choose a section date.")}
              </p>
            )}
          </div>
        ) : (
          <div className="field">
            <label htmlFor="run-sheet-section">{t("Section")}</label>
            <Picker
              id="run-sheet-section"
              value={selectedSection}
              onValueChange={setSelectedSection}
              options={sectionOptions}
            />
          </div>
        )}
        <label className="field">
          {t("Time")}
          <Input
            type="time"
            value={value.time}
            required={!item.section}
            onChange={(event) => field({ time: event.target.value })}
          />
        </label>
        <label className="field">
          {t("Duration (minutes)")}
          <Input
            type="number"
            min={0}
            max={1440}
            step={1}
            value={value.durationMinutes ?? ""}
            onChange={(event) =>
              field({
                durationMinutes: event.target.value === "" ? null : Number(event.target.value),
              })
            }
          />
        </label>
        <label className="field">
          {t("Location")}
          <Input
            value={value.location}
            maxLength={160}
            onChange={(event) => field({ location: event.target.value })}
          />
        </label>
        <label className="field">
          {t("Responsible")}
          <Input
            value={value.responsible}
            maxLength={160}
            onChange={(event) => field({ responsible: event.target.value })}
          />
        </label>
        <label className="field">
          {t("Link")}
          <Input
            type="url"
            placeholder="https://"
            maxLength={2048}
            value={value.url}
            onChange={(event) => field({ url: event.target.value })}
          />
        </label>
        <div className="field">
          <label htmlFor="run-sheet-piece">{t("Setlist piece")}</label>
          <Picker
            id="run-sheet-piece"
            className="w-full"
            value={value.entryId ?? ""}
            onValueChange={(entryId) => field({ entryId: entryId || null })}
            options={[
              { value: "", label: t("None") },
              ...pieces.map((piece) => ({ value: piece.id, label: piece.title })),
            ]}
          />
        </div>
        <label className="field md:col-span-2 xl:col-span-4">
          {t("Notes")}
          <Textarea
            value={value.notes}
            maxLength={2000}
            onChange={(event) => field({ notes: event.target.value })}
          />
        </label>
      </div>
      {!item.section && (
        <div className="space-y-3">
          <h4 className="font-semibold">{t("Helping hands")}</h4>
          {roles.map((role, index) => (
            <div key={role.id} className="grid gap-2 rounded-lg border p-3 sm:grid-cols-2">
              <label className="field">
                {t("Role")}
                <Input
                  required
                  maxLength={160}
                  value={role.name}
                  onChange={(event) =>
                    setRoles((current) =>
                      current.map((entry, i) =>
                        i === index ? { ...entry, name: event.target.value } : entry,
                      ),
                    )
                  }
                />
              </label>
              <label className="field">
                {t("People needed")}
                <Input
                  type="number"
                  required
                  min={1}
                  max={1000}
                  value={role.needed}
                  onChange={(event) =>
                    setRoles((current) =>
                      current.map((entry, i) =>
                        i === index ? { ...entry, needed: Number(event.target.value) } : entry,
                      ),
                    )
                  }
                />
              </label>
              <label className="field sm:col-span-2">
                {t("Volunteers (one name per line)")}
                <Textarea
                  value={role.names}
                  onChange={(event) =>
                    setRoles((current) =>
                      current.map((entry, i) =>
                        i === index ? { ...entry, names: event.target.value } : entry,
                      ),
                    )
                  }
                />
              </label>
              <Button
                type="button"
                variant="outline"
                onClick={() =>
                  setRoles((current) => current.filter((entry) => entry.id !== role.id))
                }
              >
                {t("Remove role")}
              </Button>
            </div>
          ))}
          {rolesError && (
            <p role="alert" className="text-sm text-destructive">
              {rolesError}
            </p>
          )}
          <Button
            type="button"
            variant="outline"
            disabled={roles.length >= 50}
            onClick={() =>
              setRoles((current) => [
                ...current,
                { id: crypto.randomUUID(), name: "", needed: 1, volunteers: [], names: "" },
              ])
            }
          >
            <Plus size={16} /> {t("Add role")}
          </Button>
        </div>
      )}
      <div className="flex gap-2">
        <Button disabled={busy}>{t("Save")}</Button>
        <Button type="button" variant="ghost" disabled={busy} onClick={onCancel}>
          {t("Cancel")}
        </Button>
      </div>
    </form>
  );
}

export function RunSheetPageContent({ view }: { view: RunSheetView }) {
  const { t } = useLanguage();
  return (
    <main className="run-sheet-print mx-auto max-w-4xl space-y-3 px-4 py-6 sm:px-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="eyebrow">{t("Run sheet")}</p>
          <h1 className="text-3xl font-bold break-words">{view.title}</h1>
          <p className="text-muted-foreground">
            {view.date ? formatUiDate(view.date) : t("Date to be decided")}
            <span className="print:hidden">
              {" · "}
              {t("Read-only view")}
            </span>
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          className="print:hidden"
          onClick={() => window.print()}
        >
          <Printer size={16} />
          {t("Print")}
        </Button>
      </header>
      <RunSheetTimeline view={view} />
    </main>
  );
}
