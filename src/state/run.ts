// State of the guided Run screen (SPEC 5.14), steps Plan, Start and TID. A pure reducer so the lock rules
// are tested without a browser. Only the plan is saved: the stopwatch and the TID pick belong to one
// sitting (the stopwatch cannot survive a reload), so a reload starts a fresh attempt with the same plan.

import { CHARSET } from '../core/charset';
import { DEFAULT_CHARACTER, MAX_NAME_LENGTH, type Character, type Clock, type Gender, type Starter } from '../core/checksum';
import { CLOCKS, STARTERS } from '../core/pathfinder';
import { START_OPTIONS } from '../core/planner';
import { SHINY_SEEDS } from '../core/shiny';
import type { IdRow } from '../core/gen3';
import { NOTHING_SEEN, type Seen } from '../core/nudge';
import { offsetMs, type PlanConstants } from '../core/flowplan';
import {
  NUDGE_GUARD_MS, RUN_MARGIN_MS, cueSpan, remaining, start as startEngine, submit, targetMs,
  type VariableConfig, type VariableState,
} from '../core/scheduler';

export interface RunPlan {
  name: string; gender: Gender; starter: Starter; clock: Clock;
  /** Desired natures (SPEC 5.4d), as their shiny seeds, ascending. All nine: any will do. */
  natures: readonly number[];
}
export type RunStep = 'plan' | 'start' | 'tid' | 'target' | 'arm';

export const DEFAULT_RUN_PLAN: RunPlan = { name: '', gender: 'Boy', starter: 'Torchic', clock: 'XX:00', natures: SHINY_SEEDS };

export type Dropped = 'starter' | 'clock' | 'starter and clock' | 'natures';

/** What has been changed since the target was cleared, counting this change. */
function droppedBy(before: Dropped | null, starter: boolean, clock: boolean): Dropped | null {
  const s = starter || (before?.includes('starter') ?? false), c = clock || (before?.includes('clock') ?? false);
  return s && c ? 'starter and clock' : s ? 'starter' : c ? 'clock' : null;
}

export interface RunState {
  plan: RunPlan;
  step: RunStep;
  /** The Plan form is open again from its summary row. */
  editingPlan: boolean;
  /** `performance.now()` at Start, or null before it. */
  startedAt: number | null;
  /** The chosen dead-battery frame with the TID and SID it made. */
  id: IdRow | null;
  /** Set by the Arm step. Locks starter and clock. */
  armed: boolean;
  /** The chosen play time in frames, or null until picked in the Target step. */
  target: number | null;
  /** The shiny seed picked through the Target step's nature filter, so nudges aim at that nature. Null: any shiny seed. */
  want: number | null;
  /** The Variable Offset engine after arming. */
  engine: VariableState | null;
  /** Why the last Arm press was refused. */
  armError: string | null;
  /** Species met so far, as ticked in the Nudge panel (armed view). */
  seen: Seen;
  /** Earlier targets and adjustments, newest last, for Undo in the armed view. */
  history: Array<{ target: number }>;
  /** A target has been picked in this Run, so the starter and clock are settled: coming back to the Target step opens on the targets, not the options. */
  settled: boolean;
  /** What was changed when a picked target was cleared, or null. The Target step says so until another is picked. */
  dropped: Dropped | null;
  /** The armed timer has run out: the save is made, and the Run is only waiting to be logged and left. */
  finished: boolean;
}

/** The cue group of a Run: interval between beeps and the number of beeps (editable in Settings). */
export interface RunCues { interval: number; beeps: number }
export const RUN_CUES: RunCues = { interval: 500, beeps: 8 };

/** The engine settings for a play-time target. */
export const cfgFor = (target: number, k: PlanConstants, cues: RunCues = RUN_CUES): VariableConfig => variableConfig(offsetMs(target, k), k.fps, cues);

export const variableConfig = (offsetMs: number, fps: number, cues: RunCues = RUN_CUES): VariableConfig =>
  ({ fps, offsetMs, interval: cues.interval, beeps: cues.beeps });

export const initialRun = (plan: RunPlan = DEFAULT_RUN_PLAN): RunState =>
  ({ plan, step: 'plan', editingPlan: false, startedAt: null, id: null, armed: false, target: null, want: null, engine: null, armError: null, seen: NOTHING_SEEN, history: [], settled: false, dropped: null, finished: false });

