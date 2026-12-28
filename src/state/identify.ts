import type { Berry } from '../core/jirachi';
import { NATURES, natureIndex } from '../core/natures';
import { NO_EVS, type Observation, type Six } from '../core/identify';
import type { IdRow } from '../core/gen3';
import type { Character } from '../core/checksum';
import { parsePlan } from './run';
import { clampInt } from '../core/u32';
import { NOTHING_SEEN, type Seen } from '../core/nudge';
import { START_OPTIONS } from '../core/planner';
import type { OptionVariant } from '../core/shiny';
import { CUE_MODES, type CueMode } from '../cues/gating';
import { OPTION_CHOICES, TECHNIQUE_LIMITS } from './settings';

// The Identify tab's inputs (SPEC 5.10) and the aimed seed remembered from the last armed Run.

export interface ObsForm {
  level: number;
  /** HP, Atk, Def, SpA, SpD, Spe. 0 = not entered yet. */
  stats: Six;
  evs: Six;
}

export interface IdentifyState {
  observations: ObsForm[];
  /** A nature name, or '' when not chosen yet. One for the Jirachi: a level up does not change it. */
  nature: string;
  berry: 'any' | Berry;
  /** Also search every option combination for play times (slow). */
  tune: boolean;
  /** Play times shown within this many seconds of the aimed time, or 0 for all of them. */
  range: number;
  /** About when the Jirachi was saved, as typed ("8:02"), or '' for no idea. Used when there is no aimed time. */
  approx: string;
  /** How many minutes either side of the approximate save time play times are listed. */
  approxRange: number;
}

/** The choices for how far from the aimed time play times are listed, in seconds (0 is all). */
export const RANGE_CHOICES = [5, 10, 30, 60, 0] as const;
export const DEFAULT_RANGE_S = 5;
export const DEFAULT_APPROX_RANGE_MIN = 10;
export const MAX_APPROX_RANGE_MIN = 60;

/** An approximate save time typed as minutes or minutes:seconds ("8" or "8:02") in frames, or null when it is empty or not that. */
export function approxFrames(text: string): number | null {
  const m = /^\s*(\d{1,2})(?::([0-5]\d))?\s*$/.exec(text);
  return m === null ? null : (Number(m[1]) * 60 + Number(m[2] ?? 0)) * 60;
}

export const emptyObservation = (): ObsForm => ({ level: 5, stats: NO_EVS, evs: NO_EVS });

export const DEFAULT_IDENTIFY: IdentifyState = {
  observations: [emptyObservation()], nature: '', berry: 'any', tune: false, range: DEFAULT_RANGE_S, approx: '', approxRange: DEFAULT_APPROX_RANGE_MIN,
};

export const MAX_OBSERVATIONS = 2;
/** What each box of stats is called on screen, and in the messages about it. */
export const OBS_TITLES = ['Stats', 'Stats at another level'] as const;


/** Ready for another Jirachi: what was read off the last one goes, the display settings stay. */
export const clearedIdentify = (s: IdentifyState): IdentifyState =>
  ({ ...DEFAULT_IDENTIFY, tune: s.tune, range: s.range, approxRange: s.approxRange });

/** True when `clearedIdentify` would change nothing. */
export const isCleared = (s: IdentifyState): boolean => JSON.stringify(s) === JSON.stringify(clearedIdentify(s));

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
/** A copy of `t` with entry `i` replaced. */
export const setSix = (t: Six, i: number, v: number): Six =>
  [i === 0 ? v : t[0], i === 1 ? v : t[1], i === 2 ? v : t[2], i === 3 ? v : t[3], i === 4 ? v : t[4], i === 5 ? v : t[5]];

const six = (v: unknown, lo: number, hi: number): Six => {
  if (!Array.isArray(v) || v.length !== 6 || !v.every((x) => typeof x === 'number' && Number.isFinite(x))) return NO_EVS;
  const n = (i: number) => clampInt(v[i] as number, lo, hi);
  return [n(0), n(1), n(2), n(3), n(4), n(5)];
};

function parseObs(raw: unknown): ObsForm {
  const r = isRecord(raw) ? raw : {};
  return {
    level: typeof r.level === 'number' && Number.isFinite(r.level) ? clampInt(r.level, 1, 100) : 5,
    stats: six(r.stats, 0, 999), evs: six(r.evs, 0, 255),
  };
}

const parseNature = (v: unknown): string => (typeof v === 'string' && natureIndex(v) >= 0 ? NATURES[natureIndex(v)]! : '');

/** The saved nature. Inputs saved before 28 Dec 2026 kept one on each observation, so the first of those stands in. */
function savedNature(r: Record<string, unknown>): string {
  const old = Array.isArray(r.observations) ? r.observations.map((o) => (isRecord(o) ? o.nature : undefined)) : [];
  return [r.nature, ...old].map(parseNature).find((n) => n !== '') ?? '';
}

