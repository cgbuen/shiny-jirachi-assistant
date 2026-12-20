import { DEFAULT_PLAN, type PlanConstants } from '../core/flowplan';
import { DEFAULT_TECHNIQUE, OPTION_KEYS, type OptionKey, type Technique } from '../core/planner';
import type { OptionVariant } from '../core/shiny';
import { needsConfirmation, type CueSettings } from '../cues/gating';
import { RUN_CUES, type RunCues } from './run';

// Settings that are not cue appearance: timing constants (SPEC 5.9), the technique defaults (5.4a) and the
// Run's cue group. Cue appearance (flash length, display delay, no flashing) lives in cues/gating.ts.
// Every parser falls back field by field, so a hand-edited or older save never breaks the page.

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const clampInt = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(v)));

export const PLAN_LIMITS = { adjustment: 1000, extraDelayMs: 100_000, bias: 1000, fpsMax: 1000 } as const;

export function parsePlanConstants(raw: unknown): PlanConstants {
  const r = isRecord(raw) ? raw : {};
  const d = DEFAULT_PLAN;
  const int = (v: unknown, def: number, lo: number, hi: number) => (finite(v) ? clampInt(v, lo, hi) : def);
  const a = PLAN_LIMITS.adjustment;
  return {
    fps: finite(r.fps) && r.fps > 0 && r.fps <= PLAN_LIMITS.fpsMax ? r.fps : d.fps,
    idFrameAdjustment: int(r.idFrameAdjustment, d.idFrameAdjustment, -a, a),
    finalFrameAdjustment: int(r.finalFrameAdjustment, d.finalFrameAdjustment, -a, a),
    extraDelayMs: int(r.extraDelayMs, d.extraDelayMs, 0, PLAN_LIMITS.extraDelayMs),
    biasFrames: finite(r.biasFrames) ? Math.min(PLAN_LIMITS.bias, Math.max(-PLAN_LIMITS.bias, r.biasFrames)) : d.biasFrames,
  };
}

/** The domain of each option, so a saved baseline can be checked. */
export const OPTION_CHOICES = {
  textSpeed: ['Slow', 'Mid', 'Fast'], battleScene: ['On', 'Off'], battleStyle: ['Shift', 'Set'], sound: ['Mono', 'Stereo'],
  buttonMode: ['Normal', 'LR', 'L=A'],
} as const;
export const TECHNIQUE_LIMITS = { nudgeLimit: [0, 6], minCoverage: [1, 8], minutes: [0, 59], frameType: [1, 20] } as const;

export function parseTechnique(raw: unknown): Technique {
  const r = isRecord(raw) ? raw : {};
  const d = DEFAULT_TECHNIQUE;
  const b = isRecord(r.baseline) ? r.baseline : {};
  const pick = <K extends keyof typeof OPTION_CHOICES>(k: K): OptionVariant[K] => {
    const choices: readonly string[] = OPTION_CHOICES[k];
    return (typeof b[k] === 'string' && choices.includes(b[k]) ? b[k] : d.baseline[k]) as OptionVariant[K];
  };
  const [fl, fh] = TECHNIQUE_LIMITS.frameType;
  const baseline: OptionVariant = {
    textSpeed: pick('textSpeed'), battleScene: pick('battleScene'), battleStyle: pick('battleStyle'), sound: pick('sound'), buttonMode: pick('buttonMode'),
    frameType: finite(b.frameType) ? clampInt(b.frameType, fl, fh) : d.baseline.frameType,
  };
  const may = isRecord(r.mayChange) ? r.mayChange : {};
  const mayChange = Object.fromEntries(OPTION_KEYS.map((k) => [k, typeof may[k] === 'boolean' ? may[k] : d.mayChange[k]])) as Record<OptionKey, boolean>;
  const [nl, nh] = TECHNIQUE_LIMITS.nudgeLimit;
  const [cl, ch] = TECHNIQUE_LIMITS.minCoverage;
  const [ml, mh] = TECHNIQUE_LIMITS.minutes;
  const w = Array.isArray(r.windowMinutes) && r.windowMinutes.length === 2 && r.windowMinutes.every(finite)
    ? [clampInt(r.windowMinutes[0] as number, ml, mh), clampInt(r.windowMinutes[1] as number, ml, mh)] as const : d.windowMinutes;
  return {
    baseline, mayChange,
    nudgeLimit: finite(r.nudgeLimit) ? clampInt(r.nudgeLimit, nl, nh) : d.nudgeLimit,
    minCoverage: finite(r.minCoverage) ? clampInt(r.minCoverage, cl, ch) : d.minCoverage,
    windowMinutes: w[0] <= w[1] ? w : d.windowMinutes,
  };
}

/** The Run's cue group plus the user's explicit yes to a flash rate above three per second. */
export interface RunCueSettings extends RunCues { fastOk: boolean }
export const RUN_CUE_LIMITS = { interval: [50, 5000], beeps: [1, 20] } as const;
export const DEFAULT_RUN_CUES: RunCueSettings = { ...RUN_CUES, fastOk: false };

export function parseRunCues(raw: unknown): RunCueSettings {
  const r = isRecord(raw) ? raw : {};
  const [il, ih] = RUN_CUE_LIMITS.interval;
  const [bl, bh] = RUN_CUE_LIMITS.beeps;
  return {
    interval: finite(r.interval) ? clampInt(r.interval, il, ih) : DEFAULT_RUN_CUES.interval,
    beeps: finite(r.beeps) ? clampInt(r.beeps, bl, bh) : DEFAULT_RUN_CUES.beeps,
    fastOk: r.fastOk === true,
  };
}

/**
 * The cue settings the Run uses. A flash rate above three a second needs the user's yes (`fastOk`);
 * without it the Run shows the sweep bar only, whatever the flash setting is.
 */
export const runCueSettings = (run: RunCueSettings, cue: CueSettings, reducedMotion: boolean): CueSettings =>
  needsConfirmation(run.interval, run.beeps, cue, reducedMotion) && !run.fastOk ? { ...cue, noFlash: true } : cue;
