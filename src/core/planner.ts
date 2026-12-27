import { MAX_FRAMES, type Character } from './checksum';
import type { RiskLevel } from './risk';
import { SHINY_SEEDS, allVariants, isShinySeed, scanVariant, variantBase, variantKey, type OptionVariant } from './shiny';
import { clampInt } from './u32';

// The planner core (SPEC 5.4a). Everything aims at the nine shiny seeds. The three optional species give
// eight encounter outcomes. For each play time and outcome the nudge is a set of the six game options that
// lands the checksum on a shiny seed. Every option may be set to any value, so any combination can be a nudge.
// When several work, the one with the lowest stable key is shown.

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

/** What the planner needs from Settings (SPEC 5.4a). */
export interface Technique {
  /** The riskiest overall risk a target may have to be listed (SPEC 5.4c). 'high' leaves out none. */
  maxRisk: RiskLevel;
  /** Planning window in whole minutes, inclusive. */
  windowMinutes: readonly [number, number];
}

export const DEFAULT_TECHNIQUE: Technique = {
  maxRisk: 'high',
  windowMinutes: [7, 10],
};

/** The options a new character starts with (the Run's character, the Calculator's "Load from Run"). Not game defaults. */
export const START_OPTIONS: OptionVariant = { textSpeed: 'Fast', battleScene: 'Off', battleStyle: 'Set', sound: 'Stereo', buttonMode: 'L=A', frameType: 10 };

interface Allowed { variant: OptionVariant; key: string }

/** Every option combination (all six options may be set freely), in a stable order. Built once. */
let variantList: Allowed[] | null = null;
function allowedVariants(): Allowed[] {
  variantList ??= allVariants().map((v) => ({ variant: v, key: variantKey(v) }));
  return variantList;
}

export interface Nudge {
  frames: number;
  seed: number;
  variant: OptionVariant;
}

export interface Progress { done: number; total: number }

/** One shiny seed, several, or (undefined) any. */
export type Want = number | readonly number[] | undefined;
const isWanted = (seed: number, want: Want): boolean =>
  want === undefined || (typeof want === 'number' ? seed === want : want.includes(seed));

/** A shiny seed's place in `SHINY_SEEDS` (its bit in the masks of `bestNudges`). */
const SEED_INDEX = new Map<number, number>(SHINY_SEEDS.map((s, i) => [s, i]));

/**
 * The best nudge for every play time in `[lo, hi]` (inclusive, clamped) that has one, for one outcome.
 * Best = the lowest stable variant key among the combinations that land on a shiny seed. Yields after each variant.
 */
export function* bestNudges(
  c: Character, o: Outcome, lo: number, hi: number,
  /** Only nudges that land on these shiny seeds (the natures the user wants). */
  want?: Want,
  /** Filled with, per play time, which shiny seeds any option combination reaches (bit i is `SHINY_SEEDS[i]`), wanted or not. */
  reached?: Map<number, number>,
): Generator<Progress, Map<number, Nudge>> {
  const from = Math.max(0, clampInt(lo, -1e9, 1e9)), to = Math.min(MAX_FRAMES, clampInt(hi, -1e9, 1e9));
  const result = new Map<number, Nudge>();
  if (from > to) return result;
  const oc = withOutcome(c, o);
  const allowed = allowedVariants();
  const keys = new Map<number, string>();
  for (let n = 0; n < allowed.length; n++) {
    const a = allowed[n]!;
    scanVariant(variantBase(oc, a.variant), from, to, (frames, seed) => {
      if (reached) reached.set(frames, (reached.get(frames) ?? 0) | (1 << SEED_INDEX.get(seed)!));
      if (!isWanted(seed, want)) return;
      const key = keys.get(frames);
      if (key === undefined || a.key < key) {
        result.set(frames, { frames, seed, variant: a.variant });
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

/** The best nudge at one play time for one outcome, or null. With `want`, only one that lands on a wanted shiny seed. */
export function bestNudgeAt(c: Character, o: Outcome, frames: number, want?: Want): Nudge | null {
  return finish(bestNudges(c, o, frames, frames, want)).get(frames) ?? null;
}

/**
 * The play time nearest to `frames` (by absolute difference, earlier on a tie) that is at least `notBefore`
 * and has a nudge for this outcome, or null. Used when the planned time has no nudge for a seen outcome.
 */
export function nearestNudgeTime(
  c: Character, o: Outcome, frames: number, notBefore: number,
  /** Give up beyond this many frames either side (keeps the page responsive when nothing is near). */
  maxDistance: number = MAX_FRAMES,
  /** Only nudges that land on these shiny seeds. */
  want?: Want,
): Nudge | null {
  const oc = withOutcome(c, o);
  const allowed = allowedVariants();
  const bases = allowed.map((a) => variantBase(oc, a.variant));
  const hitsAt = (p: number): Nudge | null => {
    if (p < Math.max(0, notBefore) || p > MAX_FRAMES) return null;
    const bits = ((Math.floor(p / 60) % 60) * 256 + Math.floor(p / 3600) + (p % 60) * 65536) >>> 0;
    let best: Nudge | null = null;
    let bestKey = '';
    for (let i = 0; i < allowed.length; i++) {
      const sum = (bases[i]! + bits) >>> 0;
      const seed = (((sum >>> 16) + (sum & 0xffff)) & 0xffff) >>> 0;
      if (!isShinySeed(seed) || !isWanted(seed, want)) continue;
      const a = allowed[i]!;
      if (best === null || a.key < bestKey) {
        best = { frames: p, seed, variant: a.variant };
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
export interface TargetRow { frames: number; coverage: number }

export interface ScoredTarget {
  frames: number;
  /** Covered outcomes, 0 to 8. Only play times with at least 1 are listed. */
  coverage: number;
  /** Per outcome, in OUTCOMES order: the best nudge, or null when there is none. */
  nudges: (Nudge | null)[];
  /**
   * Per shiny seed, in `SHINY_SEEDS` order: the outcomes (0 to 8) that some option combination takes to that seed. It counts every
   * combination, not only the best nudge, so it is exact for a player who wants that seed's nature (the best nudge may land on another).
   */
  seedCoverage: number[];
  /** Per outcome, in OUTCOMES order: bit i is set when some option combination takes it to `SHINY_SEEDS[i]` (0: no nudge at all). */
  masks: number[];
}

/**
 * Score every play time in the window against all eight outcomes. Yields progress over all of them. With `want`, the other
 * shiny seeds do not count at all: they are left out of the nudges, the masks and so the list.
 */
export function* scoreWindow(c: Character, lo: number, hi: number, want?: Want): Generator<Progress, ScoredTarget[]> {
  const allowedBits = SHINY_SEEDS.reduce((m, seed, bit) => (isWanted(seed, want) ? m | (1 << bit) : m), 0);
  const perOutcome: Map<number, Nudge>[] = [];
  const reachedBy: Map<number, number>[] = [];
  let doneBefore = 0, per = 0;
  for (let i = 0; i < OUTCOMES.length; i++) {
    const reached = new Map<number, number>();
    reachedBy.push(reached);
    const g = bestNudges(c, OUTCOMES[i]!, lo, hi, want, reached);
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
    const masks = reachedBy.map((m) => (m.get(f) ?? 0) & allowedBits);
    const seedCoverage = SHINY_SEEDS.map((_, bit) => masks.reduce((n, m) => n + ((m >>> bit) & 1), 0));
    out.push({ frames: f, coverage: covered.length, nudges, seedCoverage, masks });
  }
  return out;
}
