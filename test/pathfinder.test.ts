import { describe, expect, it } from 'vitest';
import { fixedSum, fold, timeWord, seenWord, type Character, type Clock, type Starter } from '../src/core/checksum';
import { allVariants, applyVariant, isShinySeed } from '../src/core/shiny';
import { DEFAULT_TECHNIQUE, OUTCOMES, scoreWindow, withOutcome } from '../src/core/planner';
import { rankByRate, withQuality } from '../src/core/score';
import {
  CLOCKS, RIVAL_STARTER, STARTERS, findPath, rankOptions, scoreCombo, summarize, spacedList, windowFor, type PathOption, type PathWindow,
} from '../src/core/pathfinder';

const R: Character = {
  name: '\uFF3A\uFF3A\uFF3A\uFF27\uFF27', gender: 'Boy', tid: 17070, sid: 2128, clock: 'XX:00', starter: 'Mudkip',
  seenZigzagoon: false, seenWurmple: false, seenWingull: false,
  textSpeed: 'Fast', battleScene: 'Off', battleStyle: 'Set', sound: 'Stereo', buttonMode: 'L=A', frameType: 10,
};
const CHARS: Character[] = [R, { ...R, name: '\uFF21', tid: 100, sid: 65000, gender: 'Girl', starter: 'Torchic', clock: 'XX:01-59' }];
const finish = <V>(g: Generator<unknown, V>): V => { let s = g.next(); while (!s.done) s = g.next(); return s.value; };

// Independent evaluation: only core checksum words and the shiny table to find which outcomes each play time reaches, then the
// score module (tested on its own) for the ranking. No scanVariant or planner internals.
function brute(c: Character, starter: Starter, clock: Clock, w: PathWindow) {
  const ch: Character = { ...c, starter, clock };
  const usable = allVariants();
  const sums = OUTCOMES.map((o) => usable.map((v) => {
    const vc = applyVariant(withOutcome(ch, o), v);
    return { base: fixedSum(vc), button: vc.buttonMode };
  }));
  const rows: { frames: number; masks: number[] }[] = [];
  for (let p = Math.max(w.lo, w.notBefore); p <= w.hi; p++) {
    const masks = sums.map((list) => (list.some((x) => isShinySeed(fold((x.base + timeWord(x.button, p)) >>> 0))) ? 1 : 0));
    if (masks.some((m) => m !== 0)) rows.push({ frames: p, masks });
  }
  return rankByRate(withQuality(rows, null, w.notBefore))[0] ?? null;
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
        const got = finish(scoreCombo(c, s, k, w));
        const want = brute(c, s, k, w);
        expect(got.best?.frames ?? null, `${s} ${k}`).toBe(want?.frames ?? null);
        expect(got.score, `${s} ${k}`).toBeCloseTo(want?.score ?? 0, 8);
        expect(got.great).toBe((want?.score ?? 0) >= 95);
        expect(got.rival).toBe(RIVAL_STARTER[s]);
        expect(got.hardClock).toBe(k === '00:00');
        if (w.notBefore > 0 && got.best) expect(got.best.frames).toBeGreaterThanOrEqual(w.notBefore);
      }
    }, 60_000);
  }
});

describe('findPath', () => {
  const w: PathWindow = { lo: 5 * 3600, hi: 5 * 3600 + 3599, notBefore: 0 };
  // A few play times only, so the preferred path cannot reach the outcomes and does not score Great.
  const narrow: PathWindow = { lo: 7 * 3600 + 100, hi: 7 * 3600 + 105, notBefore: 0 };
  it('returns the preferred path alone when its best target scores Great', () => {
    const r = finish(findPath(R, w));
    expect(r.ok).toBe(true);
    expect(r.alternatives).toEqual([]);
    expect([r.preferred.starter, r.preferred.clock]).toEqual(['Mudkip', 'XX:00']);
    expect(r.preferred.great).toBe(true);
    expect(r.preferred.score).toBeGreaterThanOrEqual(95);
  });
  it('otherwise ranks the other eight combinations, never including the preferred one or varying name and gender', () => {
    const r = finish(findPath(R, narrow));
    expect(r.ok).toBe(false);
    expect(r.preferred.great).toBe(false);
    expect(r.alternatives).toHaveLength(8);
    expect(r.alternatives.some((a) => a.starter === 'Mudkip' && a.clock === 'XX:00')).toBe(false);
    expect(new Set(r.alternatives.map((a) => `${a.starter}/${a.clock}`)).size).toBe(8);
    expect(r.alternatives.every((a) => a.rival === RIVAL_STARTER[a.starter])).toBe(true);
    expect(r.alternatives.some((a) => a.clock === '00:00' && a.hardClock)).toBe(true);
    const alts = r.alternatives;
    for (let i = 1; i < alts.length; i++) expect(Math.floor(alts[i - 1]!.score + 1e-9) >= Math.floor(alts[i]!.score + 1e-9)).toBe(true);
  });
  it('is deterministic and reports progress up to the total', () => {
    const g = findPath(R, narrow);
    let last = { done: 0, total: 1 };
    let s = g.next();
    while (!s.done) { expect(s.value.done).toBeLessThanOrEqual(s.value.total); last = s.value; s = g.next(); }
    expect(last.done / last.total).toBeGreaterThan(0.9);
    const again = finish(findPath(R, narrow));
    expect(again.alternatives.map((a) => `${a.starter}/${a.clock}`)).toEqual(s.value.alternatives.map((a) => `${a.starter}/${a.clock}`));
  });
  it('honors notBefore (reachability) for the preferred path', () => {
    const late = { ...w, notBefore: w.hi - 5 };
    const r = finish(findPath(R, late));
    for (const o of [r.preferred, ...r.alternatives]) if (o.best) expect(o.best.frames).toBeGreaterThanOrEqual(late.notBefore);
  });
  it('windowFor turns the planning minutes into frames', () => {
    expect(DEFAULT_TECHNIQUE).toEqual({ maxPathRisk: 'high', windowMinutes: [7, 10] }); // the defaults the owner chose
    expect(windowFor(DEFAULT_TECHNIQUE)).toEqual({ lo: 7 * 3600, hi: 10 * 3600 + 3599, notBefore: 0 });
    expect(windowFor(DEFAULT_TECHNIQUE, 99).notBefore).toBe(99);
  });
});

