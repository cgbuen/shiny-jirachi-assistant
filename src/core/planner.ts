import { MAX_FRAMES, type Character } from './checksum';
import {
  allVariants, changesBetween, isShinySeed, scanVariant, variantBase, variantKey,
  type OptionVariant,
} from './shiny';
import { clampInt } from './u32';

// The planner core (SPEC 5.4a). Everything aims at the nine shiny seeds. The three optional species give
// eight encounter outcomes; for each play time and outcome the *nudge* is the set of option changes, from
// the baseline options, that lands the checksum on a shiny seed with the fewest changes.

export interface Outcome { zigzagoon: boolean; wurmple: boolean; wingull: boolean; label: string }

const outcome = (zigzagoon: boolean, wurmple: boolean, wingull: boolean): Outcome => ({
  zigzagoon, wurmple, wingull,
  label: [zigzagoon && 'Zigzagoon', wurmple && 'Wurmple', wingull && 'Wingull'].filter(Boolean).join(' + ') || 'none',
});

/** The eight outcomes in the fixed display order set by the grass tables (SPEC 5.4a). */
export const OUTCOMES: readonly Outcome[] = [
  outcome(true, true, false), outcome(true, false, false), outcome(false, true, false), outcome(true, false, true),
  outcome(true, true, true), outcome(false, true, true), outcome(false, false, true), outcome(false, false, false),
];

export const withOutcome = (c: Character, o: Outcome): Character =>
  ({ ...c, seenZigzagoon: o.zigzagoon, seenWurmple: o.wurmple, seenWingull: o.wingull });

export type OptionKey = keyof OptionVariant;
export const OPTION_KEYS: readonly OptionKey[] = ['textSpeed', 'battleScene', 'battleStyle', 'sound', 'buttonMode', 'frameType'];

/** The owner's routine (SPEC 5.4a), all editable in Settings. */
export interface Technique {
  baseline: OptionVariant;
  /** Per option: the Nudge may change it. */
  mayChange: Record<OptionKey, boolean>;
  /** The most option changes that count as a usable nudge. */
  nudgeLimit: number;
  /** Fewest covered outcomes (of 8) for a target to count as a good path. */
  minCoverage: number;
  /** Planning window in whole minutes, inclusive. */
  windowMinutes: readonly [number, number];
}

export const DEFAULT_TECHNIQUE: Technique = {
  baseline: { textSpeed: 'Fast', battleScene: 'Off', battleStyle: 'Set', sound: 'Stereo', buttonMode: 'L=A', frameType: 10 },
  mayChange: { textSpeed: true, battleScene: true, battleStyle: true, sound: true, buttonMode: true, frameType: true },
  nudgeLimit: 3,
  minCoverage: 4,
  windowMinutes: [5, 15],
};

/** Number of options that differ (a frame type move of any size is one change). */
export const changeCount = (from: OptionVariant, to: OptionVariant): number =>
  OPTION_KEYS.reduce((n, k) => n + (from[k] === to[k] ? 0 : 1), 0);

interface Allowed { variant: OptionVariant; count: number; key: string; changes: string[] }

/** Variants reachable from the baseline: only allowed options differ, with at most `maxChanges` changes. */
function allowedVariants(t: Technique, maxChanges: number): Allowed[] {
  const out: Allowed[] = [];
  for (const v of allVariants()) {
    if (OPTION_KEYS.some((k) => !t.mayChange[k] && v[k] !== t.baseline[k])) continue;
    const count = changeCount(t.baseline, v);
    if (count > maxChanges) continue;
    out.push({ variant: v, count, key: variantKey(v), changes: changesBetween(t.baseline, v) });
  }
  return out;
}

export interface Nudge {
  frames: number;
  seed: number;
  variant: OptionVariant;
  /** Number of option changes from the baseline. 0 = the baseline already hits. */
  count: number;
  changes: string[];
}

const better = (a: { count: number; key: string }, b: { count: number; key: string }): boolean =>
  a.count < b.count || (a.count === b.count && a.key < b.key);

export interface Progress { done: number; total: number }

/**
 * The best nudge for every play time in `[lo, hi]` (inclusive, clamped) that has one, for one outcome.
 * Best = fewest changes from the baseline, then the stable variant key. Only nudges with at most
 * `maxChanges` changes are considered (default: the nudge limit). Yields after each variant.
 */
export function* bestNudges(
  c: Character, o: Outcome, t: Technique, lo: number, hi: number, maxChanges: number = t.nudgeLimit,
): Generator<Progress, Map<number, Nudge>> {
  const from = Math.max(0, clampInt(lo, -1e9, 1e9)), to = Math.min(MAX_FRAMES, clampInt(hi, -1e9, 1e9));
  const result = new Map<number, Nudge>();
  if (from > to) return result;
  const oc = withOutcome(c, o);
  const allowed = allowedVariants(t, maxChanges);
  const keys = new Map<number, string>();
  for (let n = 0; n < allowed.length; n++) {
    const a = allowed[n]!;
    scanVariant(variantBase(oc, a.variant), from, to, (frames, seed) => {
      const cur = result.get(frames);
      if (cur === undefined || better(a, { count: cur.count, key: keys.get(frames)! })) {
        result.set(frames, { frames, seed, variant: a.variant, count: a.count, changes: a.changes });
        keys.set(frames, a.key);
      }
    });
    yield { done: n + 1, total: allowed.length };
  }
  return result;
}

