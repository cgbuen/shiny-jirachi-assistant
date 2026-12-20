// Practice statistics (SPEC 5.8). Each press is compared with the final cue's target time.
// error = press time minus target time, so a late press is positive.

export const DEFAULT_PRESSES = 10;
export const PRESS_RANGE = { min: 3, max: 50 } as const;

export const pressError = (pressMs: number, targetMs: number): number => pressMs - targetMs;

export interface PressStats {
  n: number;
  meanMs: number;
  /** Sample standard deviation (n - 1), or null for a single press. */
  sdMs: number | null;
}

export function pressStats(errors: readonly number[]): PressStats | null {
  const n = errors.length;
  if (n === 0) return null;
  const mean = errors.reduce((a, b) => a + b, 0) / n;
  if (n === 1) return { n, meanMs: mean, sdMs: null };
  const ss = errors.reduce((a, e) => a + (e - mean) ** 2, 0);
  return { n, meanMs: mean, sdMs: Math.sqrt(ss / (n - 1)) };
}

export interface BiasSuggestion { ms: number; frames: number }

/**
 * The bias that cancels the mean error. Someone who presses late (positive mean) should have the cue come
 * earlier, so the bias is negative. Someone who presses early gets a positive bias: the cue is delayed.
 * Frames are `ms / (1000 / fps)`, and the Offset adds the bias in frames (`flowplan.offsetMs`).
 */
export function suggestBias(meanMs: number, fps: number): BiasSuggestion {
  const ms = -meanMs;
  return { ms, frames: (ms * fps) / 1000 };
}

/** Bias is stored to two decimals of a frame (0.17 ms), far finer than a person can press. */
export const roundBias = (frames: number): number => Math.round(frames * 100) / 100;
