import type { Character, Clock, Gender, Starter } from './checksum';
import { scoreWindow, type Progress, type ScoredTarget, type Technique } from './planner';
import { faintByOutcome, faintChance, riskLevel } from './risk';
import { SCORE_GREAT, rankByRate, withQuality, type MaskedRow, type Quality } from './score';

// The path finder (SPEC 5.4a). Once the TID and SID are known, score the preferred starter and clock over
// the planning window. If its overall risk is Low, that is the path. Otherwise rank
// the other starter and clock combinations. Name and gender are fixed in the game and never varied.

export const STARTERS: readonly Starter[] = ['Treecko', 'Torchic', 'Mudkip'];
export const CLOCKS: readonly Clock[] = ['XX:00', 'XX:01-59', '00:00'];

/** The rival takes the starter that beats yours. */
export const RIVAL_STARTER: Record<Starter, Starter> = { Mudkip: 'Treecko', Torchic: 'Mudkip', Treecko: 'Torchic' };

/** How easy the clock is to set, lower is easier (XX:00 is just proceeding, 00:00 is more tedious to set precisely). */
const CLOCK_EASE: Record<Clock, number> = { 'XX:00': 0, 'XX:01-59': 1, '00:00': 2 };

/** One starter and clock combination summarised over a window. `T` is the row type (full or light). */
export interface Summary<T extends MaskedRow> {
  starter: Starter;
  clock: Clock;
  rival: Starter;
  /** 00:00 is more tedious to set precisely than the others. */
  hardClock: boolean;
  /** The top-ranked reachable target (the most shinies per minute of attempt, then earlier), or null when none has any nudge. */
  best: (T & Quality) | null;
  /** The best target's score (0 to 100), or 0 with no target. */
  score: number;
  /** The chance (0 to 1) the run works with the best target: reaching a shiny and not fainting. 0 with no target. */
  success: number;
  /** The chance (0 to 1) of fainting during the run with this starter, or 0 when the gender is not given. */
  faint: number;
  /** True when the best target scores Great (path risk Low). Alternatives are offered by overall risk instead (`needsAlternatives`). */
  great: boolean;
}
export type PathOption = Summary<ScoredTarget>;

/**
 * Summarise the scored play times of one combination: only play times at or after `notBefore` count as
 * reachable, and a re-aim can only go to one of them. Pure, so the Run screen re-evaluates it as the stopwatch moves without re-scoring.
 */
export function summarize<T extends MaskedRow>(starter: Starter, clock: Clock, scored: readonly T[], notBefore: number, gender?: Gender): Summary<T> {
  const faint = gender === undefined ? undefined : faintByOutcome(gender, starter);
  const best = rankByRate(withQuality(scored.filter((r) => r.frames >= notBefore), null, notBefore, faint))[0] ?? null;
  const score = best?.score ?? 0;
  return {
    starter, clock, rival: RIVAL_STARTER[starter], hardClock: clock === '00:00', best, score, success: best?.success ?? 0,
    faint: gender === undefined ? 0 : faintChance(gender, starter), great: score >= SCORE_GREAT,
  };
}

/**
 * True when a combination's overall risk (the path missing a shiny frame or the starter fainting) is not Low, so the other
 * starters and clocks are worth scoring and showing. A weak path or a risky starter both count (SPEC 5.4c).
 */
export const needsAlternatives = (s: { success: number }): boolean => riskLevel(1 - s.success) !== 'low';

export interface PathResult {
  preferred: PathOption;
  /** True when the preferred starter and clock have a Low overall risk, so no alternatives are offered. */
  ok: boolean;
  /** The other combinations, best first. Empty when the preferred path is fine. */
  alternatives: PathOption[];
}

export interface PathWindow {
  /** Inclusive play-time range to search, in frames. */
  lo: number;
  hi: number;
  /** A target is reachable only at or after this play time (cue span plus 3s ahead of now, which the caller works out). */
  notBefore: number;
}

/** Score one starter and clock combination. */
export function* scoreCombo(c: Character, starter: Starter, clock: Clock, w: PathWindow): Generator<Progress, PathOption> {
  const variant: Character = { ...c, starter, clock };
  const scored = yield* scoreWindow(variant, Math.max(w.lo, w.notBefore), w.hi);
  return summarize(starter, clock, scored, w.notBefore, c.gender);
}

