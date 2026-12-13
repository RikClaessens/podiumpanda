import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { fixture } from "../../shared/test-fixtures";
import { readOnlyConcertSchema } from "../../shared/model";
import { FloatingPlayerProvider } from "./media-player";
import { SharedSetlist } from "../routes/run-sheet.$concertId";

describe("read-only setlist", () => {
  it("shows piece details, part notes, assignments, music and floorplan link without edit controls", () => {
    const snapshot = fixture();
    const entry = snapshot.entities.find((entity) => entity.kind === "entry")!;
    const part = snapshot.entities.find((entity) => entity.kind === "part")!;
    const player = snapshot.entities.find((entity) => entity.kind === "player")!;
    if (entry.kind !== "entry" || part.kind !== "part") throw new Error("Invalid fixture");
    entry.notes = "Piece details";
    entry.mediaUrl = "https://example.com/music";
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
      "Part details",
      "Alex",
      "https://example.com/music",
      "Main stage",
    ]) {
      expect(markup).toContain(text);
    }
    expect(markup).toContain("view=floorplans");
    expect(markup).toContain("#key=test-key");
    expect(markup).not.toContain("Edit");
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
