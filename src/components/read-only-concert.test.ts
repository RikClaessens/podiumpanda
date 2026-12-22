import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fixture } from "../../shared/test-fixtures";
import { readOnlyConcertSchema } from "../../shared/model";
import { FloatingPlayerProvider } from "./media-player";
import { SharedSetlist } from "../routes/run-sheet.$concertId";

describe("read-only setlist", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("uses the saved part order in the shared setlist", () => {
    const snapshot = fixture();
    const entry = snapshot.entities.find((entity) => entity.kind === "entry")!;
    const parts = snapshot.entities.filter((entity) => entity.kind === "part");
    if (entry.kind !== "entry") throw new Error("Missing entry");
    entry.partOrder = [parts[1].id, parts[0].id];
    const data = readOnlyConcertSchema.parse({
      title: snapshot.concert.title,
      date: "",
      items: [],
      concert: snapshot.concert,
      entities: snapshot.entities,
    });
    const markup = renderToStaticMarkup(
      createElement(SharedSetlist, {
        data,
        concertId: snapshot.concert.id,
        sharingKey: "test-key",
      }),
    );
    expect(markup.indexOf("Violin 2")).toBeLessThan(markup.indexOf("Violin 1"));
  });

  it("uses the saved player selection to highlight only their assignments", () => {
    const snapshot = fixture();
    const [alex, sam] = snapshot.entities.filter((entity) => entity.kind === "player");
    const [part] = snapshot.entities.filter((entity) => entity.kind === "part");
    snapshot.entities.push(
      { kind: "assignment", id: randomUUID(), partId: part.id, playerId: alex.id },
      { kind: "assignment", id: randomUUID(), partId: part.id, playerId: sam.id },
    );
    const getItem = vi.fn().mockReturnValue(sam.id);
    vi.stubGlobal("window", { localStorage: { getItem } });
    const data = readOnlyConcertSchema.parse({
      title: snapshot.concert.title,
      date: "",
      items: [],
      concert: snapshot.concert,
      entities: snapshot.entities,
    });
    const markup = renderToStaticMarkup(
      createElement(
        FloatingPlayerProvider,
        null,
        createElement(SharedSetlist, {
          data,
          concertId: snapshot.concert.id,
          sharingKey: "test-key",
        }),
      ),
    );
    expect(getItem).toHaveBeenCalledWith(`podiumpanda.me.${snapshot.concert.id}`);
    expect(markup).toContain("Ik speel als");
    expect(markup).toContain(
      '<span>Alex</span></span><span>, <span class="underline decoration-coral decoration-2 underline-offset-2">Sam</span>',
    );
  });

  it("shows piece details, part notes, assignments, music and floorplan link without edit controls", () => {
    const snapshot = fixture();
    const entry = snapshot.entities.find((entity) => entity.kind === "entry")!;
    const part = snapshot.entities.find((entity) => entity.kind === "part")!;
    const player = snapshot.entities.find((entity) => entity.kind === "player")!;
    if (entry.kind !== "entry" || part.kind !== "part") throw new Error("Invalid fixture");
    entry.notes = "Piece details";
    entry.mediaUrl = "https://example.com/music";
    entry.mediaUrls = ["https://example.com/second"];
    part.notes = "Part details";
    snapshot.entities.push({
      kind: "assignment",
      id: randomUUID(),
      partId: part.id,
      playerId: player.id,
    });
    const data = readOnlyConcertSchema.parse({
      title: snapshot.concert.title,
      date: "",
      items: [],
      concert: snapshot.concert,
      entities: snapshot.entities,
    });
    const markup = renderToStaticMarkup(
      createElement(
        FloatingPlayerProvider,
        null,
        createElement(SharedSetlist, {
          data,
          concertId: snapshot.concert.id,
          sharingKey: "test-key",
        }),
      ),
    );
    for (const text of [
      "Overture",
      "Piece details",
      "Violin 1",
      "Violin 2",
      "Part details",
      "Alex",
      "https://example.com/music",
      "https://example.com/second",
      "Main stage",
    ]) {
      expect(markup).toContain(text);
    }
    expect(markup).toContain("view=floorplans");
    expect(markup).toContain("#key=test-key");
    expect(markup).not.toContain("Edit");
    expect(markup).not.toContain("decoration-coral");
    expect(markup).toContain('class="flex flex-wrap gap-2"');
    expect(markup).toContain("rounded-lg border px-2 py-1 text-sm");
  });

  it("reports when the saved player selection cannot be read", () => {
    const snapshot = fixture();
    vi.stubGlobal("window", {
      localStorage: {
        getItem: () => {
          throw new Error("Storage unavailable");
        },
      },
    });
    const data = readOnlyConcertSchema.parse({
      title: snapshot.concert.title,
      date: "",
      items: [],
      concert: snapshot.concert,
      entities: snapshot.entities,
    });
    const markup = renderToStaticMarkup(
      createElement(
        FloatingPlayerProvider,
        null,
        createElement(SharedSetlist, {
          data,
          concertId: snapshot.concert.id,
          sharingKey: "test-key",
        }),
      ),
    );
    expect(markup).toContain('role="alert"');
    expect(markup).not.toContain("decoration-coral");
  });

  it("shows an empty state without any pieces", () => {
    const snapshot = fixture();
    const data = readOnlyConcertSchema.parse({
      title: snapshot.concert.title,
      date: "",
      items: [],
      concert: snapshot.concert,
      entities: [],
    });
    const markup = renderToStaticMarkup(
      createElement(SharedSetlist, {
        data,
        concertId: snapshot.concert.id,
        sharingKey: "test-key",
      }),
    );
    expect(markup).toContain("Er staan nog geen stukken in de setlist.");
  });
});
