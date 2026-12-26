import { describe, expect, it } from 'vitest';
import { OUTCOMES } from '../src/core/planner';
import {
  ATTEMPT_OVERHEAD_FRAMES, GRASS_TILES_101, GRASS_TILES_103, OUTCOME_WEIGHTS, SCORE_GOOD, SCORE_GREAT, STEP_ENCOUNTER_CHANCE, battleCountChances,
  bandOf, rankByRate, rowQualities, withQuality,
} from '../src/core/score';

const idx = (label: string) => OUTCOMES.findIndex((o) => o.label === label);
const ALL = 0b1;
/** A row reaching one seed (bit 0) on the given outcomes. */
const row = (frames: number, reach: readonly number[]) => ({ frames, masks: OUTCOMES.map((_, o) => (reach.includes(o) ? ALL : 0)) });
const EVERY = OUTCOMES.map((_, o) => o);

describe('grass battle model', () => {
  const mean = (d: number[]) => d.reduce((n, p, k) => n + k * p, 0);
  it('uses the game rate: 20 x 16 out of 2880 a step, with the entry step at 60% of that', () => {
    expect(STEP_ENCOUNTER_CHANCE).toBeCloseTo(1 / 9, 12);
    expect(battleCountChances(1)[1]).toBeCloseTo(0.6 / 9, 12);
  });
  it('gives the expected battles for the fewest grass tiles on each route', () => {
    expect(mean(battleCountChances(GRASS_TILES_101))).toBeCloseTo(0.6 / 9 + 9 / 9, 10); // 1.067
    expect(mean(battleCountChances(GRASS_TILES_103))).toBeCloseTo(0.6 / 9 + 10 / 9, 10); // 1.178
  });
  it('adds up to 1 and puts a fifth or more of runs at no battle on a route', () => {
    for (const t of [GRASS_TILES_101, GRASS_TILES_103]) {
      const d = battleCountChances(t);
      expect(d.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 12);
      expect(d[0]!).toBeGreaterThan(0.2);
    }
  });
});

