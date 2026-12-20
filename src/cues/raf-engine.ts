// The frame loop for visual cues (SPEC 5.7). A cue is shown on the display frame whose time is nearest the
// cue's target time, so the scheduling error is at most half a display frame. The selection is a pure
// function; `startCueLoop` wires it to requestAnimationFrame (injectable for tests).

import type { Cue } from '../core/scheduler';

export type FlashKind = 'none' | 'cue' | 'final';

/** Fallback frame period before two frames have been seen: 60 Hz. */
export const DEFAULT_PERIOD_MS = 1000 / 60;
const PERIOD_RANGE = { min: 4, max: 100 } as const;

/** Index of the frame time nearest `target`; the earlier frame wins a tie. Offline version, for tests. */
export function nearestFrame(target: number, frames: readonly number[]): number {
  let best = 0;
  for (let i = 1; i < frames.length; i++) {
    if (Math.abs(frames[i]! - target) < Math.abs(frames[best]! - target)) best = i;
  }
  return best;
}

/**
 * Online version of the same choice. At frame time `t` with the display's frame `period`, the cue belongs to
 * this frame (not a later one) when its target is no later than half a period after `t`.
 */
export const dueNow = (target: number, t: number, period: number): boolean => target <= t + period / 2;

export interface ScheduledCue { target: number; final: boolean }
export interface Fired { index: number; final: boolean; target: number; frameTime: number; errorMs: number }

export interface LoopState {
  next: number;
  flashUntil: number;
  flashFinal: boolean;
}
export const startLoopState = (): LoopState => ({ next: 0, flashUntil: -Infinity, flashFinal: false });

/** Cues on the page clock (startedAt + time, minus the display delay), earliest first. */
export function scheduleCues(cues: readonly Cue[], startedAt: number, latencyMs: number): ScheduledCue[] {
  return cues.map((c) => ({ target: startedAt + c.atMs - latencyMs, final: c.final }))
    .sort((a, b) => a.target - b.target);
}

export const clampPeriod = (p: number): number => Math.min(PERIOD_RANGE.max, Math.max(PERIOD_RANGE.min, p));

/** One frame: fires every cue now due and lights the flash. Cues that were missed fire late, once. */
export function step(
  state: LoopState, cues: readonly ScheduledCue[], t: number, period: number, flashMs: number,
): { state: LoopState; fired: Fired[]; flash: FlashKind } {
  let { next, flashUntil, flashFinal } = state;
  const fired: Fired[] = [];
  while (next < cues.length && dueNow(cues[next]!.target, t, period)) {
    const c = cues[next]!;
    fired.push({ index: next, final: c.final, target: c.target, frameTime: t, errorMs: t - c.target });
    next++;
  }
  if (fired.length > 0) {
    flashUntil = t + flashMs;
    flashFinal = fired.some((f) => f.final);
  }
  const lit = t < flashUntil;
  return { state: { next, flashUntil, flashFinal }, fired, flash: lit ? (flashFinal ? 'final' : 'cue') : 'none' };
}

export interface LoopOptions {
  cues: readonly ScheduledCue[];
  flashMs: number;
  /** Called every frame with the frame time and what to show. */
  onFrame: (t: number, flash: FlashKind) => void;
  onFire?: (f: Fired) => void;
  raf?: (cb: (t: number) => void) => number;
  caf?: (id: number) => void;
}

/** Runs until `stop()`. Returns the median frame period seen so far through `period()`. */
export function startCueLoop(o: LoopOptions): { stop: () => void; period: () => number } {
  const raf = o.raf ?? ((cb) => requestAnimationFrame(cb));
  const caf = o.caf ?? ((id) => cancelAnimationFrame(id));
  let state = startLoopState();
  let prev: number | null = null;
  let period = DEFAULT_PERIOD_MS;
  const deltas: number[] = [];
  let id = 0;
  let stopped = false;
  const frame = (t: number) => {
    if (stopped) return;
    if (prev !== null) {
      const d = t - prev;
      if (d > 0) {
        deltas.push(d);
        if (deltas.length > 120) deltas.shift();
        // A median ignores the odd dropped frame, so one slow frame does not move every later cue.
        period = clampPeriod([...deltas].sort((a, b) => a - b)[Math.floor(deltas.length / 2)]!);
      }
    }
    prev = t;
    const r = step(state, o.cues, t, period, o.flashMs);
    state = r.state;
    for (const f of r.fired) o.onFire?.(f);
    o.onFrame(t, r.flash);
    id = raf(frame);
  };
  id = raf(frame);
  return { stop: () => { stopped = true; caf(id); }, period: () => period };
}
