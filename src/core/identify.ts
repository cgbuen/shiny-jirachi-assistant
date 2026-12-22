import type { Character } from './checksum';
import { spreadOf, type Berry, type Spread } from './jirachi';
import { NATURES, STATS, natureEffect, natureIndex } from './natures';
import type { Progress } from './planner';
import { allVariants, changesBetween, variantBase, variantOf } from './shiny';

// The Jirachi identifier (SPEC 5.10): which seeds could have produced an observed Jirachi. Stat formulas are
// the Gen III ones for base 100 in every stat (oracle: `Jirachi Identifier.py`, generalised to EVs).

export type Six = readonly [number, number, number, number, number, number];

export interface Observation {
  level: number;
  /** HP, Atk, Def, SpA, SpD, Spe as shown in the game. */
  stats: Six;
  /** EVs in the same order. */
  evs: Six;
  /** The displayed nature, if the player knows it. */
  nature?: string | undefined;
}

export const NO_EVS: Six = [0, 0, 0, 0, 0, 0];
const BASE = 100;

/** The six stats of a Jirachi with these IVs, EVs and nature index, at `level`. */
export function statsAt(ivs: Six, evs: Six, nature: number, level: number): number[] {
  const e = natureEffect(nature);
  return STATS.map((name, i) => {
    const core = Math.floor(((2 * BASE + ivs[i]! + Math.floor(evs[i]! / 4)) * level) / 100);
    if (name === 'HP') return core + level + 10;
    const plain = core + 5;
    if (e.up === name) return Math.floor((plain * 110) / 100);
    if (e.down === name) return Math.floor((plain * 90) / 100);
    return plain;
  });
}

/** A reason the observation cannot be used, or null. */
export function validateObservation(o: Observation): string | null {
  if (!Number.isInteger(o.level) || o.level < 1 || o.level > 100) return 'Level must be a whole number from 1 to 100.';
  if (o.stats.some((s) => !Number.isInteger(s) || s < 1 || s > 999)) return 'Every stat must be a whole number from 1 to 999.';
  if (o.evs.some((v) => !Number.isInteger(v) || v < 0 || v > 255)) return 'Every EV must be a whole number from 0 to 255.';
  if (o.evs.reduce((a, b) => a + b, 0) > 510) return 'EVs add up to more than 510.';
  if (o.nature !== undefined && o.nature.trim() !== '' && natureIndex(o.nature) < 0) return `"${o.nature}" is not a nature.`;
  return null;
}

let all: Spread[] | null = null;
/** The spread of every seed, built once. */
export const allSpreads = (): readonly Spread[] => (all ??= Array.from({ length: 65536 }, (_, s) => spreadOf(s)));

export function matches(s: Spread, o: Observation): boolean {
  if (o.nature !== undefined && o.nature.trim() !== '' && natureIndex(o.nature) !== NATURES.indexOf(s.nature)) return false;
  const got = statsAt(s.ivs, o.evs, NATURES.indexOf(s.nature), o.level);
  return got.every((v, i) => v === o.stats[i]);
}

/** Every seed whose Jirachi shows all of the observations, ascending by seed. The Identify tab filters by berry itself. */
export function findCandidates(observations: readonly Observation[]): Spread[] {
  if (observations.length === 0) return [];
  return allSpreads().filter((s) => observations.every((o) => matches(s, o)));
}

/** Distance between two seeds. One frame of play time moves the checksum by one step, and it wraps at 65536. */
export const seedDistance = (a: number, b: number): number => {
  const d = Math.abs((a & 0xffff) - (b & 0xffff));
  return Math.min(d, 65536 - d);
};

export const DEFAULT_WINDOW = 20;
/** A near miss only counts as support when a hit by luck is less likely than this. */
export const SUPPORT_LUCK = 0.05;

/** A candidate and how far it is from the aim: in `unit`, with the signed frames when measured by time. */
export interface NearEntry { spread: Spread; distance: number; /** Play time minus aimed time, when measured by time. */ shift?: number }

