import type { Berry } from '../core/jirachi';
import { NATURES, natureIndex } from '../core/natures';
import { DEFAULT_WINDOW, type Observation, type Six } from '../core/identify';
import { clampInt } from '../core/u32';

// The Identify tab's inputs (SPEC 5.10) and the aimed seed remembered from the last armed Run.

export interface ObsForm {
  level: number;
  /** HP, Atk, Def, SpA, SpD, Spe. 0 = not entered yet. */
  stats: number[];
  evs: number[];
  /** A nature name, or '' when unknown. */
  nature: string;
}

export interface IdentifyState {
  observations: ObsForm[];
  berry: 'any' | Berry;
  /** Aimed seed typed by the user as hex, or '' to use the last armed target. */
  aim: string;
  window: number;
  /** The level whose stat line is shown next to each candidate, to plan the next observation. */
  previewLevel: number;
  /** Also search every option combination for play times (slow). */
  tune: boolean;
}

export const emptyObservation = (): ObsForm => ({ level: 5, stats: [0, 0, 0, 0, 0, 0], evs: [0, 0, 0, 0, 0, 0], nature: '' });

export const DEFAULT_IDENTIFY: IdentifyState = {
  observations: [emptyObservation()], berry: 'any', aim: '', window: DEFAULT_WINDOW, previewLevel: 10, tune: false,
};

export const MAX_OBSERVATIONS = 2;

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const six = (v: unknown, lo: number, hi: number): number[] =>
  Array.isArray(v) && v.length === 6 && v.every((x) => typeof x === 'number' && Number.isFinite(x))
    ? (v as number[]).map((x) => clampInt(x, lo, hi)) : [0, 0, 0, 0, 0, 0];

function parseObs(raw: unknown): ObsForm {
  const r = isRecord(raw) ? raw : {};
  const nature = typeof r.nature === 'string' && natureIndex(r.nature) >= 0 ? NATURES[natureIndex(r.nature)]! : '';
  return {
    level: typeof r.level === 'number' && Number.isFinite(r.level) ? clampInt(r.level, 1, 100) : 5,
    stats: six(r.stats, 0, 999), evs: six(r.evs, 0, 255), nature,
  };
}

export function parseIdentify(raw: unknown): IdentifyState {
  const r = isRecord(raw) ? raw : {};
  const d = DEFAULT_IDENTIFY;
  const obs = Array.isArray(r.observations) ? r.observations.slice(0, MAX_OBSERVATIONS).map(parseObs) : [];
  const num = (v: unknown, lo: number, hi: number, def: number) => (typeof v === 'number' && Number.isFinite(v) ? clampInt(v, lo, hi) : def);
  return {
    observations: obs.length > 0 ? obs : [emptyObservation()],
    berry: r.berry === 'Salac' || r.berry === 'Ganlon' ? r.berry : 'any',
    aim: typeof r.aim === 'string' && /^[0-9a-fA-F]{0,4}$/.test(r.aim.trim()) ? r.aim.trim().toUpperCase() : d.aim,
    window: num(r.window, 0, 1000, d.window),
    previewLevel: num(r.previewLevel, 1, 100, d.previewLevel),
    tune: r.tune === true,
  };
}

/** The seed and play time of the last armed Run's aim, kept so Identify can compare a result with it. */
export interface LastAim { seed: number; frames: number }

export function parseLastAim(raw: unknown): LastAim | null {
  if (!isRecord(raw)) return null;
  const { seed, frames } = raw;
  if (typeof seed !== 'number' || typeof frames !== 'number' || !Number.isInteger(seed) || !Number.isInteger(frames)) return null;
  if (seed < 0 || seed > 0xffff || frames < 0) return null;
  return { seed, frames };
}

/** What the form means: observations that were entered (some stat > 0), turned into core observations. */
export function enteredObservations(s: IdentifyState): Observation[] {
  return s.observations.filter((o) => o.stats.some((v) => v > 0)).map((o) => ({
    level: o.level, stats: o.stats as unknown as Six, evs: o.evs as unknown as Six, nature: o.nature === '' ? undefined : o.nature,
  }));
}

/** The typed aim as a seed, or null when empty or not a 4 digit hex number. */
export const typedAim = (aim: string): number | null => (/^[0-9a-fA-F]{4}$/.test(aim.trim()) ? parseInt(aim.trim(), 16) : null);