const finish = <T>(g: Generator<Progress, T>): T => {
  let s = g.next();
  while (!s.done) s = g.next();
  return s.value;
};

/** The best nudge at one play time for one outcome, or null. */
export function bestNudgeAt(c: Character, o: Outcome, t: Technique, frames: number, maxChanges: number = t.nudgeLimit): Nudge | null {
  return finish(bestNudges(c, o, t, frames, frames, maxChanges)).get(frames) ?? null;
}

/**
 * The play time nearest to `frames` (by absolute difference, earlier on a tie) that is at least `notBefore`
 * and has a nudge for this outcome, or null. Used when the planned time has no nudge for a seen outcome.
 */
export function nearestNudgeTime(
  c: Character, o: Outcome, t: Technique, frames: number, notBefore: number, maxChanges: number = t.nudgeLimit,
  /** Give up beyond this many frames either side (keeps the page responsive when nothing is near). */
  maxDistance: number = MAX_FRAMES,
): Nudge | null {
  const oc = withOutcome(c, o);
  const allowed = allowedVariants(t, maxChanges);
  const bases = allowed.map((a) => variantBase(oc, a.variant));
  const hitsAt = (p: number): Nudge | null => {
    if (p < Math.max(0, notBefore) || p > MAX_FRAMES) return null;
    const bits = ((Math.floor(p / 60) % 60) * 256 + Math.floor(p / 3600) + (p % 60) * 65536) >>> 0;
    let best: Nudge | null = null;
    let bestKey = '';
    for (let i = 0; i < allowed.length; i++) {
      const sum = (bases[i]! + bits) >>> 0;
      const seed = (((sum >>> 16) + (sum & 0xffff)) & 0xffff) >>> 0;
      if (!isShinySeed(seed)) continue;
      const a = allowed[i]!;
      if (best === null || better(a, { count: best.count, key: bestKey })) {
        best = { frames: p, seed, variant: a.variant, count: a.count, changes: a.changes };
        bestKey = a.key;
      }
    }
    return best;
  };
  const start = clampInt(frames, 0, MAX_FRAMES);
  for (let d = 0; d <= maxDistance; d++) {
    const early = d === 0 ? null : hitsAt(start - d);
    if (early) return early;
    const late = hitsAt(start + d);
    if (late) return late;
    if (start - d < 0 && start + d > MAX_FRAMES) break;
  }
  return null;
}

/** What ranking needs from a scored play time. */
export interface TargetRow { frames: number; coverage: number; worst: number }

export interface ScoredTarget {
  frames: number;
  /** Covered outcomes, 0 to 8. Only play times with at least 1 are listed. */
  coverage: number;
  /** The largest best-nudge change count among the covered outcomes. */
  worst: number;
  /** Per outcome, in OUTCOMES order: the best nudge, or null when there is none within the limit. */
  nudges: (Nudge | null)[];
}

/** Score every play time in the window against all eight outcomes. Yields progress over all of them. */
export function* scoreWindow(c: Character, t: Technique, lo: number, hi: number): Generator<Progress, ScoredTarget[]> {
  const perOutcome: Map<number, Nudge>[] = [];
  let doneBefore = 0, per = 0;
  for (let i = 0; i < OUTCOMES.length; i++) {
    const g = bestNudges(c, OUTCOMES[i]!, t, lo, hi);
    let s = g.next();
    while (!s.done) { per = s.value.total; yield { done: doneBefore + s.value.done, total: per * OUTCOMES.length }; s = g.next(); }
    doneBefore += per;
    perOutcome.push(s.value);
  }
  const frames = new Set<number>();
  for (const m of perOutcome) for (const f of m.keys()) frames.add(f);
  const out: ScoredTarget[] = [];
  for (const f of frames) {
    const nudges = perOutcome.map((m) => m.get(f) ?? null);
    const covered = nudges.filter((n): n is Nudge => n !== null);
    out.push({ frames: f, coverage: covered.length, worst: Math.max(...covered.map((n) => n.count)), nudges });
  }
  return out;
}

/** Coverage high, then worst low, then earlier time. Play times are unique, so the order is total. */
export function rankTargets<T extends TargetRow>(scored: readonly T[], minCoverage = 1): T[] {
  return scored
    .filter((s) => s.coverage >= minCoverage)
    .sort((a, b) => b.coverage - a.coverage || a.worst - b.worst || a.frames - b.frames);
}

/** Convenience: score, then rank, a whole-minute window. */
export function planTargets(c: Character, t: Technique): ScoredTarget[] {
  const [a, b] = t.windowMinutes;
  return rankTargets(finish(scoreWindow(c, t, a * 3600, b * 3600 + 3599)), t.minCoverage);
}
