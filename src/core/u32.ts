// Wrapping 32-bit helpers. JavaScript numbers are doubles, so every add or shift that can
// leave 32 bits goes through these (`>>> 0` makes the result an unsigned 32-bit integer).

/** Add with wraparound modulo 2^32. */
export const add32 = (a: number, b: number): number => (a + b) >>> 0;

/** Sum of any number of values modulo 2^32. */
export const sum32 = (...values: number[]): number => values.reduce(add32, 0);

/** Shift left within 32 bits. */
export const shl32 = (a: number, n: number): number => (a << n) >>> 0;

/** Clamp to an inclusive integer range; NaN becomes the lower bound. */
export function clampInt(n: number, lo: number, hi: number): number {
  const t = Math.trunc(n);
  if (Number.isNaN(t)) return lo;
  return Math.min(Math.max(t, lo), hi);
}