describe('option ranking', () => {
  const mk = (starter: Starter, clock: Clock, score: number, frames: number | null): PathOption => ({
    starter, clock, rival: RIVAL_STARTER[starter], hardClock: clock === '00:00',
    best: frames === null ? null : { frames, coverage: 0, nudges: [], seedCoverage: [], masks: [], score, success: score / 100, rate: 0, reaims: 0, worstShift: 0, misses: 0 },
    score, success: frames === null ? 0 : score / 100, faint: 0, great: score >= 95,
  });
  it('orders score high, clock easier, then earlier target', () => {
    const ranked = rankOptions([
      mk('Treecko', '00:00', 50, 10), mk('Treecko', 'XX:00', 50, 50), mk('Torchic', 'XX:01-59', 50, 5),
      mk('Mudkip', 'XX:00', 60, 99), mk('Mudkip', '00:00', 50, 99), mk('Torchic', 'XX:00', 50, 20),
    ]);
    expect(ranked.map((o) => `${o.starter}/${o.clock}`)).toEqual([
      'Mudkip/XX:00', 'Torchic/XX:00', 'Treecko/XX:00', 'Torchic/XX:01-59', 'Treecko/00:00', 'Mudkip/00:00',
    ]);
  });
  it('ranks by the chance the run works, so a safer starter beats a likelier path', () => {
    const risky = { ...mk('Treecko', 'XX:00', 100, 5), success: 0.55 }; // path fine, but 45% to faint
    const safe = { ...mk('Mudkip', 'XX:00', 90, 5), success: 0.8 };
    expect(rankOptions([risky, safe]).map((o) => o.starter)).toEqual(['Mudkip', 'Treecko']);
  });
  it('compares the scores as shown (whole numbers), so 88.2 and 88.9 tie on score', () => {
    const ranked = rankOptions([mk('Torchic', 'XX:01-59', 88.9, 5), mk('Treecko', 'XX:00', 88.2, 5)]);
    expect(ranked.map((o) => o.starter)).toEqual(['Treecko', 'Torchic']); // the easier clock wins the tie
  });
  it('breaks a full tie the same way whatever the input order', () => {
    const items = [mk('Treecko', 'XX:00', 20, 7), mk('Mudkip', 'XX:00', 20, 7), mk('Torchic', 'XX:00', 20, 7)];
    const a = rankOptions(items).map((o) => o.starter), b = rankOptions([...items].reverse()).map((o) => o.starter);
    expect(a).toEqual(b);
    expect(a).toEqual(['Treecko', 'Torchic', 'Mudkip']);
  });
});

