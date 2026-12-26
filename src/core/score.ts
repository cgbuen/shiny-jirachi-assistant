import { SHINY_SEEDS } from './shiny';
import { OUTCOMES } from './planner';

// The target score (SPEC 5.4b). A play time is judged by the chance a run ends on a shiny seed, not by how many of the
// 8 encounter outcomes it reaches, because the outcomes are not equally likely (Wingull is rare). An outcome the play
// time reaches counts in full. One it does not reach also counts in full when a nearby play time in the window reaches
// it (the Game Options card's re-aim), and the row says how many such re-aims it needs and how far the worst one moves the time.
// The time a re-aim takes (how far it moves the play time, plus a fixed cost for the hassle) is not part of the score. It goes
// into the ranking instead: attempts are ranked by shinies per minute of attempt, which is the score over the time one attempt takes.

// ---------- the encounter model ----------

/** Species bits: Zigzagoon, Wurmple, Wingull. Anything else (Poochyena and the rest) sets none. */
const ZIG = 1, WUR = 2, WING = 4;

/**
 * Chances of each outcome of a battle, as [species bit (0 when it is not one of the three), chance].
 * Ruby and Sapphire grass: Route 101 is Poochyena 10%, Zigzagoon 45%, Wurmple 45%. Route 103 is Poochyena 30%, Zigzagoon 60%, Wingull 10%.
 */
const ROUTE_101: readonly (readonly [number, number])[] = [[0, 0.10], [ZIG, 0.45], [WUR, 0.45]];
const ROUTE_103: readonly (readonly [number, number])[] = [[0, 0.30], [ZIG, 0.60], [WING, 0.10]];

/**
 * The grass on the way out, from the owner's count of the fewest grass tiles each route needs: 10 on Route 101 and 11 on Route 103,
 * each route one unbroken run of grass. The way back is not counted, because the ledges let the player skip the grass.
 * The game (pokeruby `StandardWildEncounter`) checks every step onto a grass tile. Stepping onto grass from a tile that is not grass
 * first passes a 60% roll, and then the route's rate of 20 (times 16, out of 2880) gives 320/2880 = 11.1% for the step.
 * So the entry step is 6.7% and each further grass step is 11.1%. The player's party has no ability or item that changes the rate.
 */
export const GRASS_TILES_101 = 10;
export const GRASS_TILES_103 = 11;
export const ENTRY_ROLL = 0.6;
export const STEP_ENCOUNTER_CHANCE = (20 * 16) / 2880;
/** The run needs this many battles in total (its extra delay was calibrated on 3). A shortfall is topped up on Route 101. */
export const REQUIRED_BATTLES = 3;

/** The chance of each number of battles (index = count) over a run of `tiles` grass tiles, one entry step and the rest ordinary steps. */
export function battleCountChances(tiles: number): number[] {
  const steps = [ENTRY_ROLL * STEP_ENCOUNTER_CHANCE, ...Array<number>(tiles - 1).fill(STEP_ENCOUNTER_CHANCE)];
  let dist = [1];
  for (const p of steps) {
    const next = new Array<number>(dist.length + 1).fill(0);
    dist.forEach((q, k) => { next[k] = next[k]! + q * (1 - p); next[k + 1] = next[k + 1]! + q * p; });
    dist = next;
  }
  return dist;
}

/** Chances of seeing each set of species (a bit mask) after `n` battles on a route, starting from `from`. */
function afterBattles(from: ReadonlyMap<number, number>, n: number, route: readonly (readonly [number, number])[]): Map<number, number> {
  let cur = new Map(from);
  for (let i = 0; i < n; i++) {
    const next = new Map<number, number>();
    for (const [seen, p] of cur) for (const [bit, chance] of route) next.set(seen | bit, (next.get(seen | bit) ?? 0) + p * chance);
    cur = next;
  }
  return cur;
}

/** How likely each of the 8 outcomes is, in `OUTCOMES` order. They add up to 1. */
function outcomeWeights(): number[] {
  const bySeen = new Map<number, number>();
  const n101 = battleCountChances(GRASS_TILES_101), n103 = battleCountChances(GRASS_TILES_103);
  n101.forEach((p101, k101) => n103.forEach((p103, k103) => {
    const topUp = Math.max(0, REQUIRED_BATTLES - k101 - k103);
    const seen101 = afterBattles(new Map([[0, 1]]), k101 + topUp, ROUTE_101);
    const seen = afterBattles(seen101, k103, ROUTE_103);
    for (const [mask, q] of seen) bySeen.set(mask, (bySeen.get(mask) ?? 0) + p101 * p103 * q);
  }));
  return OUTCOMES.map((o) => bySeen.get((o.zigzagoon ? ZIG : 0) | (o.wurmple ? WUR : 0) | (o.wingull ? WING : 0)) ?? 0);
}

/** The chance of each outcome, in `OUTCOMES` order. */
export const OUTCOME_WEIGHTS: readonly number[] = outcomeWeights();

// ---------- the score ----------

