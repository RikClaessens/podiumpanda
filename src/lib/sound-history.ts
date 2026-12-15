const SILENCE_HOLD_MS = 3000;
const HISTORY_LENGTH = 50;

export function holdDuringSilence(onReading: (value: number | null) => void) {
  let lastHeard: number | null = null;
  return (value: number | null, now: number) => {
    if (value !== null) {
      lastHeard = now;
      onReading(value);
    } else if (lastHeard !== null && now - lastHeard >= SILENCE_HOLD_MS) {
      lastHeard = null;
      onReading(null);
    }
  };
}

export function appendSoundReading(history: number[], value: number) {
  return [...history, value].slice(-HISTORY_LENGTH);
}
