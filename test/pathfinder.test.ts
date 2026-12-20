import { describe, expect, it } from 'vitest';
import { fixedSum, fold, timeWord, seenWord, type Character, type Clock, type Starter } from '../src/core/checksum';
import { allVariants, applyVariant, isShinySeed } from '../src/core/shiny';
import { DEFAULT_TECHNIQUE, OUTCOMES, changeCount, scoreWindow, withOutcome, type Technique } from '../src/core/planner';
import {
  CLOCKS, RIVAL_STARTER, STARTERS, findPath, rankOptions, scoreCombo, summarize, visibleList, windowFor, type PathOption, type PathWindow,
} from '../src/core/pathfinder';

const R: Character = {
  name: '\uFF3A\uFF3A\uFF3A\uFF27\uFF27', gender: 'Boy', tid: 17070, sid: 2128, clock: 'XX:00', starter: 'Mudkip',
  seenZigzagoon: false, seenWurmple: false, seenWingull: false,
  textSpeed: 'Fast', battleScene: 'Off', battleStyle: 'Set', sound: 'Stereo', buttonMode: 'L=A', frameType: 10,
};
const CHARS: Character[] = [R, { ...R, name: '\uFF21', tid: 100, sid: 65000, gender: 'Girl', starter: 'Torchic', clock: 'XX:01-59' }];
const T: Technique = { ...DEFAULT_TECHNIQUE, nudgeLimit: 2 };
const finish = <V>(g: Generator<unknown, V>): V => { let s = g.next(); while (!s.done) s = g.next(); return s.value; };

// Independent evaluation: only core checksum words and the shiny table, no scanVariant or planner internals.
function brute(c: Character, starter: Starter, clock: Clock, t: Technique, w: PathWindow) {
  const ch: Character = { ...c, starter, clock };
  const keys = Object.keys(t.mayChange) as (keyof typeof t.mayChange)[];
  const usable = allVariants().filter((v) => {
    const n = changeCount(t.baseline, v);
    return n <= t.nudgeLimit && keys.every((k) => t.mayChange[k] || v[k] === t.baseline[k]);
  });
  const sums = OUTCOMES.map((o) => usable.map((v) => {
    const vc = applyVariant(withOutcome(ch, o), v);
    return { base: fixedSum(vc), button: vc.buttonMode, count: changeCount(t.baseline, v) };
  }));
  const rows: { frames: number; coverage: number; worst: number }[] = [];
  for (let p = Math.max(w.lo, w.notBefore); p <= w.hi; p++) {
    const best = sums.map((list) => {
      let min = Infinity;
      for (const x of list) if (x.count < min && isShinySeed(fold((x.base + timeWord(x.button, p)) >>> 0))) min = x.count;
      return min;
    }).filter((m) => m !== Infinity);
    if (best.length > 0) rows.push({ frames: p, coverage: best.length, worst: Math.max(...best) });
  }
  rows.sort((a, b) => b.coverage - a.coverage || a.worst - b.worst || a.frames - b.frames);
  const good = rows.filter((r) => r.coverage >= t.minCoverage).sort((a, b) => a.frames - b.frames)[0];
  return { best: rows[0] ?? null, earliestGood: good ?? null };
}

describe('rival starter', () => {
  it('Mudkip gives Treecko, Torchic gives Mudkip, Treecko gives Torchic', () => {
    expect(RIVAL_STARTER).toEqual({ Mudkip: 'Treecko', Torchic: 'Mudkip', Treecko: 'Torchic' });
  });
  it('is reflected in the seen word: the seen starters are always the player and the rival', () => {
    const none = { seenZigzagoon: false, seenWurmple: false, seenWingull: false };
    const word = (s: Starter) => seenWord({ ...R, ...none, starter: s });
    const starterBits: Record<Starter, number> = { Treecko: 0x0800_0000, Torchic: 0x4000_0000, Mudkip: 2 };
    for (const s of STARTERS) expect(word(s)).toBe((starterBits[s] + starterBits[RIVAL_STARTER[s]] + 0x10) >>> 0);
  });
});

