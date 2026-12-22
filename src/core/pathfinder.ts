import type { Character, Clock, Starter } from './checksum';
import { rankTargets, scoreWindow, type Progress, type ScoredTarget, type TargetRow, type Technique } from './planner';

// The path finder (SPEC 5.4a). Once the TID and SID are known, score the preferred starter and clock over
// the planning window. If it has a reachable target with enough coverage, that is the path. Otherwise rank
// the other starter and clock combinations. Name and gender are fixed in the game and never varied.

export const STARTERS: readonly Starter[] = ['Treecko', 'Torchic', 'Mudkip'];
export const CLOCKS: readonly Clock[] = ['XX:00', 'XX:01-59', '00:00'];

/** The rival takes the starter that beats yours. */
export const RIVAL_STARTER: Record<Starter, Starter> = { Mudkip: 'Treecko', Torchic: 'Mudkip', Treecko: 'Torchic' };

/** How easy the clock is to set, lower is easier (XX:00 is just proceeding, 00:00 is hard to hit exactly). */
const CLOCK_EASE: Record<Clock, number> = { 'XX:00': 0, 'XX:01-59': 1, '00:00': 2 };

/** One starter and clock combination summarised over a window. `T` is the row type (full or light). */
export interface Summary<T extends TargetRow> {
  starter: Starter;
  clock: Clock;
  rival: Starter;
  /** 00:00 is hard to set exactly. */
  hardClock: boolean;
  /** The top-ranked reachable target (coverage, then earlier), or null when none has any nudge. */
  best: T | null;
  coverage: number;
  /** The earliest reachable target with coverage at least the minimum, or null. */
  earliestGood: T | null;
  /** True when `earliestGood` exists. */
  meetsMinimum: boolean;
}
export type PathOption = Summary<ScoredTarget>;

/**
 * Summarise the scored play times of one combination: only play times at or after `notBefore` count as
 * reachable. Pure, so the Run screen re-evaluates it as the stopwatch moves without re-scoring.
 */
export function summarize<T extends TargetRow>(starter: Starter, clock: Clock, scored: readonly T[], t: Technique, notBefore: number): Summary<T> {
  const reachable = scored.filter((r) => r.frames >= notBefore);
  const best = rankTargets(reachable, 1)[0] ?? null;
  const good = reachable.filter((s) => s.coverage >= t.minCoverage).sort((a, b) => a.frames - b.frames)[0] ?? null;
  return {
    starter, clock, rival: RIVAL_STARTER[starter], hardClock: clock === '00:00',
    best, coverage: best?.coverage ?? 0, earliestGood: good, meetsMinimum: good !== null,
  };
}

export interface PathResult {
  preferred: PathOption;
  /** True when the preferred starter and clock have a reachable target at the minimum coverage. */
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
export function* scoreCombo(c: Character, starter: Starter, clock: Clock, t: Technique, w: PathWindow): Generator<Progress, PathOption> {
  const variant: Character = { ...c, starter, clock };
  const scored = yield* scoreWindow(variant, Math.max(w.lo, w.notBefore), w.hi);
  return summarize(starter, clock, scored, t, w.notBefore);
}

/** Alternatives order: coverage high, clock easier, then the earlier best target. */
export function rankOptions<T extends TargetRow>(options: readonly Summary<T>[]): Summary<T>[] {
  return [...options].sort((a, b) =>
    b.coverage - a.coverage || CLOCK_EASE[a.clock] - CLOCK_EASE[b.clock]
    || (a.best?.frames ?? Infinity) - (b.best?.frames ?? Infinity)
    || STARTERS.indexOf(a.starter) - STARTERS.indexOf(b.starter));
}

/**
 * Score the preferred combination (the character's starter and clock). If it meets the minimum coverage the
 * result has no alternatives. Otherwise all eight other combinations are scored and ranked. It yields progress.
 * The app scores one combination at a time through `scoreCombo` in the plan worker, so this whole-run form is what the tests use.
 */
export function* findPath(c: Character, t: Technique, w: PathWindow): Generator<Progress, PathResult> {
  const combos = STARTERS.flatMap((s) => CLOCKS.map((k) => [s, k] as const));
  const total = combos.length;
  let done = 0;
  const run = function* (s: Starter, k: Clock): Generator<Progress, PathOption> {
    const g = scoreCombo(c, s, k, t, w);
    let step = g.next();
    while (!step.done) { yield { done: done * 1000 + step.value.done * (1000 / step.value.total), total: total * 1000 }; step = g.next(); }
    done++;
    return step.value;
  };
  const preferred = yield* run(c.starter, c.clock);
  if (preferred.meetsMinimum) return { preferred, ok: true, alternatives: [] };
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
 * (most coverage, then earliest), so the first row met in each time bucket of `bucketFrames` frames is that bucket's best:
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
