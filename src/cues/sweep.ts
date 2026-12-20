// Geometry of the sweep bar (SPEC 5.7): a bar across the cue span with a tick at each beep and a line at the
// final cue. Pure, so it is tested without a browser.

import type { Cue } from '../core/scheduler';

/** The bar also shows this much time before the first cue, so the approach is visible. */
export const SWEEP_LEAD_MS = 1000;

export interface Sweep {
  /** 0..1 position of each cue along the bar. The last one is the final cue (1). */
  ticks: number[];
  /** 0..1 fill. */
  progress: number;
  /** Time to the final cue of this group, ms. */
  toFinal: number;
}

/**
 * The bar for the next final cue that has not passed (or the last one when all have). `cues` is earliest
 * first and `span` is the cue span (first to final cue). Cues of an overlapping group inside the window show
 * as ticks too. Null when there are no cues.
 */
export function sweepAt(cues: readonly Cue[], timerMs: number, span: number): Sweep | null {
  const finals = cues.map((c, i) => (c.final ? i : -1)).filter((i) => i >= 0);
  if (finals.length === 0) return null;
  let endIdx = finals[finals.length - 1]!;
  for (const i of finals) { if (cues[i]!.atMs >= timerMs) { endIdx = i; break; } }
  const end = cues[endIdx]!;
  const group = cues.filter((c) => c.atMs >= end.atMs - span && c.atMs <= end.atMs);
  const from = end.atMs - span - SWEEP_LEAD_MS;
  const width = end.atMs - from;
  const ticks = group.map((c) => (c.atMs - from) / width);
  const progress = Math.min(1, Math.max(0, (timerMs - from) / width));
  return { ticks, progress, toFinal: end.atMs - timerMs };
}