export interface NearTarget {
  /** Candidates within `window` of the aim, nearest first. */
  within: NearEntry[];
  /** The nearest candidate to the aim, whatever its distance, or null with none to measure. */
  nearest: NearEntry | null;
  /** Chance that at least this many fall in the window by luck: candidates * (2w+1) / 65536, capped at 1. */
  luck: number;
  window: number;
  /** What `distance` and `window` count: seed steps (checksum values), or frames of play time. */
  unit: 'seed steps' | 'frames';
  /** "supported": a candidate is within the window of the aim, and that would be unlikely by luck (under SUPPORT_LUCK). */
  supported: boolean;
}

const luckOf = (candidates: number, w: number) => Math.min(1, (candidates * (2 * w + 1)) / 65536);

function summarise(ranked: NearEntry[], candidates: number, window: number, unit: NearTarget['unit']): NearTarget {
  const w = Math.max(0, Math.floor(window));
  const within = ranked.filter((r) => r.distance <= w);
  const luck = luckOf(candidates, w);
  return { within, nearest: ranked[0] ?? null, window: w, unit, supported: within.length > 0 && luck < SUPPORT_LUCK, luck };
}

/**
 * Near the aimed seed, by seed distance. One frame is one step only inside a second, so a miss that crosses a
 * second boundary looks far (20 frames early can be 216 steps). Prefer `nearTargetByTime` when play times are known.
 */
export function nearTarget(candidates: readonly Spread[], aimSeed: number, window: number = DEFAULT_WINDOW): NearTarget {
  const ranked = candidates.map((spread) => ({ spread, distance: seedDistance(spread.seed, aimSeed) }))
    .sort((a, b) => a.distance - b.distance || a.spread.seed - b.spread.seed);
  return summarise(ranked, candidates.length, window, 'seed steps');
}

/**
 * Near the aimed time, by frames of play time. `shifts` holds each candidate's play time minus the aimed time
 * (its best play time: fewest option changes, then nearest). A candidate with no play time cannot be near. The luck
 * chance is the same formula: a window of 2w+1 frames holds 2w+1 seeds.
 */
export function nearTargetByTime(candidates: readonly Spread[], shifts: ReadonlyMap<number, number>, window: number = DEFAULT_WINDOW): NearTarget {
  const ranked = candidates.flatMap((spread) => {
    const shift = shifts.get(spread.seed);
    return shift === undefined ? [] : [{ spread, distance: Math.abs(shift), shift }];
  }).sort((a, b) => a.distance - b.distance || a.spread.seed - b.spread.seed);
  return summarise(ranked, candidates.length, window, 'frames');
}

export interface PlayTime {
  seed: number;
  frames: number;
  /** Option changes from the character's own options (empty when the options already match). */
  changes: string[];
}

/**
 * Put `item` into `list` (kept sorted by `cmp`, best first) unless the list already holds `limit` items that are all
 * at least as good. An item equal to ones already there goes after them, so the first found win a tie. The list never
 * grows past `limit`, which keeps a scan over thousands of candidates and 1,440 option variants from holding every hit.
 */
export function insertBest<T>(list: T[], item: T, limit: number, cmp: (a: T, b: T) => number): void {
  if (list.length >= limit && cmp(item, list[list.length - 1]!) >= 0) return;
  let lo = 0, hi = list.length;
  while (lo < hi) { const mid = (lo + hi) >>> 1; if (cmp(list[mid]!, item) <= 0) lo = mid + 1; else hi = mid; }
  list.splice(lo, 0, item);
  if (list.length > limit) list.pop();
}

/**
 * Play times whose checksum equals one of `seeds`, for this character (its options as set, or every option
 * combination with `tune`). Sorted by seed, then number of option changes, then time. `limitPerSeed` caps each list.
 * With `near` (a play time in frames) the last key is the distance from it instead of the time, so the cap keeps
 * the times closest to the one aimed at.
 */