describe('spacedList', () => {
  const row = (frames: number) => ({ frames });
  // best first, as the ranking gives them: not time order
  const ranked = [row(500), row(100), row(300), row(900), row(200), row(700), row(800)];
  const frames = (v: { row: { frames: number } }[]) => v.map((e) => e.row.frames);

  it('with no bucket every reachable row is spaced, in time order, after the rows too close to cue', () => {
    const v = spacedList(ranked, 250, null);
    expect(v.map((e) => [e.row.frames, e.reachable, e.spaced])).toEqual([
      [100, false, false], [200, false, false], [300, true, true], [500, true, true], [700, true, true], [800, true, true], [900, true, true]]);
  });

  it('lists the best row of each time bucket (the first in rank order) first, then every other row dimmed, so no row is dropped', () => {
    // buckets of 400 frames: 0-399 has 100, 300, 200 (best is 100), 400-799 has 500, 700 (500), 800-1199 has 900, 800 (900)
    const v = spacedList(ranked, 0, 400);
    expect(frames(v)).toEqual([100, 500, 900, 200, 300, 700, 800]);
    expect(v.map((e) => e.spaced)).toEqual([true, true, true, false, false, false, false]);
    // a bucket of 1000 holds everything, and 500 ranks first
    expect(spacedList(ranked, 0, 1000).filter((e) => e.spaced).map((e) => e.row.frames)).toEqual([500]);
    // an empty stretch (frames 400 to 799) has no row
    expect(spacedList([row(10), row(900)], 0, 400).every((e) => e.spaced)).toBe(true);
  });

  it('has the same rows whatever the spacing, only which are spaced changes', () => {
    const sorted = (v: { row: { frames: number } }[]) => frames(v).sort((a, b) => a - b);
    expect(sorted(spacedList(ranked, 250, 400))).toEqual(sorted(spacedList(ranked, 250, null)));
  });

  it('keeps no more than the last few too-close rows, nearest the reachable ones', () => {
    const many = [row(1), row(2), row(3), row(4), row(5), row(100)];
    expect(frames(spacedList(many, 50, null, 2))).toEqual([4, 5, 100]);
  });

  it('with nothing reachable it shows the too-close rows only (up to the limit), and nothing for an empty list', () => {
    const v = spacedList(ranked, 10_000, null, 3);
    expect(v.every((e) => !e.reachable)).toBe(true);
    expect(v).toHaveLength(3);
    expect(spacedList([], 0, null)).toEqual([]);
  });
});

describe('summarize', () => {
  const drain = <T,>(g: Generator<unknown, T>): T => { let s = g.next(); while (!s.done) s = g.next(); return s.value; };
  const w: PathWindow = { lo: 5 * 3600, hi: 5 * 3600 + 2000, notBefore: 0 };
  const every = Array<number>(8).fill(1);

  it('re-evaluating one scored window at a later notBefore equals scoring from notBefore', () => {
    const all = drain(scoreWindow({ ...R, starter: 'Torchic', clock: 'XX:00' }, w.lo, w.hi));
    for (const nb of [0, w.lo + 500, w.lo + 1500, w.hi + 1]) {
      const direct = drain(scoreCombo(R, 'Torchic', 'XX:00', { ...w, notBefore: nb }));
      const light = summarize('Torchic', 'XX:00', all.map(({ frames, masks }) => ({ frames, masks })), nb);
      expect(light.best?.frames ?? null).toBe(direct.best?.frames ?? null);
      expect(light.score).toBeCloseTo(direct.score, 8);
      expect({ great: light.great, rival: light.rival, hardClock: light.hardClock }).toEqual({ great: direct.great, rival: direct.rival, hardClock: direct.hardClock });
    }
  });

  it('a play time exactly at notBefore is reachable', () => {
    const s = summarize('Mudkip', 'XX:00', [{ frames: 10, masks: every }], 10);
    expect(s.best?.frames).toBe(10);
    expect(s.great).toBe(true);
    expect(s.score).toBeCloseTo(100, 8);
  });

  it('nothing reachable gives score 0 and no best', () => {
    const s = summarize('Mudkip', 'XX:00', [{ frames: 10, masks: every }], 11);
    expect(s).toMatchObject({ score: 0, best: null, great: false, rival: 'Treecko', hardClock: false });
  });

  it('a re-aim only goes to a play time still reachable', () => {
    const wurmple = OUTCOMES.findIndex((o) => o.label === 'Wurmple');
    const missing = every.map((m, o) => (o === wurmple ? 0 : m));
    const rows = [{ frames: 100, masks: every }, { frames: 200, masks: missing }];
    expect(summarize('Mudkip', 'XX:00', rows, 150).score).toBeLessThan(95); // the row at 100 has gone, so the miss at 200 cannot be fixed
    expect(summarize('Mudkip', 'XX:00', rows, 0).best?.score).toBeCloseTo(100, 8);
  });
});

describe('faint risk in the summary', () => {
  const rows = [{ frames: 1000, masks: [1, 1, 1, 1, 1, 1, 1, 1] }];
  it('has none without a gender, and the gender and starter decide it otherwise', () => {
    expect(summarize('Mudkip', 'XX:00', rows, 0).faint).toBe(0);
    const boy = summarize('Treecko', 'XX:00', rows, 0, 'Boy'), girl = summarize('Treecko', 'XX:00', rows, 0, 'Girl');
    expect(girl.faint).toBeGreaterThan(boy.faint + 0.15); // Brendan's Torchic beats a Treecko far more often than May's
    expect(summarize('Mudkip', 'XX:00', rows, 0, 'Boy').faint).toBeLessThan(0.15);
  });
  it('success is the score times staying up, so it is below the score when the faint chance is not 0', () => {
    const s = summarize('Torchic', 'XX:00', rows, 0, 'Boy');
    expect(s.score).toBeCloseTo(100, 5);
    expect(s.success).toBeLessThan(0.75);
    expect(s.success).toBeCloseTo(1 - s.faint, 3);
  });
});
