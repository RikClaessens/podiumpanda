import { useEffect, useRef, useState } from "react";
import { Minus, Plus } from "lucide-react";
import { useLanguage } from "../lib/language";
import { useAccount } from "../lib/account";
import { useMicrophone } from "../lib/microphone";
import { appendSoundReading, holdDuringSilence } from "../lib/sound-history";
import {
  DEFAULT_REFERENCE_HZ,
  detectPitch,
  instruments,
  INSTRUMENT_STORAGE_KEY,
  isInstrumentId,
  MAX_REFERENCE_HZ,
  MIN_REFERENCE_HZ,
  parseReferenceHz,
  pitchReading,
  REFERENCE_STORAGE_KEY,
  type InstrumentId,
} from "../lib/tuner";
import { AppPage } from "./app-page";
import { MicrophoneButton, MicrophoneNotice } from "./microphone-controls";
import { Picker } from "./picker";
import { SoundHistory } from "./sound-history";
import { Button } from "./ui/button";

export function Tuner() {
  const { t } = useLanguage();
  const account = useAccount();
  const [initial] = useState(() => {
    try {
      const saved = window.localStorage.getItem(INSTRUMENT_STORAGE_KEY);
      return {
        instrument: isInstrumentId(saved) ? saved : "concert",
        referenceHz: parseReferenceHz(window.localStorage.getItem(REFERENCE_STORAGE_KEY)),
        storageError: false,
      } as const;
    } catch (error) {
      console.warn("Could not read the tuner preferences.", error);
      return {
        instrument: "concert",
        referenceHz: DEFAULT_REFERENCE_HZ,
        storageError: true,
      } as const;
    }
  });
  const [instrument, setInstrument] = useState<InstrumentId>(initial.instrument);
  const [referenceHz, setReferenceHz] = useState(initial.referenceHz);
  const referenceRef = useRef(referenceHz);
  const [storageError, setStorageError] = useState(initial.storageError);
  const [frequency, setFrequency] = useState<number | null>(null);
  const [history, setHistory] = useState<number[]>([]);
  const { status, hasMicAccess, error, start, stop } = useMicrophone(() => {
    setFrequency(null);
    setHistory([]);
  });

  useEffect(() => {
    const onSetting = (event: Event) => {
      const { key, value } =
        (event as CustomEvent<{ key?: string; value?: string | null }>).detail ?? {};
      if (key === INSTRUMENT_STORAGE_KEY) {
        const next = value === null ? window.localStorage.getItem(key) : (value ?? null);
        if (!isInstrumentId(next)) return;
        setInstrument(next);
        setHistory([]);
      } else if (key === REFERENCE_STORAGE_KEY) {
        const next = parseReferenceHz(value ?? window.localStorage.getItem(key));
        referenceRef.current = next;
        setReferenceHz(next);
        setHistory([]);
      }
    };
    window.addEventListener("podiumpanda-setting", onSetting);
    return () => window.removeEventListener("podiumpanda-setting", onSetting);
  }, []);

  function savePreference(key: string, value: string) {
    if (account.authenticated) {
      void account.saveSetting(key, value).then(
        () => setStorageError(false),
        (saveError: unknown) => {
          console.warn("Could not save the account tuner preference.", saveError);
          setStorageError(true);
        },
      );
      return;
    }
    try {
      window.localStorage.setItem(key, value);
      setStorageError(false);
    } catch (saveError) {
      console.warn("Could not save the tuner preference.", saveError);
      setStorageError(true);
    }
  }

  function changeReference(next: number) {
    const clamped = Math.min(MAX_REFERENCE_HZ, Math.max(MIN_REFERENCE_HZ, next));
    referenceRef.current = clamped;
    setReferenceHz(clamped);
    setHistory([]);
    savePreference(REFERENCE_STORAGE_KEY, String(clamped));
  }

  function startTuning() {
    let previousNote = "";
    const update = holdDuringSilence((detected) => {
      setFrequency(detected);
      if (detected === null) {
        previousNote = "";
        setHistory([]);
        return;
      }
      const reading = pitchReading(detected, "concert", referenceRef.current);
      const note = `${reading.note}${reading.octave}`;
      const sameNote = note === previousNote;
      setHistory((previous) => appendSoundReading(sameNote ? previous : [], reading.cents));
      previousNote = note;
    });
    void start((samples, sampleRate) =>
      update(detectPitch(samples, sampleRate), performance.now()),
    );
  }

  const reading = frequency === null ? null : pitchReading(frequency, instrument, referenceHz);
  const inTune = reading !== null && Math.abs(reading.cents) <= 5;
  const points = history.map((cents, index) => `${index * 2},${50 - cents * 0.8}`).join(" ");

  return (
    <AppPage app="/apps/tuner" listening={status === "listening"}>
      <section className="relative">
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-3">
          <MicrophoneButton status={status} onClick={status === "listening" ? stop : startTuning} />
          <div className="flex items-center gap-1 rounded-full border bg-card/70 p-1">
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="rounded-full"
              aria-label={t("Lower reference pitch")}
              disabled={referenceHz <= MIN_REFERENCE_HZ}
              onClick={() => changeReference(referenceHz - 1)}
            >
              <Minus />
            </Button>
            <output
              aria-live="polite"
              aria-label={t("Reference pitch")}
              className="min-w-24 text-center text-xs font-semibold tabular-nums text-muted-foreground"
            >
              A4 = {referenceHz} Hz
            </output>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="rounded-full"
              aria-label={t("Raise reference pitch")}
              disabled={referenceHz >= MAX_REFERENCE_HZ}
              onClick={() => changeReference(referenceHz + 1)}
            >
              <Plus />
            </Button>
          </div>
        </div>

        <div className="relative z-10 mt-7 text-center">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-muted-foreground">
            {t("Written note")}
          </p>
          <div className="tuner-note mt-1 flex min-h-32 items-center justify-center font-heading font-bold leading-none text-primary">
            {reading ? (
              <>
                <span>{reading.note}</span>
                <span className="mt-10 text-3xl text-muted-foreground">{reading.octave}</span>
              </>
            ) : (
              <span className="text-primary/30">—</span>
            )}
          </div>
          <p
            className={`min-h-7 text-sm font-bold ${inTune ? "text-emerald-700 dark:text-emerald-300" : "text-muted-foreground"}`}
          >
            {reading
              ? inTune
                ? t("Pitch perfect!")
                : reading.cents < 0
                  ? t("A little flat")
                  : t("A little sharp")
              : status === "listening"
                ? t("Listening for your note…")
                : t("Ready when you are")}
          </p>
          <p className="mt-1 text-sm tabular-nums text-muted-foreground">
            {reading
              ? `${reading.frequency.toFixed(1)} Hz · ${reading.cents > 0 ? "+" : ""}${reading.cents} ${t("cents")}`
              : "— Hz · — " + t("cents")}
          </p>
        </div>

        <div className="relative z-10 mx-auto mt-7 max-w-xl">
          <div className="mb-2 flex justify-between text-xs font-semibold text-muted-foreground">
            <span>{t("Flat")} −50</span>
            <span>0</span>
            <span>+50 {t("Sharp")}</span>
          </div>
          <div className="tuner-meter relative h-5 rounded-full">
            <div className="absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 bg-primary/40" />
            {reading && (
              <div
                className="tuner-marker absolute top-1/2 size-6 rounded-full border-4 border-card bg-primary shadow-md"
                style={{ left: `${50 + reading.cents}%` }}
              />
            )}
          </div>
          <SoundHistory points={points} label={t("Your pitch over time")} />
        </div>

        <div className="relative z-10 mt-6 rounded-2xl border bg-card/80 p-4 sm:p-5">
          <label htmlFor="tuner-instrument" className="mb-2 block font-semibold">
            {t("Your instrument")}
          </label>
          <Picker
            id="tuner-instrument"
            value={instrument}
            className="w-full"
            contentPosition="popper"
            contentClassName="max-h-[min(18rem,var(--radix-select-content-available-height))]"
            onValueChange={(value) => {
              if (!isInstrumentId(value)) return;
              setInstrument(value);
              savePreference(INSTRUMENT_STORAGE_KEY, value);
            }}
            options={instruments.map((item) => ({ value: item.id, label: t(item.label) }))}
          />
          <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
            {t("Notes match your written part. Sounding frequency stays the same.")}
          </p>
          {storageError && (
            <p role="alert" className="mt-2 text-xs text-destructive">
              {t(
                account.authenticated
                  ? "Your tuner settings could not be saved to your account."
                  : "Your tuner settings could not be saved on this device.",
              )}
            </p>
          )}
        </div>

        <MicrophoneNotice
          hint={
            hasMicAccess
              ? ""
              : "The panda needs your microphone to check if you're pitch perfect. Play one sustained note and let those panda ears work!"
          }
          error={error}
        />
      </section>
    </AppPage>
  );
}
