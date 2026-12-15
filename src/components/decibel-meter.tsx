import { useEffect, useState, type FormEvent } from "react";
import { useAccount } from "../lib/account";
import {
  CALIBRATION_STORAGE_KEY,
  calibrationOffset,
  isNearFullScale,
  levelPercent,
  MAX_SPL,
  measureDecibels,
  MIN_SPL,
} from "../lib/decibel-meter";
import { useLanguage } from "../lib/language";
import { useMicrophone } from "../lib/microphone";
import { appendSoundReading, holdDuringSilence } from "../lib/sound-history";
import { AppPage } from "./app-page";
import { MicrophoneButton, MicrophoneNotice } from "./microphone-controls";
import { SoundHistory } from "./sound-history";
import { Button } from "./ui/button";
import { Input } from "./ui/input";

export function DecibelMeter() {
  const { locale, t } = useLanguage();
  const account = useAccount();
  const [initial] = useState(() => {
    try {
      const saved = window.localStorage.getItem(CALIBRATION_STORAGE_KEY);
      if (saved === null) return { offset: null, error: "" };
      const offset = Number(saved);
      if (saved.trim() === "" || !Number.isFinite(offset)) {
        throw new Error("Invalid saved calibration offset.");
      }
      return { offset, error: "" };
    } catch (error) {
      console.warn("Could not read the sound level calibration.", error);
      return {
        offset: null,
        error: "Could not read the saved calibration. Please calibrate again.",
      };
    }
  });
  const [offset, setOffset] = useState(initial.offset);
  const [calibrationError, setCalibrationError] = useState(initial.error);
  const [reference, setReference] = useState("");
  const [liveLevel, setLiveLevel] = useState<number | null>(null);
  const [nearFullScale, setNearFullScale] = useState(false);
  const [history, setHistory] = useState<number[]>([]);
  useEffect(() => {
    const onSetting = (event: Event) => {
      const { key, value } =
        (event as CustomEvent<{ key?: string; value?: string | null }>).detail ?? {};
      if (key !== CALIBRATION_STORAGE_KEY) return;
      if (value === null || value === undefined) {
        setOffset(initial.offset);
        setCalibrationError(initial.error);
        return;
      }
      const next = Number(value);
      if (Number.isFinite(next)) {
        setOffset(next);
        setCalibrationError("");
      }
    };
    window.addEventListener("podiumpanda-setting", onSetting);
    return () => window.removeEventListener("podiumpanda-setting", onSetting);
  }, [initial.error, initial.offset]);
  const { status, hasMicAccess, error, start, stop } = useMicrophone(() => {
    setHistory([]);
    setLiveLevel(null);
    setNearFullScale(false);
  });
  const latest = history.at(-1);
  const spl = offset === null || latest === undefined || nearFullScale ? null : latest + offset;
  const points =
    offset === null
      ? ""
      : history
          .map((value, index) => `${index * 2},${100 - levelPercent(value + offset)}`)
          .join(" ");

  function startMeter() {
    const update = holdDuringSilence((value) => {
      if (value === null) setHistory([]);
      else setHistory((previous) => appendSoundReading(previous, value));
    });
    void start((samples) => {
      const overloaded = isNearFullScale(samples);
      const level = overloaded ? null : measureDecibels(samples);
      setNearFullScale(overloaded);
      setLiveLevel(level);
      update(level, performance.now());
    });
  }

  function calibrate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (liveLevel === null) {
      setCalibrationError("A steady, unclipped sound is needed to calibrate.");
      return;
    }
    const next = calibrationOffset(Number(reference), liveLevel);
    if (next === null) {
      setCalibrationError("Enter a reference level between 30 and 120 dB SPL.");
      return;
    }
    setOffset(next);
    setHistory([liveLevel]);
    setCalibrationError("");
    if (account.authenticated) {
      void account.saveSetting(CALIBRATION_STORAGE_KEY, String(next)).catch((error: unknown) => {
        console.warn("Could not save the account sound level calibration.", error);
        setCalibrationError("Calibration could not be saved to your account.");
      });
      return;
    }
    try {
      window.localStorage.setItem(CALIBRATION_STORAGE_KEY, String(next));
    } catch (error) {
      console.warn("Could not save the sound level calibration.", error);
      setCalibrationError(
        "Calibration could not be saved. It will last until you leave this page.",
      );
    }
  }

  const displayLevel =
    spl === null
      ? "—"
      : spl < MIN_SPL
        ? `<${MIN_SPL}`
        : spl > MAX_SPL
          ? `>${MAX_SPL}`
          : spl.toLocaleString(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });

  return (
    <AppPage app="/apps/decibel-meter" listening={status === "listening"}>
      <section className="relative">
        <div className="relative z-10">
          <MicrophoneButton status={status} onClick={status === "listening" ? stop : startMeter} />
        </div>

        <div className="relative z-10 mt-7 text-center">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-muted-foreground">
            {t("Microphone level")}
          </p>
          <div className="mt-1 flex min-h-32 items-center justify-center gap-2 font-heading font-bold leading-none tabular-nums text-primary">
            <span className="self-center text-[clamp(3.5rem,15vw,7.5rem)]">
              {spl === null ? (
                <span className="text-primary/30">{displayLevel}</span>
              ) : (
                displayLevel
              )}
            </span>
            <span className="whitespace-nowrap text-xl text-muted-foreground sm:text-3xl">
              dB SPL
            </span>
          </div>
          <p className="min-h-7 text-sm font-bold text-muted-foreground">
            {nearFullScale
              ? t("Microphone overloaded. This level cannot be measured reliably.")
              : offset === null
                ? t("Calibrate to show a sound level.")
                : spl !== null
                  ? t("Estimated sound pressure level")
                  : status === "listening"
                    ? t("Listening for sound…")
                    : t("Ready when you are")}
          </p>
        </div>

        <div className="relative z-10 mx-auto mt-7 max-w-xl">
          <div className="mb-2 flex justify-between text-xs font-semibold text-muted-foreground">
            <span>{MIN_SPL}</span>
            <span>{(MIN_SPL + MAX_SPL) / 2}</span>
            <span>{MAX_SPL} dB SPL</span>
          </div>
          <div className="relative h-5 rounded-full bg-linear-to-r from-emerald-300 via-yellow to-coral">
            <div className="absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 bg-primary/40" />
            {spl !== null && (
              <div
                className="tuner-marker absolute top-1/2 size-6 rounded-full border-4 border-card bg-primary shadow-md"
                style={{ left: `${levelPercent(spl)}%` }}
              />
            )}
          </div>
          <SoundHistory points={points} label={t("Microphone level over time")} />
        </div>

        <form
          onSubmit={calibrate}
          className="relative z-10 mx-auto mt-6 max-w-xl space-y-3 rounded-2xl border bg-card/80 p-4 sm:p-5"
        >
          <h2 className="font-semibold">{t("Calibration")}</h2>
          <p className="text-sm leading-relaxed text-muted-foreground">
            {t(
              "Start listening and place a trusted sound level meter next to your microphone. While both hear the same steady sound, enter its unweighted (Z or flat) reading. Recalibrate if you change your microphone or its gain.",
            )}
          </p>
          <label htmlFor="meter-reference-level" className="block text-sm font-semibold">
            {t("Reference level (dB SPL)")}
          </label>
          <div className="flex flex-wrap gap-2">
            <Input
              id="meter-reference-level"
              type="number"
              required
              min={MIN_SPL}
              max={MAX_SPL}
              step="any"
              className="w-28"
              value={reference}
              onChange={(event) => setReference(event.currentTarget.value)}
            />
            <Button type="submit" disabled={liveLevel === null}>
              {t(offset === null ? "Calibrate" : "Recalibrate")}
            </Button>
          </div>
          {calibrationError && (
            <p role="alert" className="text-sm text-destructive">
              {t(calibrationError)}
            </p>
          )}
        </form>

        <MicrophoneNotice
          hint={hasMicAccess ? "" : "The panda needs your microphone to measure sound levels."}
          error={error}
        />
      </section>
    </AppPage>
  );
}
