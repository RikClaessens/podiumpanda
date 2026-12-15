import { Mic, MicOff, Sparkles } from "lucide-react";
import { useLanguage } from "../lib/language";
import { Button } from "./ui/button";

export function MicrophoneButton({
  status,
  onClick,
}: {
  status: "idle" | "requesting" | "listening";
  onClick: () => void;
}) {
  const { t } = useLanguage();
  const label =
    status === "requesting"
      ? t("Waiting for microphone…")
      : status === "listening"
        ? t("Stop listening")
        : t("Let the panda listen");

  return (
    <Button
      size="icon-lg"
      className={`size-12 rounded-full shadow-md ${status === "listening" ? "bg-coral text-white hover:bg-coral/85 focus-visible:ring-coral/40" : ""}`}
      aria-label={label}
      title={label}
      disabled={status === "requesting"}
      onClick={onClick}
    >
      {status === "listening" ? (
        <MicOff className="size-5" aria-hidden="true" />
      ) : (
        <Mic className="size-5" aria-hidden="true" />
      )}
    </Button>
  );
}

export function MicrophoneNotice({ hint, error }: { hint: string; error: string }) {
  const { t } = useLanguage();
  return (
    <div className="relative z-10 mt-6 flex flex-col items-center text-center">
      {hint && <p className="max-w-md text-sm leading-relaxed text-muted-foreground">{t(hint)}</p>}
      <p className="mt-2 flex items-center gap-1 text-xs text-muted-foreground">
        <Sparkles size={14} aria-hidden="true" />
        {t("Your audio stays on this device.")}
      </p>
      {error && (
        <p role="alert" className="mt-3 text-sm text-destructive">
          {t(error)}
        </p>
      )}
    </div>
  );
}
