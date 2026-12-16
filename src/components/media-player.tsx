import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import type { ReactElement, ReactNode } from "react";
import { createPortal } from "react-dom";
import { useTheme } from "next-themes";
import { ExternalLink, PictureInPicture, PictureInPicture2, Play, X } from "lucide-react";
import { Tooltip } from "radix-ui";
import { mediaEmbed, mediaProvider, type MediaEmbed } from "../../shared/media";
import { useLanguage } from "../lib/language";
import { Button } from "./ui/button";

declare global {
  interface Window {
    documentPictureInPicture?: {
      requestWindow: (options: { width: number; height: number }) => Promise<Window>;
    };
  }
}

type FloatingSession = { id: string; url: string; embed: MediaEmbed; target: Window | null };
type FloatingError = { id: string; url: string; message: string };
type FloatingPlayerContextValue = {
  session: FloatingSession | null;
  opening: boolean;
  error: FloatingError | null;
  registerSource: (id: string, url: string) => () => void;
  open: (id: string, url: string, embed: MediaEmbed) => Promise<void>;
  stop: (id: string, url: string) => void;
  returnPlayer: () => void;
  clearError: () => void;
};

const FloatingPlayerContext = createContext<FloatingPlayerContextValue | null>(null);

function sourceKey(id: string, url: string) {
  return JSON.stringify([id, url]);
}

export function FloatingPlayerProvider({ children }: { children: ReactNode }) {
  const { t, locale } = useLanguage();
  const { resolvedTheme } = useTheme();
  const [session, setSession] = useState<FloatingSession | null>(null);
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState<FloatingError | null>(null);
  const [sources, setSources] = useState<Set<string>>(() => new Set());
  const sourcesRef = useRef(sources);
  const activeWindow = useRef<Window | null>(null);
  const mounted = useRef(false);
  const registerSource = useCallback((id: string, url: string) => {
    const key = sourceKey(id, url);
    sourcesRef.current = new Set(sourcesRef.current).add(key);
    setSources(sourcesRef.current);
    return () => {
      const next = new Set(sourcesRef.current);
      next.delete(key);
      sourcesRef.current = next;
      setSources(next);
    };
  }, []);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      activeWindow.current?.close();
    };
  }, []);
  useEffect(() => {
    const target = activeWindow.current;
    if (!target) return;
    target.document.documentElement.className = resolvedTheme === "dark" ? "dark" : "";
    target.document.documentElement.lang = locale;
  }, [session?.target, resolvedTheme, locale]);
  async function open(id: string, url: string, embed: MediaEmbed) {
    const api = window.documentPictureInPicture;
    if (!api) {
      setError({ id, url, message: t("Picture-in-Picture is not supported in this browser.") });
      return;
    }
    setOpening(true);
    setError(null);
    try {
      const target = await api.requestWindow({ width: 520, height: 390 });
      if (!mounted.current) {
        target.close();
        return;
      }
      activeWindow.current = target;
      target.document.title = "PodiumPanda";
      target.document.documentElement.className = document.documentElement.className;
      target.document.documentElement.lang = document.documentElement.lang;
      for (const stylesheet of document.querySelectorAll<HTMLLinkElement>(
        'link[rel="stylesheet"]',
      )) {
        const link = target.document.createElement("link");
        link.rel = "stylesheet";
        link.href = stylesheet.href;
        target.document.head.append(link);
      }
      target.addEventListener(
        "pagehide",
        () => {
          if (activeWindow.current === target) activeWindow.current = null;
          if (mounted.current)
            setSession((current) =>
              current?.target === target
                ? sourcesRef.current.has(sourceKey(current.id, current.url))
                  ? { ...current, target: null }
                  : null
                : current,
            );
        },
        { once: true },
      );
      setSession({ id, url, embed, target });
    } catch (error) {
      console.error("Could not open Picture-in-Picture", {
        error: error instanceof Error ? error.name : "UnknownError",
      });
      if (mounted.current)
        setError({
          id,
          url,
          message: t(
            "Could not open Picture-in-Picture. Try the embedded player or open the link.",
          ),
        });
    } finally {
      if (mounted.current) setOpening(false);
    }
  }
  function returnPlayer() {
    const target = session?.target;
    if (!target) return;
    setSession(
      sourcesRef.current.has(sourceKey(session.id, session.url))
        ? { ...session, target: null }
        : null,
    );
    if (activeWindow.current === target) activeWindow.current = null;
    target.close();
  }
  function stop(id: string, url: string) {
    if (session?.id !== id || session.url !== url) return;
    const target = session.target;
    setSession(null);
    if (activeWindow.current === target) activeWindow.current = null;
    target?.close();
  }
  const sourceVisible = session && sources.has(sourceKey(session.id, session.url));
  return (
    <FloatingPlayerContext.Provider
      value={{
        session,
        opening,
        error,
        registerSource,
        open,
        stop,
        returnPlayer,
        clearError: () => setError(null),
      }}
    >
      {children}
      {error && !sources.has(sourceKey(error.id, error.url)) && (
        <p role="alert" className="p-3 text-sm text-destructive">
          {error.message}
        </p>
      )}
      {session?.target &&
        createPortal(
          <main className="space-y-3 p-3">
            <Button size="sm" variant="outline" onClick={returnPlayer}>
              {sourceVisible ? t("Return player here") : t("Close player")}
            </Button>
            <EmbeddedPlayer embed={session.embed} floating />
          </main>,
          session.target.document.body,
        )}
    </FloatingPlayerContext.Provider>
  );
}

