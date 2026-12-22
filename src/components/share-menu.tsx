import { useState, type ReactNode } from "react";
import { Check, Eye, Share2, Users } from "lucide-react";
import { shareGroupView, shareHelp, shareRunSheet } from "../lib/api";
import { groupSharingLink, groupViewSharingLink, sharingLink } from "../lib/local";
import { useLanguage } from "../lib/language";
import { Button } from "./ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "./ui/popover";

type LinkKind = "edit" | "view" | "help";

export function ShareMenu({
  concertId,
  groupId,
  editorKey,
}: ({ concertId: string; groupId?: string } | { concertId?: never; groupId: string }) & {
  editorKey: string;
}) {
  const { t, dynamic } = useLanguage();
  const [copied, setCopied] = useState<LinkKind | null>(null);
  const [pending, setPending] = useState<LinkKind | null>(null);
  const [message, setMessage] = useState("");

  async function copy(kind: LinkKind) {
    setPending(kind);
    setMessage("");
    let link = "";
    try {
      if (kind === "edit") {
        if (groupId) link = groupSharingLink(groupId, editorKey);
        else if (concertId) link = sharingLink(concertId, editorKey);
        else throw new Error("A group or concert is required for sharing.");
      } else if (kind === "help" && concertId) {
        link = `${window.location.origin}/help/${concertId}#key=${(await shareHelp(concertId, editorKey)).key}`;
      } else if (concertId) {
        link = `${window.location.origin}/run-sheet/${concertId}#key=${(await shareRunSheet(concertId, editorKey)).key}`;
      } else if (groupId) {
        link = groupViewSharingLink(groupId, (await shareGroupView(groupId, editorKey)).key);
      } else {
        throw new Error("A group or concert is required for sharing.");
      }
      await navigator.clipboard.writeText(link);
      setCopied(kind);
      setTimeout(() => setCopied((current) => (current === kind ? null : current)), 2500);
    } catch (error) {
      setMessage(
        link
          ? `${t("Could not copy automatically. Your sharing link:")} ${link}`
          : error instanceof Error
            ? dynamic(error.message)
            : t("Could not create the view-only link."),
      );
    } finally {
      setPending(null);
    }
  }

  function option(kind: LinkKind, icon: ReactNode, label: string, description: string) {
    return (
      <Button
        type="button"
        variant="outline"
        disabled={pending !== null}
        onClick={() => copy(kind)}
        className="h-auto w-full items-start justify-start gap-3 px-3 py-2.5 text-left whitespace-normal"
      >
        <span className="mt-0.5 shrink-0">
          {copied === kind ? <Check size={16} className="success-pop" /> : icon}
        </span>
        <span className="grid gap-0.5">
          <span className="font-semibold">{copied === kind ? t("Copied") : label}</span>
          <span className="text-xs font-normal text-muted-foreground">{description}</span>
        </span>
      </Button>
    );
  }

  return (
    <Popover onOpenChange={(open) => !open && setMessage("")}>
      <PopoverTrigger asChild>
        <Button variant="outline">
          <Share2 size={16} />
          {t("Share")}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="grid w-80 max-w-[calc(100vw-2rem)] gap-2 p-3">
        <p className="px-1 text-sm font-semibold">
          {groupId ? t("Share group") : t("Share concert")}
        </p>
        {option(
          "edit",
          <Users size={16} />,
          t("Copy edit link"),
          groupId
            ? t("Full access: anyone with this link can view and edit everything in this group.")
            : t("Full access: anyone with this link can view and edit this concert."),
        )}
        {concertId &&
          option(
            "help",
            <Users size={16} />,
            t("Copy helping hands link"),
            t("Anyone with this link can see and change volunteer sign-ups."),
          )}
        {option(
          "view",
          <Eye size={16} />,
          t("Copy view-only link"),
          groupId && !concertId
            ? t("Anyone with this link can view this group and its concerts, but cannot edit them.")
            : t(
                "Anyone with this link can see the run sheet, setlist, floorplans and player assignments.",
              ),
        )}
        {message && (
          <output className="px-1 text-xs break-all select-all text-destructive">{message}</output>
        )}
      </PopoverContent>
    </Popover>
  );
}