export function* playTimesSteps(c: Character, seeds: readonly number[], tune: boolean, limitPerSeed = 20, near?: number): Generator<Progress, PlayTime[]> {
  const wanted = new Uint8Array(65536);
  for (const s of seeds) wanted[s & 0xffff] = 1;
  const current = variantOf(c);
  type Hit = PlayTime & { n: number; away: number };
  const best = new Map<number, Hit[]>(); // the best `limitPerSeed` hits of each seed so far
  const order = (a: Hit, b: Hit) => a.n - b.n || a.away - b.away || a.frames - b.frames;
  const variants = tune ? allVariants() : [current];
  for (const [n, v] of variants.entries()) {
    yield { done: n, total: variants.length };
    const base = variantBase(c, v);
    let changes: string[] | null = null;
    for (let m = 0; m < 60; m++) { // 60 minutes of 60 seconds of 60 frames is exactly MAX_FRAMES + 1
      for (let s = 0; s < 60; s++) {
        const part = (base + s * 256 + m) >>> 0;
        for (let f = 0; f < 60; f++) {
          const frames = m * 3600 + s * 60 + f;
          const sum = (part + f * 65536) >>> 0;
          const seed = (((sum >>> 16) + (sum & 0xffff)) & 0xffff) >>> 0;
          if (wanted[seed] === 1) {
            changes ??= changesBetween(current, v);
            let list = best.get(seed);
            if (list === undefined) best.set(seed, list = []);
            insertBest(list, { seed, frames, changes, n: changes.length, away: near === undefined ? 0 : Math.abs(frames - near) }, limitPerSeed, order);
          }
        }
      }
    }
  }
  return [...best.keys()].sort((x, y) => x - y).flatMap((seed) => best.get(seed)!.map(({ seed: sd, frames, changes }) => ({ seed: sd, frames, changes })));
}

/** The same list, computed in one go. The app runs `playTimesSteps` in a worker, so this is the form the tests compare it with. */
export function playTimesFor(c: Character, seeds: readonly number[], tune: boolean, limitPerSeed = 20, near?: number): PlayTime[] {
  const g = playTimesSteps(c, seeds, tune, limitPerSeed, near);
  let step = g.next();
  while (!step.done) step = g.next();
  return step.value;
}

/**
 * What the Jirachi's shininess must be, judged from its candidate seeds: false when none is shiny, true when
 * the picked one (or every one) is, and null when the stats fit both a shiny and a plain seed.
 */
export function loggedResult(candidates: readonly Spread[], pickedSeed: number | null): boolean | null {
  const picked = pickedSeed === null ? undefined : candidates.find((c) => c.seed === pickedSeed);
  if (picked) return picked.shiny;
  if (candidates.length === 0) return null;
  if (candidates.every((c) => c.shiny)) return true;
  return candidates.some((c) => c.shiny) ? null : false;
}

/** The log note: `Lv 5, berry, nature` on the first line (the berry only when it is known and no candidate is shown) and the stats on the second. */
export function observationNote(o: Observation, candidates: readonly Spread[], pickedSeed: number | null, berryFilter: 'any' | Berry, identified = false): string {
  const picked = pickedSeed === null ? undefined : candidates.find((c) => c.seed === pickedSeed);
  const shared = <T,>(values: readonly T[]): T | undefined => (values.length > 0 && values.every((v) => v === values[0]) ? values[0] : undefined);
  const typed = o.nature?.trim() ? o.nature.trim() : undefined;
  const nature = typed ?? picked?.nature ?? shared(candidates.map((c) => c.nature));
  // A log row that shows an identified candidate already gives its berry, so the note does not repeat it.
  const berry = identified ? undefined : picked?.berry ?? (berryFilter === 'any' ? shared(candidates.map((c) => c.berry)) : berryFilter);
  const head = [`Lv ${o.level}`, berry, nature].filter((x): x is string => x !== undefined && x !== '').join(', ');
  return `${head}\n${o.stats.join('/')}`;
}

/**
 * The Bias that would have put the last attempt on the aimed time. `shift` is the identified play time minus the aimed
 * time in frames (negative: the save was early), `used` the Bias that attempt ran with. A later cue needs a higher Bias,
 * so an early save raises it by the miss. Rounded to two places like the Settings field.
 */
export const suggestedBias = (shift: number, used: number): number => Math.round((used - shift) * 100) / 100;

/** The widest window (frames or seed steps) in which a hit among `candidates` still counts as support, or -1 for none. */
export const widestSupportedWindow = (candidates: number): number =>
  candidates <= 0 ? Infinity : Math.max(-1, Math.floor(((SUPPORT_LUCK * 65536) / candidates - 1) / 2 - 1e-9));