/** The time one attempt costs besides the play time: the TID takes about a minute. In frames at 60 a second. */
export const ATTEMPT_OVERHEAD_FRAMES = 3600;
/**
 * What one re-aim costs on top of how far it moves the play time: the attention to redo the options in time, and the chance of
 * missing it. A judgment call (30 seconds). Without it a row needing four re-aims two seconds earlier would outrank a row needing none.
 */
export const REAIM_PENALTY_FRAMES = 1800;
/** A score at or above this is Great, and no other starter or clock is offered. At or above `SCORE_GOOD` it is Good. */
export const SCORE_GREAT = 95;
export const SCORE_GOOD = 80;
/** Outcomes less likely than this are not counted in "needs a re-aim" (the score still has them). Poochyena-only is about 1%. */
const MIN_COUNTED_WEIGHT = 0.01;

export type ScoreBand = 'great' | 'good' | 'risky';
export const bandOf = (score: number): ScoreBand => (score >= SCORE_GREAT ? 'great' : score >= SCORE_GOOD ? 'good' : 'risky');

/** What the score needs from a scored play time: where it is and, per outcome (in `OUTCOMES` order), which shiny seeds it reaches. */
export interface MaskedRow { frames: number; masks: readonly number[] }

export interface Quality {
  /** The chance (0 to 100) that the run ends on a shiny seed, counting a re-aim as a hit. */
  score: number;
  /** The chance (0 to 1) the run works: the outcomes it reaches, each also needing the player not to faint. Equals score / 100 with no faint chances. */
  success: number;
  /** Runs that work per minute of attempt: `success` over the attempt's time, for ranking. */
  rate: number;
  /** Outcomes (of the likely ones) that need a re-aim, and how many frames the worst re-aim moves the play time. */
  reaims: number;
  worstShift: number;
  /** Likely outcomes with no play time in the window that reaches them: a miss for good. */
  misses: number;
}

/** The nearest value to `f` in a sorted list (the earlier on a tie), or null when the list is empty. */
function nearest(sorted: readonly number[], f: number): number | null {
  if (sorted.length === 0) return null;
  let lo = 0, hi = sorted.length;
  while (lo < hi) { const mid = (lo + hi) >>> 1; if (sorted[mid]! < f) lo = mid + 1; else hi = mid; }
  const after = lo < sorted.length ? sorted[lo]! : null, before = lo > 0 ? sorted[lo - 1]! : null;
  if (after === null) return before;
  if (before === null) return after;
  return f - before <= after - f ? before : after;
}

/**
 * The quality of every row, in the rows' order. `seedBit` is a shiny seed's place in `SHINY_SEEDS` (the nature the user wants), or
 * null for any shiny seed. A re-aim can only go to a play time at or after `notBefore` (the clock has passed the earlier ones).
 * `faint` is the chance of fainting per outcome (`OUTCOMES` order), when it is known: it lowers `success` and the rank, not `score`.
 */
export function rowQualities(rows: readonly MaskedRow[], seedBit: number | null, notBefore: number, faint?: readonly number[]): Quality[] {
  const want = seedBit === null ? (1 << SHINY_SEEDS.length) - 1 : 1 << seedBit;
  const hits: number[][] = OUTCOMES.map(() => []);
  for (const r of rows) if (r.frames >= notBefore) for (let o = 0; o < OUTCOMES.length; o++) if ((r.masks[o]! & want) !== 0) hits[o]!.push(r.frames);
  for (const h of hits) h.sort((a, b) => a - b);

  return rows.map((r) => {
    let score = 0, ok = 0, expected = 0, reaims = 0, misses = 0, worstShift = 0;
    for (let o = 0; o < OUTCOMES.length; o++) {
      const w = OUTCOME_WEIGHTS[o]!;
      const counted = w >= MIN_COUNTED_WEIGHT;
      const alive = 1 - (faint?.[o] ?? 0);
      if ((r.masks[o]! & want) !== 0) { score += w; ok += w * alive; expected += w * r.frames; continue; }
      const to = nearest(hits[o]!, r.frames);
      if (to === null) { expected += w * r.frames; if (counted) misses++; continue; }
      score += w; ok += w * alive; expected += w * (to + REAIM_PENALTY_FRAMES);
      if (counted) { reaims++; worstShift = Math.max(worstShift, Math.abs(to - r.frames)); }
    }
    const pct = score * 100;
    return { score: pct, success: ok, rate: ok / (1 + expected / ATTEMPT_OVERHEAD_FRAMES), reaims, worstShift, misses };
  });
}

/** The rows with their quality attached. */
export function withQuality<T extends MaskedRow>(rows: readonly T[], seedBit: number | null, notBefore: number, faint?: readonly number[]): (T & Quality)[] {
  const q = rowQualities(rows, seedBit, notBefore, faint);
  return rows.map((r, i) => ({ ...r, ...q[i]! }));
}

/**
 * Best first: the most shinies per minute of attempt, then the earlier play time. Rows scoring below `minScore` are left out
 * (the whole-number score, as shown).
 */
export function rankByRate<T extends { frames: number } & Quality>(rows: readonly T[], minScore = 0): T[] {
  return rows
    .filter((r) => Math.floor(r.score + 1e-9) >= minScore)
    .sort((a, b) => b.rate - a.rate || a.frames - b.frames);
}
