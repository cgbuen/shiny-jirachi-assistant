import type { Character, Clock, Starter } from './checksum';
import { rankTargets, scoreWindow, type Progress, type ScoredTarget, type Technique } from './planner';

// The path finder (SPEC 5.4a). Once the TID and SID are known, score the preferred starter and clock over
// the planning window. If it has a reachable target with enough coverage, that is the path. Otherwise rank
// the other starter and clock combinations. Name and gender are fixed in the game and never varied.

export const STARTERS: readonly Starter[] = ['Treecko', 'Torchic', 'Mudkip'];
export const CLOCKS: readonly Clock[] = ['XX:00', 'XX:01-59', '00:00'];

/** The rival takes the starter that beats yours. */
export const RIVAL_STARTER: Record<Starter, Starter> = { Mudkip: 'Treecko', Torchic: 'Mudkip', Treecko: 'Torchic' };

/** How easy the clock is to set, lower is easier (XX:00 is just proceeding, 00:00 is hard to hit exactly). */
const CLOCK_EASE: Record<Clock, number> = { 'XX:00': 0, 'XX:01-59': 1, '00:00': 2 };

export interface PathOption {
  starter: Starter;
  clock: Clock;
  rival: Starter;
  /** 00:00 is hard to set exactly. */
  hardClock: boolean;
  /** The top-ranked reachable target (coverage, then worst, then earlier), or null when none has any nudge. */
  best: ScoredTarget | null;
  coverage: number;
  worst: number;
  /** The earliest reachable target with coverage at least the minimum, or null. */
  earliestGood: ScoredTarget | null;
  /** True when `earliestGood` exists. */
  meetsMinimum: boolean;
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
  /** A target is reachable only at or after this play time (cue span plus 3 s ahead of now; the caller works it out). */
  notBefore: number;
}

/** Score one starter and clock combination. */
export function* scoreCombo(c: Character, starter: Starter, clock: Clock, t: Technique, w: PathWindow): Generator<Progress, PathOption> {
  const variant: Character = { ...c, starter, clock };
  const scored = yield* scoreWindow(variant, t, Math.max(w.lo, w.notBefore), w.hi);
  const ranked = rankTargets(scored, 1);
  const best = ranked[0] ?? null;
  const good = scored.filter((s) => s.coverage >= t.minCoverage).sort((a, b) => a.frames - b.frames)[0] ?? null;
  return {
    starter, clock, rival: RIVAL_STARTER[starter], hardClock: clock === '00:00',
    best, coverage: best?.coverage ?? 0, worst: best?.worst ?? 0, earliestGood: good, meetsMinimum: good !== null,
  };
}

/** Alternatives order: coverage high, worst low, clock easier, then the earlier best target. */
export function rankOptions(options: readonly PathOption[]): PathOption[] {
  return [...options].sort((a, b) =>
    b.coverage - a.coverage || a.worst - b.worst || CLOCK_EASE[a.clock] - CLOCK_EASE[b.clock]
    || (a.best?.frames ?? Infinity) - (b.best?.frames ?? Infinity)
    || STARTERS.indexOf(a.starter) - STARTERS.indexOf(b.starter));
}

/**
 * Score the preferred combination (the character's starter and clock). If it meets the minimum coverage the
 * result has no alternatives; otherwise all eight other combinations are scored and ranked. Yields progress.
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