function EmbeddedPlayer({ embed, floating = false }: { embed: MediaEmbed; floating?: boolean }) {
  const { t } = useLanguage();
  return (
    <div className="space-y-2">
      <iframe
        title={`${embed.provider} ${t("Music player")}`}
        src={
          floating && embed.provider === "YouTube"
            ? `/player/youtube.html#${embed.videoId}`
            : embed.src
        }
        className={`block w-full rounded-lg ${embed.provider === "Spotify" ? "border-0" : "border"}`}
        style={{
          height: embed.provider === "Spotify" ? (embed.isCollection ? 352 : 80) : "auto",
          minHeight: embed.provider === "YouTube" ? 200 : undefined,
          aspectRatio: embed.provider === "YouTube" ? "16 / 9" : undefined,
        }}
        allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
        allowFullScreen
        referrerPolicy={embed.provider === "YouTube" ? "origin" : "no-referrer"}
      />
      <p className="text-xs text-muted-foreground">
        {embed.provider === "Spotify"
          ? t("Spotify may play previews. Sign in to Spotify for full playback where available.")
          : t("Playback availability is controlled by the provider.")}
      </p>
    </div>
  );
}

function MediaControlTooltip({ label, children }: { label: string; children: ReactElement }) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild>{children}</Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content
          sideOffset={6}
          className="z-50 max-w-[calc(100vw-1rem)] rounded-md border bg-popover px-3 py-1.5 text-xs text-popover-foreground shadow-md"
        >
          {label}
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}