/** Alternatives order: the run most likely to work (whole percents), clock easier, then the earlier best target. */
export function rankOptions<T extends MaskedRow>(options: readonly Summary<T>[]): Summary<T>[] {
  const shown = (o: Summary<T>) => Math.floor(o.success * 100 + 1e-9);
  return [...options].sort((a, b) =>
    shown(b) - shown(a) || CLOCK_EASE[a.clock] - CLOCK_EASE[b.clock]
    || (a.best?.frames ?? Infinity) - (b.best?.frames ?? Infinity)
    || STARTERS.indexOf(a.starter) - STARTERS.indexOf(b.starter));
}

/**
 * Score the preferred combination (the character's starter and clock). If its overall risk is Low the
 * result has no alternatives. Otherwise all eight other combinations are scored and ranked. It yields progress.
 * The app scores one combination at a time through `scoreCombo` in the plan worker, so this whole-run form is what the tests use.
 */
export function* findPath(c: Character, w: PathWindow): Generator<Progress, PathResult> {
  const combos = STARTERS.flatMap((s) => CLOCKS.map((k) => [s, k] as const));
  const total = combos.length;
  let done = 0;
  const run = function* (s: Starter, k: Clock): Generator<Progress, PathOption> {
    const g = scoreCombo(c, s, k, w);
    let step = g.next();
    while (!step.done) { yield { done: done * 1000 + step.value.done * (1000 / step.value.total), total: total * 1000 }; step = g.next(); }
    done++;
    return step.value;
  };
  const preferred = yield* run(c.starter, c.clock);
  if (!needsAlternatives(preferred)) return { preferred, ok: true, alternatives: [] };
  const others: PathOption[] = [];
  for (const [s, k] of combos) if (s !== c.starter || k !== c.clock) others.push(yield* run(s, k));
  return { preferred, ok: false, alternatives: rankOptions(others) };
}

/** The play-time window of the technique's planning minutes, in frames, with the reachability limit applied. */
export const windowFor = (t: Technique, notBefore = 0): PathWindow => ({
  lo: t.windowMinutes[0] * 3600, hi: t.windowMinutes[1] * 3600 + 3599, notBefore,
});

/** `reachable`: not too close to cue. `spaced`: the best row of its time bucket (every reachable row when there is no bucket). */
export interface ListEntry<T> { row: T; reachable: boolean; spaced: boolean }

/**
 * Every target row for the Target step, in this order: the last `maxGreyed` rows before `notBefore` (already too close to cue,
 * so the user sees what the clock took away), then the spaced rows, then the other reachable rows. `ranked` is best first
 * (best shinies per minute, then earliest), so the first row met in each time bucket of `bucketFrames` frames is that bucket's best:
 * those are the spaced rows, a spread across the window instead of consecutive frames of the same seconds. Buckets with no
 * row are skipped. With `bucketFrames` null every reachable row is spaced. Each group is in time order. No row is dropped
 * except older too-close ones, so the list keeps its length whatever the spacing.
 */
export function spacedList<T extends { frames: number }>(ranked: readonly T[], notBefore: number, bucketFrames: number | null, maxGreyed = 3): ListEntry<T>[] {
  const byTime = (x: T, y: T) => x.frames - y.frames;
  const later = ranked.filter((r) => r.frames >= notBefore);
  const best = new Set<T>();
  if (bucketFrames === null) later.forEach((r) => best.add(r));
  else {
    const seen = new Set<number>();
    for (const r of later) { const k = Math.floor(r.frames / bucketFrames); if (!seen.has(k)) { seen.add(k); best.add(r); } }
  }
  const greyed = ranked.filter((r) => r.frames < notBefore).sort(byTime).slice(-maxGreyed);
  return [
    ...greyed.map((row) => ({ row, reachable: false, spaced: false })),
    ...later.filter((r) => best.has(r)).sort(byTime).map((row) => ({ row, reachable: true, spaced: true })),
    ...later.filter((r) => !best.has(r)).sort(byTime).map((row) => ({ row, reachable: true, spaced: false })),
  ];
}
