import { describe, expect, it, vi } from "vitest";
import { calibrationOffset, isNearFullScale, levelPercent, measureDecibels } from "./decibel-meter";
import { appendSoundReading, holdDuringSilence } from "./sound-history";

function sine(amplitude: number, dcOffset = 0) {
  return Float32Array.from(
    { length: 4800 },
    (_, i) => dcOffset + amplitude * Math.sin((2 * Math.PI * 1000 * i) / 48000),
  );
}

describe("decibel meter", () => {
  it("measures RMS against full-scale amplitude, regardless of DC offset", () => {
    expect(measureDecibels(sine(1))).toBeCloseTo(-3.0103, 4);
    expect(measureDecibels(sine(0.5, 0.2))).toBeCloseTo(-9.0309, 4);
    expect(measureDecibels(sine(0.1))).toBeCloseTo(-23.0103, 4);
  });

  it("gates silence and signals below −60 dBFS without returning a fake reading", () => {
    expect(measureDecibels(new Float32Array(8192))).toBeNull();
    expect(measureDecibels(new Float32Array(8192).fill(0.25))).toBeNull();
    expect(measureDecibels(sine(0.0014))).toBeNull();
    expect(measureDecibels(sine(0.0015))).toBeCloseTo(-59.4885, 4);
  });

  it("maps a reference to SPL while preserving measured level differences", () => {
    const reference = measureDecibels(sine(0.5))!;
    const halfAmplitude = measureDecibels(sine(0.25))!;
    const offset = calibrationOffset(80, reference)!;

    expect(reference + offset).toBeCloseTo(80);
    expect(halfAmplitude + offset).toBeCloseTo(73.9794, 4);
    expect(calibrationOffset(29, reference)).toBeNull();
    expect(calibrationOffset(121, reference)).toBeNull();
    expect(calibrationOffset(80, -Infinity)).toBeNull();
  });

  it("maps SPL to the graph scale and flags peaks independently of RMS", () => {
    expect([25, 30, 75, 120, 130].map(levelPercent)).toEqual([0, 0, 50, 100, 100]);
    expect(isNearFullScale(sine(0.99))).toBe(false);
    expect(isNearFullScale(Float32Array.of(0, -1, 0))).toBe(true);
  });

  it("freezes through short pauses, then clears once after three seconds", () => {
    const reading = vi.fn();
    const update = holdDuringSilence(reading);

    update(null, 0);
    update(-12, 100);
    update(null, 3099);
    expect(reading.mock.calls).toEqual([[-12]]);

    update(-18, 3100);
    update(null, 6099);
    expect(reading.mock.calls).toEqual([[-12], [-18]]);
    update(null, 6100);
    update(null, 6200);
    expect(reading.mock.calls).toEqual([[-12], [-18], [null]]);
  });

  it("keeps the most recent fifty graph points in order", () => {
    const levels = Array.from({ length: 55 }, (_, i) => -i);
    expect(levels.reduce<number[]>(appendSoundReading, [])).toEqual(levels.slice(5));
  });
});
