import { useEffect, useState } from "react";
import { useLanguage } from "../lib/language";
import { useAccount } from "../lib/account";
import {
  CLICK_SOUND_STORAGE_KEY,
  DEFAULT_CLICK_SOUND,
  clickSounds,
  isClickSound,
  previewClick,
  type ClickSound,
} from "../lib/click-audio";
import { Picker } from "./picker";

function savedSound(): ClickSound {
  try {
    const saved = window.localStorage.getItem(CLICK_SOUND_STORAGE_KEY);
    if (isClickSound(saved)) return saved;
  } catch (error) {
    console.warn("Could not read the click sound preference.", error);
  }
  return DEFAULT_CLICK_SOUND;
}

export function useClickSound() {
  const account = useAccount();
  const [sound, setSound] = useState<ClickSound>(savedSound);
  const [saveFailed, setSaveFailed] = useState(false);
  useEffect(() => {
    const onSetting = (event: Event) => {
      const { key, value } =
        (event as CustomEvent<{ key?: string; value?: string | null }>).detail ?? {};
      if (key === CLICK_SOUND_STORAGE_KEY) setSound(isClickSound(value) ? value : savedSound());
    };
    window.addEventListener("podiumpanda-setting", onSetting);
    return () => window.removeEventListener("podiumpanda-setting", onSetting);
  }, []);
  function change(next: ClickSound) {
    setSound(next);
    if (account.authenticated) {
      void account.saveSetting(CLICK_SOUND_STORAGE_KEY, next).then(
        () => setSaveFailed(false),
        (error: unknown) => {
          console.warn("Could not save the account click sound.", error);
          setSaveFailed(true);
        },
      );
      return;
    }
    try {
      window.localStorage.setItem(CLICK_SOUND_STORAGE_KEY, next);
      setSaveFailed(false);
    } catch (error) {
      console.warn("Could not save the click sound preference.", error);
      setSaveFailed(true);
    }
  }
  return { sound, change, saveFailed };
}

export function ClickSoundPicker({
  sound,
  onChange,
  saveFailed,
  className,
}: {
  sound: ClickSound;
  onChange: (sound: ClickSound) => void;
  saveFailed?: boolean;
  className?: string;
}) {
  const { t } = useLanguage();
  const account = useAccount();
  return (
    <div className={`field ${className ?? ""}`}>
      <label htmlFor="click-sound">{t("Click sound")}</label>
      <Picker
        id="click-sound"
        value={sound}
        className="w-full"
        onValueChange={(value) => {
          if (!isClickSound(value)) return;
          onChange(value);
          previewClick(value);
        }}
        options={clickSounds.map((item) => ({ value: item.id, label: t(item.label) }))}
      />
      {saveFailed && (
        <p role="alert" className="text-xs text-destructive">
          {t(
            account.authenticated
              ? "Your sound choice could not be saved to your account."
              : "Your sound choice could not be saved on this device.",
          )}
        </p>
      )}
    </div>
  );
}
