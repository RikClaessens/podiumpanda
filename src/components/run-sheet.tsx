import { Fragment, useEffect, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Copy,
  MapPin,
  Music2,
  Pencil,
  Plus,
  Printer,
  UserRound,
} from "lucide-react";
import { ofKind, orderedRunSheetItems, type OfKind, type RunSheetView } from "../../shared/model";
import { formatUiDate } from "../../shared/dates";
import { shareRunSheet } from "../lib/api";
import { currentTimeLabel, currentTimePosition } from "../lib/run-sheet-time";
import { useLanguage } from "../lib/language";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Textarea } from "./ui/textarea";
import { DeleteButton, type EditorProps } from "./editors";
import { Picker } from "./picker";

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
  const position = currentTimePosition(view.date, view.items, now);
  const clock = currentTimeLabel(now);
  const cards: { item: RunSheetView["items"][number]; index: number }[][] = [];
  view.items.forEach((item, index) => {
    if (item.section || cards.length === 0) cards.push([]);
    cards[cards.length - 1].push({ item, index });
  });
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
          {position === 0 && marker}
          <p className="px-3 py-2 text-sm text-muted-foreground">{t("No run sheet items yet.")}</p>
        </div>
      )}
      {cards.map((card, cardIndex) => (
        <div key={card[0].item.id} className="divide-y overflow-hidden rounded-lg border">
          {card.map(({ item, index }) => (
            <Fragment key={item.id}>
              {position === index && marker}
              {item.section ? (
                <section className="bg-muted/50 px-3 py-3">
                  <h2 className="text-lg font-bold leading-6 break-words">{item.title}</h2>
                  {item.time && <ItemTime time={item.time} />}
                  <ItemDetails item={item} />
                </section>
              ) : (
                <article className="px-3 py-2">
                  <div className="flex items-start gap-3">
                    <ItemTime time={item.time} />
                    <div className="min-w-0 flex-1">
                      <h3 className="font-semibold leading-5 break-words">{item.title}</h3>
                      <ItemDetails item={item} />
                    </div>
                  </div>
                </article>
              )}
            </Fragment>
          ))}
          {cardIndex === cards.length - 1 && position === view.items.length && marker}
        </div>
      ))}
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
    </div>
  );
}

export function RunSheetEditor({
  snapshot,
  busy,
  onEdit,
  editorKey,
}: EditorProps & { editorKey?: string }) {
  const { t, dynamic } = useLanguage();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<{ item: Item; revision: number } | null>(null);
  const [shareMessage, setShareMessage] = useState("");
  const [sharing, setSharing] = useState(false);
  const items = orderedRunSheetItems(snapshot);
  const pieces = ofKind(snapshot, "entry");
  const view: RunSheetView = {
    title: snapshot.concert.title,
    date: snapshot.concert.date,
    items: items.map((item) => ({
      ...item,
      pieceTitle: pieces.find((piece) => piece.id === item.entryId)?.title ?? null,
    })),
  };
  function add(section: boolean) {
    setDraft({
      revision: snapshot.concert.revision,
      item: {
        kind: "runSheetItem",
        id: crypto.randomUUID(),
        title: "",
        section,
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
  async function move(index: number, offset: number) {
    const ids = items.map((item) => item.id);
    const target = index + offset;
    if (target < 0 || target >= ids.length) return;
    [ids[index], ids[target]] = [ids[target], ids[index]];
    await onEdit({ type: "reorderRunSheet", itemIds: ids });
  }
  async function share() {
    if (!editorKey) return;
    setSharing(true);
    setShareMessage("");
    try {
      const { key } = await shareRunSheet(snapshot.concert.id, editorKey);
      const link = `${window.location.origin}/run-sheet/${snapshot.concert.id}#key=${key}`;
      try {
        await navigator.clipboard.writeText(link);
        setShareMessage(t("Read-only link copied."));
      } catch {
        setShareMessage(`${t("Copy this read-only link:")} ${link}`);
      }
    } catch (error) {
      setShareMessage(
        error instanceof Error ? dynamic(error.message) : t("Could not share the run sheet."),
      );
    } finally {
      setSharing(false);
    }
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
        <div className="flex flex-wrap gap-2">
          {editorKey && (
            <Button type="button" variant="outline" disabled={sharing} onClick={share}>
              <Copy size={16} />
              {t("Share read-only")}
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setEditing(!editing);
              setDraft(null);
            }}
          >
            <Pencil size={16} />
            {editing ? t("Done editing") : t("Edit run sheet")}
          </Button>
        </div>
      </div>
      {shareMessage && <output className="block text-sm break-all">{shareMessage}</output>}
      {editing ? (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <Button type="button" disabled={busy || !!draft} onClick={() => add(false)}>
              <Plus size={16} />
              {t("Add item")}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={busy || !!draft}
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
              busy={busy}
              onCancel={() => setDraft(null)}
              onSave={async (item) => {
                if (await onEdit({ type: "put", entity: item }, draft.revision)) setDraft(null);
              }}
            />
          )}
          {items.map((item, index) => (
            <div key={item.id} className="flex flex-wrap items-center gap-2 rounded-lg border p-3">
              <div className="min-w-0 flex-1">
                <p className="font-semibold break-words">
                  {item.time && `${item.time} · `}
                  {item.title}
                </p>
                {item.section && <p className="text-xs text-muted-foreground">{t("Section")}</p>}
              </div>
              <div className="flex items-center gap-1">
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  disabled={busy || index === 0 || !!draft}
                  aria-label={t("Move {name} up", { name: item.title })}
                  onClick={() => void move(index, -1)}
                >
                  <ArrowUp size={16} />
                </Button>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  disabled={busy || index === items.length - 1 || !!draft}
                  aria-label={t("Move {name} down", { name: item.title })}
                  onClick={() => void move(index, 1)}
                >
                  <ArrowDown size={16} />
                </Button>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  disabled={busy || !!draft}
                  aria-label={t("Edit {name}", { name: item.title })}
                  onClick={() => setDraft({ item, revision: snapshot.concert.revision })}
                >
                  <Pencil size={16} />
                </Button>
                <DeleteButton
                  label={item.title}
                  busy={busy || !!draft}
                  onDelete={() => onEdit({ type: "delete", id: item.id })}
                />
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
  busy,
  onSave,
  onCancel,
}: {
  item: Item;
  pieces: OfKind<"entry">[];
  busy: boolean;
  onSave: (item: Item) => Promise<void>;
  onCancel: () => void;
}) {
  const { t } = useLanguage();
  const [value, setValue] = useState(item);
  const field = (changes: Partial<Item>) => setValue((previous) => ({ ...previous, ...changes }));
  return (
    <form
      className="space-y-4 rounded-lg border bg-muted/30 p-4"
      onSubmit={(event) => {
        event.preventDefault();
        void onSave(value);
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
        <label className="field">
          {t("Time")}
          <Input
            type="time"
            value={value.time}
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
