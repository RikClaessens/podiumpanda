import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FloatingPlayerProvider, PieceMedia } from "./media-player";

describe("piece music controls", () => {
  it("uses compact, accessible icon controls for each music link", () => {
    const markup = renderToStaticMarkup(
      createElement(
        FloatingPlayerProvider,
        null,
        createElement(PieceMedia, {
          id: "piece",
          mediaUrl: "https://open.spotify.com/track/1234567890123456789012",
          mediaUrls: ["https://youtu.be/M7lc1UVf-VE", "https://example.com/music"],
        }),
      ),
    );
    expect(markup).toContain('aria-label="Muzieklink 1"');
    expect(markup).toContain('aria-label="Muzieklink 2"');
    expect(markup).toContain('aria-label="Openen op Spotify"');
    expect(markup).toContain('aria-label="Openen op YouTube"');
    expect(markup).toContain('aria-label="Muzieklink openen"');
    expect(markup).toContain('aria-label="Afspelen in de app"');
    expect(markup).toContain('src="/spotify.svg"');
    expect(markup).toContain('src="/youtube.svg"');
    expect(markup).not.toContain('title="Openen op Spotify"');
    expect(markup).not.toContain('title="Afspelen in de app"');
    expect(markup).not.toContain(">Openen op Spotify</a>");
    expect(markup).not.toContain(">Afspelen in de app</button>");
    expect(markup).not.toContain("Deze link opent extern.");
  });
});