describe('scoring one combination equals brute force', () => {
  const windows: PathWindow[] = [
    { lo: 7 * 3600 + 100, hi: 7 * 3600 + 139, notBefore: 0 },
    { lo: 6 * 3600 + 2000, hi: 6 * 3600 + 2039, notBefore: 6 * 3600 + 2020 },
  ];
  for (const [ci, c] of CHARS.entries()) for (const [wi, w] of windows.entries()) {
    it(`character ${ci}, window ${wi}: all nine starter and clock combinations`, () => {
      for (const s of STARTERS) for (const k of CLOCKS) {
        const got = finish(scoreCombo(c, s, k, T, w));
        const want = brute(c, s, k, T, w);
        expect(got.coverage, `${s} ${k}`).toBe(want.best?.coverage ?? 0);
        expect(got.best?.frames ?? null, `${s} ${k}`).toBe(want.best?.frames ?? null);
        if (want.best) expect(got.worst).toBe(want.best.worst);
        expect(got.earliestGood?.frames ?? null, `${s} ${k}`).toBe(want.earliestGood?.frames ?? null);
        expect(got.meetsMinimum).toBe(want.earliestGood !== null);
        expect(got.rival).toBe(RIVAL_STARTER[s]);
        expect(got.hardClock).toBe(k === '00:00');
        if (w.notBefore > 0 && got.best) expect(got.best.frames).toBeGreaterThanOrEqual(w.notBefore);
      }
    }, 60_000);
  }
});

describe('findPath', () => {
  const w: PathWindow = { lo: 5 * 3600, hi: 5 * 3600 + 3599, notBefore: 0 };
  const easy: Technique = { ...DEFAULT_TECHNIQUE, minCoverage: 1 };
  it('returns the preferred path alone when it meets the minimum', () => {
    const r = finish(findPath(R, easy, w));
    expect(r.ok).toBe(true);
    expect(r.alternatives).toEqual([]);
    expect([r.preferred.starter, r.preferred.clock]).toEqual(['Mudkip', 'XX:00']);
    expect(r.preferred.meetsMinimum).toBe(true);
  });
  it('otherwise ranks the other eight combinations, never including the preferred one or varying name and gender', () => {
    const hard: Technique = { ...DEFAULT_TECHNIQUE, minCoverage: 9 }; // can never be met
    const r = finish(findPath(R, hard, w));
    expect(r.ok).toBe(false);
    expect(r.alternatives).toHaveLength(8);
    expect(r.alternatives.some((a) => a.starter === 'Mudkip' && a.clock === 'XX:00')).toBe(false);
    expect(new Set(r.alternatives.map((a) => `${a.starter}/${a.clock}`)).size).toBe(8);
    expect(r.alternatives.every((a) => a.rival === RIVAL_STARTER[a.starter])).toBe(true);
    expect(r.alternatives.some((a) => a.clock === '00:00' && a.hardClock)).toBe(true);
    const alts = r.alternatives;
    for (let i = 1; i < alts.length; i++) {
      const a = alts[i - 1]!, b = alts[i]!;
      expect(a.coverage >= b.coverage).toBe(true);
    }
  });
  it('is deterministic and reports progress up to the total', () => {
    const hard: Technique = { ...DEFAULT_TECHNIQUE, minCoverage: 9 };
    const g = findPath(R, hard, { lo: 5 * 3600, hi: 5 * 3600 + 600, notBefore: 0 });
    let last = { done: 0, total: 1 };
    let s = g.next();
    while (!s.done) { expect(s.value.done).toBeLessThanOrEqual(s.value.total); last = s.value; s = g.next(); }
    expect(last.done / last.total).toBeGreaterThan(0.9);
    const again = finish(findPath(R, hard, { lo: 5 * 3600, hi: 5 * 3600 + 600, notBefore: 0 }));
    expect(again.alternatives.map((a) => `${a.starter}/${a.clock}`)).toEqual(s.value.alternatives.map((a) => `${a.starter}/${a.clock}`));
  });
  it('honors notBefore (reachability) for the preferred path', () => {
    const late = { ...w, notBefore: w.hi - 5 };
    const r = finish(findPath(R, easy, late));
    for (const o of [r.preferred, ...r.alternatives]) if (o.best) expect(o.best.frames).toBeGreaterThanOrEqual(late.notBefore);
  });
  it('windowFor turns the planning minutes into frames', () => {
    expect(windowFor(DEFAULT_TECHNIQUE)).toEqual({ lo: 18000, hi: 15 * 3600 + 3599, notBefore: 0 });
    expect(windowFor(DEFAULT_TECHNIQUE, 99).notBefore).toBe(99);
  });
});

