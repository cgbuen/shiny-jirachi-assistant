// Cue scheduling (SPEC 5.6, 5.7). Pure functions: every time is a number of milliseconds and the clock
// is passed in (`now`), so tests use a fake clock and the UI passes `performance.now()`.
// Two engines share the cue maths:
//  - Fixed: a countdown from the largest offset, with cues for each offset.
//  - Variable Offset (Run screen): Start runs a stopwatch, Submit fixes a target from a frame number.

import { MAX_FRAMES } from './checksum';
import { FLOW_FRAME_LIMIT, type FixedInfo } from './timerspec';
import { frameFor, offsetMs, type PlanConstants } from './flowplan';

/** Margin the Run screen keeps between now and the start of the cue span (SPEC section G). */
export const RUN_MARGIN_MS = 3000;
/** Native FlowTimer keeps the target at least this far beyond the cue span before +/- is allowed. */
export const NUDGE_GUARD_MS = 50;
/** The same seed comes round again after this many play-time frames (one minute less one frame). */
export const REPEAT_FRAMES = 3599;

export interface Cue {
  /** Milliseconds on the timer clock (since Start). */
  atMs: number;
  /** 0 for the first cue of its group. */
  index: number;
  /** The last cue of its group: the one the player presses on. */
  final: boolean;
}

/** Time from the first cue to the final cue of one group. */
export const cueSpan = (interval: number, beeps: number): number => (beeps > 0 ? interval * (beeps - 1) : 0);

/** Cues for one final time, earliest first. The j-th cue from the end is at `finalMs - j*interval`. */
export function cuesFor(finalMs: number, interval: number, beeps: number): Cue[] {
  const out: Cue[] = [];
  for (let i = 0; i < beeps; i++) {
    out.push({ atMs: finalMs - (beeps - 1 - i) * interval, index: i, final: i === beeps - 1 });
  }
  return out;
}

/** Fixed timer: cues for every offset, earliest first. Ties (overlapping groups) keep the group order. */
export function fixedCues(info: FixedInfo): Cue[] {
  const all = info.offsets.flatMap((o) => cuesFor(o, info.interval, info.beeps));
  return all.map((c, i) => ({ c, i })).sort((a, b) => a.c.atMs - b.c.atMs || a.i - b.i).map((x) => x.c);
}

/** Fixed timer countdown: milliseconds left until the largest offset, never below 0. */
export const fixedRemaining = (info: FixedInfo, elapsedMs: number): number =>
  Math.max(0, (info.offsets[info.offsets.length - 1] ?? 0) - elapsedMs);

// ---- Variable Offset engine ----

export interface VariableConfig {
  fps: number;
  /** Offset in ms added to `frame / fps` (the plan's Offset). */
  offsetMs: number;
  interval: number;
  beeps: number;
}

export interface VariableState {
  /** Clock reading at Start, or null while stopped. */
  startedAt: number | null;
  /** Submitted frame, or null before Submit. */
  frame: number | null;
  /** Signed number of +/- presses since Submit. */
  adjusted: number;
}

export const IDLE: VariableState = { startedAt: null, frame: null, adjusted: 0 };

export type Refusal =
  | 'not running'
  | 'already submitted'
  | 'not submitted'
  | 'bad frame'
  | 'too close'
  | 'finished';
export type Step = { ok: true; state: VariableState } | { ok: false; reason: Refusal };

const frameMs = (cfg: VariableConfig) => 1000 / cfg.fps;

export const start = (now: number): VariableState => ({ startedAt: now, frame: null, adjusted: 0 });

export const elapsed = (s: VariableState, now: number): number => (s.startedAt === null ? 0 : now - s.startedAt);

/** The final cue time on the timer clock, or null before Submit. */
export function targetMs(s: VariableState, cfg: VariableConfig): number | null {
  if (s.frame === null) return null;
  return (s.frame / cfg.fps) * 1000 + cfg.offsetMs + s.adjusted * frameMs(cfg);
}

/** Time until the target; negative once it has passed. Null before Submit. */
export function remaining(s: VariableState, cfg: VariableConfig, now: number): number | null {
  const t = targetMs(s, cfg);
  return t === null ? null : t - elapsed(s, now);
}

export const isRunning = (s: VariableState, cfg: VariableConfig, now: number): boolean => {
  if (s.startedAt === null) return false;
  const r = remaining(s, cfg, now);
  return r === null || r > 0;
};

const validFrame = (f: number) => Number.isInteger(f) && f >= 0 && f < FLOW_FRAME_LIMIT;

/**
 * Submit enable rules: running, not already submitted, a valid frame, and the target at least
 * `cueSpan + marginMs` ahead (use `RUN_MARGIN_MS` in the Run screen, 0 for the bare engine rule).
 */
