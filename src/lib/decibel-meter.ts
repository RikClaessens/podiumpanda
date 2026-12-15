const SOUND_FLOOR_DBFS = -60;
export const MIN_SPL = 30;
export const MAX_SPL = 120;
export const CALIBRATION_STORAGE_KEY = "podiumpanda.decibel-meter.offset";

export function measureDecibels(samples: Float32Array): number | null {
  if (samples.length === 0) return null;

  // Remove DC offset so a constant microphone bias is not measured as sound.
  let sum = 0;
  for (const sample of samples) sum += sample;
  const mean = sum / samples.length;
  let energy = 0;
  for (const sample of samples) energy += (sample - mean) ** 2;

  // 10 log10(mean square) equals 20 log10(RMS) relative to full-scale amplitude 1.
  const decibels = 10 * Math.log10(energy / samples.length);
  return decibels >= SOUND_FLOOR_DBFS ? decibels : null;
}

export function isNearFullScale(samples: Float32Array) {
  return samples.some((sample) => Math.abs(sample) >= 0.999);
}

export function calibrationOffset(reference: number, measured: number) {
  return Number.isFinite(measured) && reference >= MIN_SPL && reference <= MAX_SPL
    ? reference - measured
    : null;
}

export function levelPercent(spl: number) {
  return Math.min(100, Math.max(0, ((spl - MIN_SPL) / (MAX_SPL - MIN_SPL)) * 100));
}
