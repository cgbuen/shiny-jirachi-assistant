// State of the guided Run screen (SPEC 5.6), steps Plan, Start and TID. A pure reducer so the lock rules
// are tested without a browser. Only the plan is saved: the stopwatch and the TID pick belong to one
// sitting (the stopwatch cannot survive a reload), so a reload starts a fresh attempt with the same plan.

import { CHARSET } from '../core/charset';
import { DEFAULT_CHARACTER, MAX_NAME_LENGTH, type Character, type Clock, type Gender, type Starter } from '../core/checksum';
import { CLOCKS, STARTERS } from '../core/pathfinder';
import { DEFAULT_TECHNIQUE } from '../core/planner';
import type { IdRow } from '../core/gen3';

export interface RunPlan { name: string; gender: Gender; starter: Starter; clock: Clock }
export type RunStep = 'plan' | 'start' | 'tid' | 'target' | 'arm';

export const DEFAULT_RUN_PLAN: RunPlan = { name: '', gender: 'Boy', starter: 'Torchic', clock: 'XX:00' };

export interface RunState {
  plan: RunPlan;
  step: RunStep;
  /** The Plan form is open again from its summary row. */
  editingPlan: boolean;
  /** `performance.now()` at Start, or null before it. */
  startedAt: number | null;
  /** The chosen dead-battery frame with the TID and SID it made. */
  id: IdRow | null;
  /** Set by the Arm step (Task 13). Locks starter and clock. */
  armed: boolean;
}

export const initialRun = (plan: RunPlan = DEFAULT_RUN_PLAN): RunState =>
  ({ plan, step: 'plan', editingPlan: false, startedAt: null, id: null, armed: false });

export type RunAction =
  | { type: 'plan'; patch: Partial<RunPlan> }
  | { type: 'confirmPlan' }
  | { type: 'editPlan'; open: boolean }
  | { type: 'start'; now: number }
  | { type: 'pickId'; row: IdRow }
  | { type: 'changeId' }
  | { type: 'arm' }
  | { type: 'reset' };

/** Name and gender are fixed in the game once the TID exists. Starter and clock stay open until arming. */
export const identityLocked = (s: RunState): boolean => s.id !== null;
export const choicesLocked = (s: RunState): boolean => s.armed;

export const planReady = (p: RunPlan): boolean => Array.from(p.name).length > 0;

export function runReducer(s: RunState, a: RunAction): RunState {
  switch (a.type) {
    case 'plan': {
      const patch: Partial<RunPlan> = {};
      if (!identityLocked(s)) { if (a.patch.name !== undefined) patch.name = a.patch.name; if (a.patch.gender !== undefined) patch.gender = a.patch.gender; }
      if (!choicesLocked(s)) { if (a.patch.starter !== undefined) patch.starter = a.patch.starter; if (a.patch.clock !== undefined) patch.clock = a.patch.clock; }
      return { ...s, plan: { ...s.plan, ...patch } };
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
      return s.step === 'target' && !s.armed ? { ...s, step: 'tid' } : s;
    case 'arm':
      return s.step === 'target' || s.step === 'arm' ? { ...s, armed: true, step: 'arm' } : s;
    case 'reset':
      return initialRun(s.plan);
  }
}

/** The Run character for the Calculator: the plan, the ids if known, and the technique's baseline options. */
export function runCharacter(s: RunState): Character {
  return {
    ...DEFAULT_CHARACTER, ...DEFAULT_TECHNIQUE.baseline,
    name: s.plan.name, gender: s.plan.gender, starter: s.plan.starter, clock: s.plan.clock,
    tid: s.id?.tid ?? 0, sid: s.id?.sid ?? 0,
  };
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Read a saved plan; anything missing or unusable falls back to the default for that field. */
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
  };
}