export function submit(s: VariableState, frame: number, cfg: VariableConfig, now: number, marginMs = 0): Step {
  if (s.startedAt === null) return { ok: false, reason: 'not running' };
  if (s.frame !== null) return { ok: false, reason: 'already submitted' };
  if (!validFrame(frame)) return { ok: false, reason: 'bad frame' };
  const next: VariableState = { ...s, frame, adjusted: 0 };
  const left = remaining(next, cfg, now)!;
  if (left < cueSpan(cfg.interval, cfg.beeps) + marginMs) return { ok: false, reason: 'too close' };
  return { ok: true, state: next };
}

/** Whether the Submit button is enabled for this frame (same rule as `submit`). */
export const canSubmit = (s: VariableState, frame: number, cfg: VariableConfig, now: number, marginMs = 0): boolean =>
  submit(s, frame, cfg, now, marginMs).ok;

/** Whether +/- is enabled: submitted, and the target still more than span + guard ahead (native rule). */
export function canAdjust(s: VariableState, cfg: VariableConfig, now: number, guardMs = NUDGE_GUARD_MS): boolean {
  const left = remaining(s, cfg, now);
  return s.startedAt !== null && left !== null && left > cueSpan(cfg.interval, cfg.beeps) + guardMs;
}

/** One frame earlier (-1) or later (+1). */
export function adjust(s: VariableState, delta: 1 | -1, cfg: VariableConfig, now: number, guardMs = NUDGE_GUARD_MS): Step {
  if (s.startedAt === null) return { ok: false, reason: 'not running' };
  if (s.frame === null) return { ok: false, reason: 'not submitted' };
  if (!canAdjust(s, cfg, now, guardMs)) return { ok: false, reason: remaining(s, cfg, now)! <= 0 ? 'finished' : 'too close' };
  return { ok: true, state: { ...s, adjusted: s.adjusted + delta } };
}

/** Undo cancels the submission (and its +/- presses). The stopwatch keeps running. */
export function undo(s: VariableState, cfg: VariableConfig, now: number): Step {
  if (s.startedAt === null) return { ok: false, reason: 'not running' };
  if (s.frame === null) return { ok: false, reason: 'not submitted' };
  if (remaining(s, cfg, now)! <= 0) return { ok: false, reason: 'finished' };
  return { ok: true, state: { ...s, frame: null, adjusted: 0 } };
}

/** Cues for the submitted target, earliest first (empty before Submit). */
export function variableCues(s: VariableState, cfg: VariableConfig): Cue[] {
  const t = targetMs(s, cfg);
  return t === null ? [] : cuesFor(t, cfg.interval, cfg.beeps);
}

// ---- Reachability and next target (Run screen) ----

export interface Reach {
  ok: boolean;
  /** Milliseconds from now to the final cue for this play time. */
  leadMs: number;
  /** Lead time needed: cue span plus margin. */
  neededMs: number;
  /** How much short of the needed lead (0 when reachable). */
  shortByMs: number;
}

/** Timer-clock time of the final cue for play time `playFrames`, given the dead-battery `idFrame`. */
export const targetForPlay = (playFrames: number, idFrame: number, k: PlanConstants): number =>
  (frameFor(idFrame, k) / k.fps) * 1000 + offsetMs(playFrames, k);

/** Can the play time still be cued? It needs the cue span plus `marginMs` between now and the final cue. */
export function reachability(
  playFrames: number, idFrame: number, elapsedMs: number, interval: number, beeps: number,
  k: PlanConstants, marginMs = RUN_MARGIN_MS,
): Reach {
  const needed = cueSpan(interval, beeps) + marginMs;
  const lead = targetForPlay(playFrames, idFrame, k) - elapsedMs;
  return { ok: lead >= needed, leadMs: lead, neededMs: needed, shortByMs: Math.max(0, needed - lead) };
}

/**
 * The first play time (in frames) that is still reachable, or null when even the largest play time is not.
 * This is the `notBefore` the target search needs. The target time never decreases as the play time grows,
 * so a binary search finds it.
 */
export function earliestReachable(
  idFrame: number, elapsedMs: number, interval: number, beeps: number, k: PlanConstants, marginMs = RUN_MARGIN_MS,
): number | null {
  const ok = (p: number) => reachability(p, idFrame, elapsedMs, interval, beeps, k, marginMs).ok;
  if (ok(0)) return 0;
  if (!ok(MAX_FRAMES)) return null;
  let lo = 0, hi = MAX_FRAMES; // ok(lo) false, ok(hi) true
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    if (ok(mid)) hi = mid; else lo = mid;
  }
  return hi;
}

/** The same seed one repeat later (+3599 frames), or null past the largest play time. */
export function nextRepeat(playFrames: number): number | null {
  const n = playFrames + REPEAT_FRAMES;
  return n > MAX_FRAMES ? null : n;
}
