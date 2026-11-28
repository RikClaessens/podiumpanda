import { useEffect, useRef, useState, type FormEvent } from "react";
import { Heart, MessageCircleHeart, Send } from "lucide-react";
import { useLanguage } from "../lib/language";
import { sendFeedback } from "../lib/api";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Textarea } from "./ui/textarea";
import { Popover, PopoverContent, PopoverTrigger } from "./ui/popover";

type Phase = "writing" | "flying" | "thanks";
const flightMs = 800;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
// Pages contain group and concert IDs; the panda only needs to know which kind of page it was.
const currentPage = () =>
  window.location.pathname.replace(
    /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi,
    ":id",
  );

export function FeedbackButton() {
  const { t, dynamic } = useLanguage();
  const [open, setOpen] = useState(false);
  const [phase, setPhase] = useState<Phase>("writing");
  const [message, setMessage] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [website, setWebsite] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [thankedName, setThankedName] = useState("");
  const anotherRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (phase === "thanks") anotherRef.current?.focus();
  }, [phase]);

  const reset = () => {
    setPhase("writing");
    setMessage("");
    setError(null);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!message.trim() || phase !== "writing") return;
    setError(null);
    setPhase("flying");
    try {
      await Promise.all([
        sendFeedback({ message, name, email, website, page: currentPage() }),
        wait(reducedMotion() ? 0 : flightMs),
      ]);
      setThankedName(name.trim());
      setMessage("");
      setPhase("thanks");
    } catch (failure) {
      setError(
        failure instanceof Error
          ? dynamic(failure.message)
          : t("Your feedback could not be sent. Please try again."),
      );
      setPhase("writing");
    }
  };

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next && phase === "thanks") reset();
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={t("Give feedback")}
          title={t("Give feedback")}
          className="feedback-trigger fixed right-4 bottom-4 z-40 grid size-11 place-items-center rounded-full border bg-card/90 text-muted-foreground shadow-md backdrop-blur transition-all hover:-translate-y-0.5 hover:text-coral-foreground hover:shadow-lg focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none data-[state=open]:text-coral-foreground print:hidden"
        >
          <MessageCircleHeart size={22} strokeWidth={2} aria-hidden="true" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        side="top"
        align="end"
        sideOffset={10}
        collisionPadding={12}
        className="w-[min(22rem,calc(100vw-1.5rem))] overflow-visible rounded-[1.5rem] border-2 border-coral/70 p-0 shadow-2xl shadow-coral/25"
      >
        <div className="coffee-gradient relative flex items-center gap-4 overflow-hidden rounded-t-[1.35rem] px-5 py-4">
          <div className="relative shrink-0">
            <img
              key={phase === "thanks" ? "thanks" : "idle"}
              src="/podiumpanda.svg"
              alt=""
              width={56}
              height={56}
              className={`size-14 rounded-full bg-cream p-1 shadow-md ${phase === "thanks" ? "success-pop" : ""}`}
            />
            {phase === "thanks" && (
              <>
                <Heart
                  size={16}
                  className="loading-note absolute -top-2 -left-1 fill-coral text-coral"
                  aria-hidden="true"
                />
                <Heart
                  size={12}
                  className="loading-note loading-note-right absolute -top-1 right-0 fill-coral text-coral"
                  aria-hidden="true"
                />
              </>
            )}
          </div>
          <p className="text-sm leading-snug font-medium text-foreground/85" aria-live="polite">
            {phase === "thanks"
              ? thankedName
                ? t("Thank you, {name}! The panda is reading your note with a big smile.", {
                    name: thankedName,
                  })
                : t("Thank you! The panda is reading your note with a big smile.")
              : t("Have a tip on how the panda can help you better? He'd love to hear from you!")}
          </p>
        </div>
        {phase === "thanks" ? (
          <div className="feedback-thanks space-y-3 p-4 text-center">
            <p className="text-sm text-muted-foreground">
              {t("Your message is on its way to the panda's inbox.")}
            </p>
            <Button ref={anotherRef} type="button" variant="outline" size="sm" onClick={reset}>
              {t("Send another tip")}
            </Button>
          </div>
        ) : (
          <form
            onSubmit={submit}
            className={`space-y-3 p-4 ${phase === "flying" ? "feedback-fly" : "feedback-land"}`}
            aria-busy={phase === "flying"}
          >
            <label className="block space-y-1">
              <span className="text-sm font-medium">{t("Your tip")}</span>
              <Textarea
                required
                maxLength={5000}
                rows={4}
                value={message}
                onChange={(event) => setMessage(event.target.value)}
                placeholder={t("I'd love it if the panda could…")}
                className="max-h-48 min-h-24"
              />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-muted-foreground">
                  {t("Name (optional)")}
                </span>
                <Input
                  autoComplete="name"
                  maxLength={100}
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-muted-foreground">
                  {t("Email (optional)")}
                </span>
                <Input
                  type="email"
                  autoComplete="email"
                  maxLength={254}
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                />
              </label>
            </div>
            <input
              type="text"
              name="website"
              tabIndex={-1}
              autoComplete="off"
              aria-hidden="true"
              className="sr-only"
              value={website}
              onChange={(event) => setWebsite(event.target.value)}
            />
            <p className="text-xs text-muted-foreground">
              {t("Leave your email if you'd like the panda to write back.")}
            </p>
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
            <Button
              type="submit"
              className="w-full gap-2"
              disabled={!message.trim() || phase === "flying"}
            >
              <Send size={16} aria-hidden="true" className="feedback-send-icon" />
              {t("Send to the panda")}
            </Button>
          </form>
        )}
      </PopoverContent>
    </Popover>
  );
}