export type RunAction =
  | { type: 'plan'; patch: Partial<RunPlan> }
  | { type: 'confirmPlan' }
  | { type: 'editPlan'; open: boolean }
  | { type: 'start'; now: number }
  | { type: 'pickId'; row: IdRow }
  | { type: 'changeId' }
  | { type: 'pickTarget'; frames: number; seed?: number }
  | { type: 'changeTarget' }
  | { type: 'arm'; now: number; frame: number; cfg: VariableConfig }
  | { type: 'seen'; patch: Partial<Seen> }
  | { type: 'reaim'; frames: number; now: number; k: PlanConstants; cues?: RunCues }
  | { type: 'undo'; now: number; k: PlanConstants; cues?: RunCues }
  /** The "Pick a different target" button (the action keeps its original name). */
  | { type: 'abort' }
  /** From the Done card, before the attempt is logged: the save was not made, so pick a later target. */
  | { type: 'reopen' }
  | { type: 'finish' }
  | { type: 'reset' };

/** Name and gender are fixed in the game once the TID exists. Starter, clock and desired natures stay open until arming. */
export const identityLocked = (s: RunState): boolean => s.id !== null;
export const choicesLocked = (s: RunState): boolean => s.armed;
/** The other tabs are shut from Start (the console is running) until the armed timer ends. */
export const tabsLocked = (s: RunState): boolean => s.startedAt !== null && !s.finished;

export const planReady = (p: RunPlan): boolean => Array.from(p.name).length > 0 && p.natures.length > 0;

export function runReducer(s: RunState, a: RunAction): RunState {
  switch (a.type) {
    case 'plan': {
      const patch: Partial<RunPlan> = {};
      if (!identityLocked(s)) { if (a.patch.name !== undefined) patch.name = a.patch.name; if (a.patch.gender !== undefined) patch.gender = a.patch.gender; }
      if (!choicesLocked(s)) { if (a.patch.starter !== undefined) patch.starter = a.patch.starter; if (a.patch.clock !== undefined) patch.clock = a.patch.clock; if (a.patch.natures !== undefined) patch.natures = a.patch.natures; }
      const plan = { ...s.plan, ...patch };
      // A target was chosen for the old starter and clock, so it no longer applies.
      const moved = plan.starter !== s.plan.starter || plan.clock !== s.plan.clock;
      if (moved && (s.step === 'arm' || s.step === 'target') && !s.armed) return { ...s, plan, target: null, armError: null, step: 'target', settled: false, dropped: s.target !== null || s.dropped !== null ? droppedBy(s.dropped, plan.starter !== s.plan.starter, plan.clock !== s.plan.clock) : null };
      // Nor to other natures. A nature picked with it goes too.
      if (plan.natures.join() !== s.plan.natures.join() && !s.armed) {
        const next = { ...s, plan, want: null };
        if (s.step !== 'arm' && s.step !== 'target') return next;
        return { ...next, target: null, armError: null, step: 'target', settled: false, dropped: s.target !== null ? 'natures' : s.dropped };
      }
      return { ...s, plan };
    }
    case 'confirmPlan':
      if (!planReady(s.plan)) return s;
      // From the first visit this moves on to Start. Re-opened later, it only closes the form.
      return { ...s, editingPlan: false, step: s.step === 'plan' ? 'start' : s.step };
    case 'editPlan':
      return s.step === 'plan' ? s : { ...s, editingPlan: a.open };
    case 'start':
      // The stopwatch starts only here, only once, and only after the plan is confirmed.
      return s.step === 'start' && s.startedAt === null && planReady(s.plan) ? { ...s, startedAt: a.now, step: 'tid' } : s;
    case 'pickId':
      return s.startedAt !== null && s.step === 'tid' ? { ...s, id: a.row, step: 'target' } : s;
    case 'changeId':
      return (s.step === 'target' || s.step === 'arm') && !s.armed ? { ...s, step: 'tid', target: null, armError: null, settled: false, dropped: null } : s;
    case 'pickTarget':
      return s.step === 'target' && s.id !== null ? { ...s, target: a.frames, want: a.seed ?? null, armError: null, step: 'arm', settled: true, dropped: null } : s;
    case 'changeTarget':
      return s.step === 'arm' && !s.armed ? { ...s, step: 'target', armError: null } : s;
    case 'arm': {
      if (s.step !== 'arm' || s.armed || s.startedAt === null || s.target === null) return s;
      // Submit with the Run margin (cue span plus 3s).
      const r = submit(startEngine(s.startedAt), a.frame, a.cfg, a.now, RUN_MARGIN_MS);
      if (!r.ok) return { ...s, armError: r.reason };
      const engine: VariableState = r.state;
      const left = remaining(engine, a.cfg, a.now);
      if (targetMs(engine, a.cfg) === null || left === null || left < cueSpan(a.cfg.interval, a.cfg.beeps) + RUN_MARGIN_MS) return { ...s, armError: 'too close' };
      return { ...s, armed: true, engine, armError: null };
    }
    case 'abort':
      // The console is still running, so the stopwatch, the TID and the species already met stay (they happened in the game). Pick a new target.
      return s.armed && !s.finished ? { ...s, armed: false, engine: null, target: null, armError: null, step: 'target', history: [] } : s;
    case 'reopen':
      // Nothing is torn down: the stopwatch is only the time of Start, and the TID stays, so a later target can be picked while the console runs. The species met stay too.
      return s.armed && s.finished ? { ...s, armed: false, finished: false, engine: null, target: null, armError: null, step: 'target', history: [] } : s;
    case 'finish':
      return s.armed ? { ...s, finished: true } : s;
    case 'seen':
      return s.armed && !s.finished ? { ...s, seen: { ...s.seen, ...a.patch } } : s;
    case 'reaim': {
      if (!s.armed || s.finished || s.engine === null || s.engine.frame === null || s.target === null || s.startedAt === null) return s;
      const r = submit(startEngine(s.startedAt), s.engine.frame, cfgFor(a.frames, a.k, a.cues), a.now, RUN_MARGIN_MS);
      if (!r.ok) return { ...s, armError: r.reason };
      return { ...s, target: a.frames, engine: r.state, armError: null, history: [...s.history, { target: s.target }] };
    }
    case 'undo': {
      const prev = s.history[s.history.length - 1];
      if (!s.armed || s.finished || s.engine === null || prev === undefined) return s;
      const cfg = cfgFor(prev.target, a.k, a.cues);
      const left = remaining(s.engine, cfg, a.now);
      // Do not step back into a target whose cue span has already begun.
      if (left === null || left <= cueSpan(cfg.interval, cfg.beeps) + NUDGE_GUARD_MS) return { ...s, armError: 'too close' };
      return { ...s, target: prev.target, armError: null, history: s.history.slice(0, -1) };
    }
    case 'reset':
      return initialRun(s.plan);
  }
}