describe('option ranking', () => {
  const mk = (starter: Starter, clock: Clock, coverage: number, worst: number, frames: number | null): PathOption => ({
    starter, clock, rival: RIVAL_STARTER[starter], hardClock: clock === '00:00',
    best: frames === null ? null : { frames, coverage, worst, nudges: [] }, coverage, worst, earliestGood: null, meetsMinimum: false,
  });
  it('orders coverage high, worst low, clock easier, then earlier target', () => {
    const ranked = rankOptions([
      mk('Treecko', '00:00', 5, 1, 10), mk('Treecko', 'XX:00', 5, 1, 50), mk('Torchic', 'XX:01-59', 5, 1, 5),
      mk('Mudkip', 'XX:00', 6, 3, 99), mk('Mudkip', '00:00', 5, 0, 99), mk('Torchic', 'XX:00', 5, 1, 20),
    ]);
    expect(ranked.map((o) => `${o.starter}/${o.clock}`)).toEqual([
      'Mudkip/XX:00', 'Mudkip/00:00', 'Torchic/XX:00', 'Treecko/XX:00', 'Torchic/XX:01-59', 'Treecko/00:00',
    ]);
  });
  it('breaks a full tie the same way whatever the input order', () => {
    const items = [mk('Treecko', 'XX:00', 2, 1, 7), mk('Mudkip', 'XX:00', 2, 1, 7), mk('Torchic', 'XX:00', 2, 1, 7)];
    const a = rankOptions(items).map((o) => o.starter), b = rankOptions([...items].reverse()).map((o) => o.starter);
    expect(a).toEqual(b);
    expect(a).toEqual(['Treecko', 'Torchic', 'Mudkip']);
  });
});

describe('visibleList', () => {
  const row = (frames: number) => ({ frames });
  // ranked order is not time order
  const ranked = [row(500), row(100), row(300), row(900), row(200), row(700), row(800)];

  it('keeps rank order and marks rows before notBefore as too close', () => {
    const v = visibleList(ranked, 250);
    expect(v.map((e) => [e.row.frames, e.reachable])).toEqual([[500, true], [100, false], [300, true], [900, true], [200, false], [700, true], [800, true]]);
  });

  it('shows everything as reachable when notBefore is 0', () => {
    expect(visibleList(ranked, 0).every((e) => e.reachable)).toBe(true);
    expect(visibleList(ranked, 0)).toHaveLength(7);
  });

  it('limits the reachable rows, and greys only rows above the last shown one', () => {
    const v = visibleList(ranked, 250, 2, 3);
    expect(v.map((e) => e.row.frames)).toEqual([500, 100, 300]); // 900 and later are cut, 200 ranks below 300
  });

  it('limits the greyed rows to the ones nearest the reachable list', () => {
    const many = [row(1), row(2), row(3), row(4), row(5), row(100)];
    expect(visibleList(many, 50, 10, 2).map((e) => e.row.frames)).toEqual([4, 5, 100]);
  });

  it('with nothing reachable it shows the greyed rows only (up to the limit)', () => {
    const v = visibleList(ranked, 10_000, 10, 3);
    expect(v.every((e) => !e.reachable)).toBe(true);
    expect(v).toHaveLength(3);
    expect(visibleList([], 0)).toEqual([]);
  });
});

describe('summarize', () => {
  const drain = <T,>(g: Generator<unknown, T>): T => { let s = g.next(); while (!s.done) s = g.next(); return s.value; };
  const w: PathWindow = { lo: 5 * 3600, hi: 5 * 3600 + 2000, notBefore: 0 };

  it('re-evaluating one scored window at a later notBefore equals scoring from notBefore', () => {
    const all = drain(scoreWindow({ ...R, starter: 'Torchic', clock: 'XX:00' }, DEFAULT_TECHNIQUE, w.lo, w.hi));
    for (const nb of [0, w.lo + 500, w.lo + 1500, w.hi + 1]) {
      const direct = drain(scoreCombo(R, 'Torchic', 'XX:00', DEFAULT_TECHNIQUE, { ...w, notBefore: nb }));
      const light = summarize('Torchic', 'XX:00', all.map(({ frames, coverage, worst }) => ({ frames, coverage, worst })), DEFAULT_TECHNIQUE, nb);
      expect({ ...light, best: light.best?.frames ?? null, earliestGood: light.earliestGood?.frames ?? null })
        .toEqual({ ...direct, best: direct.best?.frames ?? null, earliestGood: direct.earliestGood?.frames ?? null });
    }
  });

  it('a play time exactly at notBefore is reachable', () => {
    const s = summarize('Mudkip', 'XX:00', [{ frames: 10, coverage: 6, worst: 1 }], DEFAULT_TECHNIQUE, 10);
    expect(s.best?.frames).toBe(10);
    expect(s.meetsMinimum).toBe(true);
  });

  it('nothing reachable gives coverage 0 and no minimum', () => {
    const s = summarize('Mudkip', 'XX:00', [{ frames: 10, coverage: 6, worst: 1 }], DEFAULT_TECHNIQUE, 11);
    expect(s).toMatchObject({ coverage: 0, worst: 0, best: null, earliestGood: null, meetsMinimum: false, rival: 'Treecko', hardClock: false });
  });
});