export function MediaPlayer({ id, url }: { id: string; url: string }) {
  const { t } = useLanguage();
  const floating = useContext(FloatingPlayerContext);
  if (!floating) throw new Error("MediaPlayer requires FloatingPlayerProvider.");
  const { session, registerSource } = floating;
  const [loaded, setLoaded] = useState(false);
  useEffect(() => registerSource(id, url), [id, url, registerSource]);
  if (!url) return null;
  const embed = mediaEmbed(url);
  const provider = mediaProvider(url);
  const ownSession = session?.id === id && session.url === url ? session : null;
  const active = loaded || !!ownSession;
  const pip = ownSession?.target;
  const supported = typeof window !== "undefined" && !!window.documentPictureInPicture;
  const openLabel =
    provider === "YouTube"
      ? t("Open on YouTube")
      : provider === "Spotify"
        ? t("Open on Spotify")
        : t("Open music link");
  const playLabel = active ? t("Close player") : t("Play in app");
  return (
    <div className={`min-w-0 max-w-full space-y-2 ${active && !pip ? "w-full" : "w-fit"}`}>
      <Tooltip.Provider delayDuration={300}>
        <div className="flex flex-wrap gap-1">
          <MediaControlTooltip label={openLabel}>
            <Button type="button" size="icon-sm" variant="outline" asChild>
              <a href={url} target="_blank" rel="noopener noreferrer" aria-label={openLabel}>
                {provider === "YouTube" ? (
                  <img src="/youtube.svg" width={18} height={18} alt="" className="dark:invert" />
                ) : provider === "Spotify" ? (
                  <img src="/spotify.svg" width={18} height={18} alt="" className="dark:invert" />
                ) : (
                  <ExternalLink size={16} aria-hidden="true" />
                )}
              </a>
            </Button>
          </MediaControlTooltip>
          {embed && (
            <MediaControlTooltip label={playLabel}>
              <Button
                type="button"
                size="icon-sm"
                variant="outline"
                aria-label={playLabel}
                disabled={floating.opening}
                onClick={() => {
                  floating.clearError();
                  if (active) floating.stop(id, url);
                  setLoaded(!active);
                }}
              >
                {active ? <X size={16} /> : <Play size={16} />}
              </Button>
            </MediaControlTooltip>
          )}
          {active && embed && supported && !pip && (
            <MediaControlTooltip label={t("Floating player")}>
              <Button
                type="button"
                size="icon-sm"
                variant="outline"
                aria-label={t("Floating player")}
                disabled={floating.opening}
                onClick={() => void floating.open(id, url, embed)}
              >
                <PictureInPicture2 size={16} />
              </Button>
            </MediaControlTooltip>
          )}
          {pip && (
            <MediaControlTooltip label={t("Return player here")}>
              <Button
                type="button"
                size="icon-sm"
                variant="outline"
                aria-label={t("Return player here")}
                onClick={floating.returnPlayer}
              >
                <PictureInPicture size={16} />
              </Button>
            </MediaControlTooltip>
          )}
        </div>
      </Tooltip.Provider>
      {active && !pip && embed && <EmbeddedPlayer embed={embed} />}
      {active && (
        <p className="text-xs text-muted-foreground">
          {supported
            ? t("Opening or returning the floating player may restart playback.")
            : t("Picture-in-Picture is not supported in this browser.")}
        </p>
      )}
      {floating.error?.id === id && floating.error.url === url && (
        <p role="alert" className="text-sm text-destructive">
          {floating.error.message}
        </p>
      )}
    </div>
  );
}

export function PieceMedia({
  id,
  mediaUrl,
  mediaUrls,
}: {
  id: string;
  mediaUrl: string;
  mediaUrls?: string[];
}) {
  const { t } = useLanguage();
  const links = [mediaUrl, ...(mediaUrls ?? [])].filter(Boolean);
  if (!links.length) return null;
  return (
    <div className="flex flex-wrap items-start gap-x-3 gap-y-1">
      {links.map((url, index) => (
        <div
          key={`${index}:${url}`}
          className="flex min-w-0 max-w-full items-start gap-2 has-[iframe]:basis-full"
          role={links.length > 1 ? "group" : undefined}
          aria-label={
            links.length > 1 ? t("Music link {number}", { number: index + 1 }) : undefined
          }
        >
          {links.length > 1 && (
            <span
              aria-hidden="true"
              className="w-4 pt-1.5 text-center text-xs font-medium text-muted-foreground"
            >
              {index + 1}.
            </span>
          )}
          <MediaPlayer id={`${id}:${index}`} url={url} />
        </div>
      ))}
    </div>
  );
}