/** The Run character for the Calculator: the plan, the ids if known, and the Run's starting options. */
export function runCharacter(s: RunState): Character {
  return {
    ...DEFAULT_CHARACTER, ...START_OPTIONS,
    name: s.plan.name, gender: s.plan.gender, starter: s.plan.starter, clock: s.plan.clock,
    tid: s.id?.tid ?? 0, sid: s.id?.sid ?? 0,
  };
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** A saved empty list is the player's own choice and stays. Anything else with no known seed reads as all nine. */
function parseNatures(raw: unknown): readonly number[] {
  if (!Array.isArray(raw)) return SHINY_SEEDS;
  const known = SHINY_SEEDS.filter((s) => raw.includes(s));
  return known.length > 0 || raw.length === 0 ? known : SHINY_SEEDS;
}

/** Read a saved plan. Anything missing or unusable falls back to the default for that field. */
export function parsePlan(raw: unknown): RunPlan {
  const d = DEFAULT_RUN_PLAN;
  if (!isRecord(raw)) return d;
  const chars = typeof raw.name === 'string' ? Array.from(raw.name) : [];
  const name = chars.length <= MAX_NAME_LENGTH && chars.every((c) => CHARSET.has(c)) ? chars.join('') : d.name;
  return {
    name,
    gender: raw.gender === 'Boy' || raw.gender === 'Girl' ? raw.gender : d.gender,
    starter: STARTERS.find((x) => x === raw.starter) ?? d.starter,
    clock: CLOCKS.find((x) => x === raw.clock) ?? d.clock,
    natures: parseNatures(raw.natures),
  };
}