export function parseIdentify(raw: unknown): IdentifyState {
  const r = isRecord(raw) ? raw : {};
  const d = DEFAULT_IDENTIFY;
  const obs = Array.isArray(r.observations) ? r.observations.slice(0, MAX_OBSERVATIONS).map(parseObs) : [];
  return {
    observations: obs.length > 0 ? obs : [emptyObservation()],
    nature: savedNature(r),
    berry: r.berry === 'Salac' || r.berry === 'Ganlon' ? r.berry : 'any',
    tune: r.tune === true,
    range: RANGE_CHOICES.find((v) => v === r.range) ?? DEFAULT_RANGE_S,
    approx: typeof r.approx === 'string' && approxFrames(r.approx) !== null ? r.approx.trim() : d.approx,
    approxRange: typeof r.approxRange === 'number' && Number.isFinite(r.approxRange) ? clampInt(r.approxRange, 1, MAX_APPROX_RANGE_MIN) : DEFAULT_APPROX_RANGE_MIN,
  };
}

/**
 * The seed and play time of the last armed Run's aim, with the six options and the encounters it was aimed with,
 * kept so Identify can compare a result with it and work out play times for the same character.
 */
export interface LastAim {
  seed: number; frames: number; options: OptionVariant; seen: Seen;
  /** The Bias and cue type the Run was armed with. Missing in a record saved before they were kept. */
  bias?: number; mode?: CueMode;
  /** Who it was aimed for. A later Run that was left unfinished does not change it. Missing in a record saved before it was kept. */
  who?: AimedFor;
}

/** The character's identity with the TID, SID and frame of the Run that read them. */
export type AimedFor = IdRow & Pick<Character, 'name' | 'gender' | 'starter' | 'clock'>;

function parseWho(raw: unknown): AimedFor | undefined {
  const ids = parseLastIds(raw);
  if (!ids) return undefined;
  const { name, gender, starter, clock } = parsePlan(raw);
  return { ...ids, name, gender, starter, clock };
}

/** The options in a saved record, or null when any is missing or not one of the game's choices. */
function parseOptions(raw: unknown): OptionVariant | null {
  if (!isRecord(raw)) return null;
  const [fl, fh] = TECHNIQUE_LIMITS.frameType;
  const pick = <K extends keyof typeof OPTION_CHOICES>(k: K): OptionVariant[K] | null => {
    const choices: readonly string[] = OPTION_CHOICES[k];
    return typeof raw[k] === 'string' && choices.includes(raw[k]) ? (raw[k] as OptionVariant[K]) : null;
  };
  const textSpeed = pick('textSpeed'), battleScene = pick('battleScene'), battleStyle = pick('battleStyle'), sound = pick('sound'), buttonMode = pick('buttonMode');
  const frameType = raw.frameType;
  if (!textSpeed || !battleScene || !battleStyle || !sound || !buttonMode) return null;
  if (typeof frameType !== 'number' || !Number.isInteger(frameType) || frameType < fl || frameType > fh) return null;
  return { textSpeed, battleScene, battleStyle, sound, buttonMode, frameType };
}

export function parseLastAim(raw: unknown): LastAim | null {
  if (!isRecord(raw)) return null;
  const { seed, frames } = raw;
  if (typeof seed !== 'number' || typeof frames !== 'number' || !Number.isInteger(seed) || !Number.isInteger(frames)) return null;
  if (seed < 0 || seed > 0xffff || frames < 0) return null;
  // A record saved before the options and encounters were kept has neither: assume the Run's starting options and none seen.
  const options = parseOptions(raw.options) ?? START_OPTIONS;
  const s = isRecord(raw.seen) ? raw.seen : {};
  const seen: Seen = { zigzagoon: s.zigzagoon === true, wurmple: s.wurmple === true, wingull: s.wingull === true };
  const bias = typeof raw.bias === 'number' && Number.isFinite(raw.bias) ? raw.bias : undefined;
  const mode = CUE_MODES.find((m) => m === raw.mode);
  const who = parseWho(raw.who);
  return { seed, frames, options, seen: isRecord(raw.seen) ? seen : NOTHING_SEEN, ...(bias !== undefined && mode !== undefined ? { bias, mode } : {}), ...(who ? { who } : {}) };
}

/** The ids of the last Run that read a TID, kept after the Run ends so Identify and the Calculator can still use them. */
export function parseLastIds(raw: unknown): IdRow | null {
  if (!isRecord(raw)) return null;
  const { frame, tid, sid } = raw;
  const int = (v: unknown, hi: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= hi;
  return int(frame, 16_776_959) && int(tid, 65535) && int(sid, 65535) ? { frame, tid, sid } : null;
}

/** The candidates logged since Identify was last cleared: what was logged, and the entry it went to. */
export function parseLogged(raw: unknown): ReadonlyMap<string, string | undefined> {
  if (!Array.isArray(raw)) return new Map();
  return new Map(raw.flatMap((e): [string, string | undefined][] =>
    Array.isArray(e) && typeof e[0] === 'string' ? [[e[0], typeof e[1] === 'string' ? e[1] : undefined]] : []));
}

/** The boxes that were entered (some stat > 0), by position: `enteredObservations` is in this order. */
export const enteredBoxes = (s: IdentifyState): number[] => s.observations.flatMap((o, i) => (o.stats.some((v) => v > 0) ? [i] : []));

/** What the form means: observations that were entered (some stat > 0), turned into core observations. */
export function enteredObservations(s: IdentifyState): Observation[] {
  return s.observations.filter((o) => o.stats.some((v) => v > 0)).map((o) => ({
    level: o.level, stats: o.stats, evs: o.evs, nature: s.nature === '' ? undefined : s.nature,
  }));
}