describe('outcome weights', () => {
  it('add up to 1, in OUTCOMES order', () => {
    expect(OUTCOME_WEIGHTS).toHaveLength(OUTCOMES.length);
    expect(OUTCOME_WEIGHTS.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
  });
  it('make Wingull rare and Zigzagoon likely', () => {
    const seen = (f: (o: (typeof OUTCOMES)[number]) => boolean) => OUTCOMES.reduce((n, o, i) => n + (f(o) ? OUTCOME_WEIGHTS[i]! : 0), 0);
    expect(seen((o) => o.wingull)).toBeGreaterThan(0.08);
    expect(seen((o) => o.wingull)).toBeLessThan(0.16);
    expect(seen((o) => o.zigzagoon)).toBeGreaterThan(0.8);
    expect(seen((o) => o.wurmple)).toBeGreaterThan(0.6);
    expect(seen((o) => o.wurmple)).toBeLessThan(0.75);
  });
  it('rank the common outcomes first and seeing nothing last', () => {
    expect(OUTCOME_WEIGHTS[idx('Zigzagoon + Wurmple')]!).toBeGreaterThan(OUTCOME_WEIGHTS[idx('Zigzagoon')]!);
    expect(OUTCOME_WEIGHTS[idx('Zigzagoon')]!).toBeGreaterThan(OUTCOME_WEIGHTS[idx('Wurmple')]!);
    expect(OUTCOME_WEIGHTS[idx('none')]!).toBeLessThan(0.01);
  });
});

describe('row quality', () => {
  it('is 100 when every outcome is reached, with no re-aims', () => {
    const [q] = rowQualities([row(1000, EVERY)], null, 0);
    expect(q!.score).toBeCloseTo(100, 8);
    expect(q).toMatchObject({ reaims: 0, misses: 0, worstShift: 0 });
  });
  it('counts an outcome in full when a nearby play time reaches it, and counts the re-aim and its move', () => {
    const w = idx('Wurmple');
    const rows = [row(1000, EVERY.filter((o) => o !== w)), row(1090, [w])];
    const [a] = rowQualities(rows, null, 0);
    expect(a!.score).toBeCloseTo(100, 8);
    expect(a).toMatchObject({ reaims: 1, misses: 0, worstShift: 90 });
  });
  it('treats an outcome nothing in the window reaches as a miss', () => {
    const w = idx('Zigzagoon');
    const [q] = rowQualities([row(1000, EVERY.filter((o) => o !== w))], null, 0);
    expect(q!.misses).toBe(1);
    expect(q!.score).toBeCloseTo(100 - OUTCOME_WEIGHTS[w]! * 100, 8);
  });
  it('does not count or list the near-impossible outcomes in the re-aim and miss counts, but keeps them in the score', () => {
    const none = idx('none');
    const [q] = rowQualities([row(1000, EVERY.filter((o) => o !== none))], null, 0);
    expect(q!.misses).toBe(0);
    expect(q!.score).toBeCloseTo(100 - OUTCOME_WEIGHTS[none]! * 100, 8);
  });
  it('re-aims to the nearer play time, the earlier on a tie, and never to one before notBefore', () => {
    const w = idx('Wurmple');
    const base = EVERY.filter((o) => o !== w);
    const rows = [row(1000, base), row(940, [w]), row(1060, [w]), row(1500, [w])];
    expect(rowQualities(rows, null, 0)[0]).toMatchObject({ reaims: 1, worstShift: 60 }); // 940 and 1060 tie, the earlier is taken
    const late = rowQualities(rows, null, 1000)[0]!; // 940 has gone by
    expect(late.worstShift).toBe(60);
    expect(rowQualities([row(1000, base), row(940, [w]), row(1500, [w])], null, 1000)[0]!.worstShift).toBe(500);
  });
  it('scores one shiny seed alone when asked for it', () => {
    const rows = [{ frames: 1000, masks: OUTCOMES.map(() => 0b11) }, { frames: 2000, masks: OUTCOMES.map((_, o) => (o < 2 ? 0b10 : 0)) }];
    expect(rowQualities(rows, 0, 0)[0]!.score).toBeCloseTo(100, 8);
    const second = rowQualities(rows, 1, 0);
    expect(second[1]!.misses + second[1]!.reaims).toBeGreaterThan(0);
    expect(second[1]!.score).toBeGreaterThan(0);
  });
});

describe('ranking', () => {
  it('prefers the most shinies per minute of attempt, so a perfect late target can lose to a good early one', () => {
    const w = idx('Wurmple');
    const early = withQuality([row(8 * 3600, EVERY.filter((o) => o !== w))], null, 0); // scored alone: it cannot be re-aimed
    const late = withQuality([row(13 * 3600, EVERY)], null, 0);
    expect(early[0]!.score).toBeLessThan(95);
    expect(late[0]!.score).toBeCloseTo(100, 6);
    expect(rankByRate([...late, ...early])[0]!.frames).toBe(8 * 3600); // about 89% at 9 minutes beats 100% at 14
  });
  it('ranks a row that needs no re-aim above one that needs several and is only a moment earlier', () => {
    const w = idx('Wurmple'), z = idx('Zigzagoon');
    const rows = [
      row(5000, EVERY.filter((o) => o !== w && o !== z)), // needs two re-aims, 2 seconds earlier
      row(5000 + 120, EVERY),
      row(5000 + 10, [w, z]),
    ];
    const ranked = rankByRate(withQuality(rows, null, 0));
    expect(ranked[0]!.frames).toBe(5000 + 120);
  });
  it('breaks a tie by the earlier play time, and drops rows under the minimum score', () => {
    const a = row(5000, EVERY), b = row(4000, EVERY);
    expect(rankByRate(withQuality([a, b], null, 0)).map((r) => r.frames)).toEqual([4000, 5000]);
    const half = row(3000, [idx('Zigzagoon + Wurmple')]);
    const scored = [...withQuality([a], null, 0), ...withQuality([half], null, 0)]; // scored apart, so the full row cannot fix the half row
    expect(rankByRate(scored, 90).map((r) => r.frames)).toEqual([5000]);
  });
  it('uses the one-minute TID overhead in the rate', () => {
    expect(ATTEMPT_OVERHEAD_FRAMES).toBe(3600);
  });
});

describe('bands', () => {
  it('name Great, Good and Risky by the score', () => {
    expect(bandOf(SCORE_GREAT)).toBe('great');
    expect(bandOf(SCORE_GREAT - 0.1)).toBe('good');
    expect(bandOf(SCORE_GOOD)).toBe('good');
    expect(bandOf(SCORE_GOOD - 0.1)).toBe('risky');
  });
});
