import { describe, expect, it } from 'vitest';
import golden from './golden/planner.json';
import {
  type ButtonMode, type Character, type Clock, type Gender, type Starter, type TextSpeed, type BattleScene,
  type BattleStyle, type Sound, MAX_FRAMES, checksumAt, fixedSum,
} from '../src/core/checksum';
import { allVariants, applyVariant, isShinySeed, variantKey, variantOf } from '../src/core/shiny';
import {
  DEFAULT_TECHNIQUE, OUTCOMES, bestNudgeAt, bestNudges, changeCount, nearestNudgeTime, planTargets, rankTargets,
  scoreWindow, withOutcome, type Technique, type ScoredTarget,
} from '../src/core/planner';

interface GoldenInput {
  name: string; gender: string; tid: number; sid: number; clock: string; starter: string;
  seenZigzagoon: boolean; seenWurmple: boolean; seenWingull: boolean;
  textSpeed: string; battleScene: string; battleStyle: string; sound: string; buttonMode: string; frameType: number;
}
const toCharacter = (i: GoldenInput): Character => ({
  name: i.name, gender: i.gender as Gender, tid: i.tid, sid: i.sid, clock: i.clock as Clock, starter: i.starter as Starter,
  seenZigzagoon: i.seenZigzagoon, seenWurmple: i.seenWurmple, seenWingull: i.seenWingull,
  textSpeed: i.textSpeed as TextSpeed, battleScene: i.battleScene as BattleScene, battleStyle: i.battleStyle as BattleStyle,
  sound: i.sound as Sound, buttonMode: i.buttonMode as ButtonMode, frameType: i.frameType,
});
const R: Character = {
  name: '\uFF3A\uFF3A\uFF3A\uFF27\uFF27', gender: 'Boy', tid: 17070, sid: 2128, clock: 'XX:00', starter: 'Mudkip',
  seenZigzagoon: false, seenWurmple: false, seenWingull: false,
  textSpeed: 'Fast', battleScene: 'Off', battleStyle: 'Set', sound: 'Stereo', buttonMode: 'L=A', frameType: 10,
};
const T = DEFAULT_TECHNIQUE;
const none = OUTCOMES[7]!;
const finish = <V>(g: Generator<unknown, V>): V => { let s = g.next(); while (!s.done) s = g.next(); return s.value; };

// A few different characters for the property tests.
const CHARS: Character[] = [
  R,
  { ...R, name: '\uFF21', starter: 'Torchic', clock: '00:00', tid: 100, sid: 65000, gender: 'Girl' },
  { ...R, name: '', starter: 'Treecko', clock: 'XX:01-59', tid: 40000, sid: 7, buttonMode: 'Normal', textSpeed: 'Slow' },
];

describe('outcomes', () => {
  it('are the eight in the fixed order with readable labels', () => {
    expect(OUTCOMES.map((o) => o.label)).toEqual([
      'Zigzagoon + Wurmple', 'Zigzagoon', 'Wurmple', 'Zigzagoon + Wingull', 'Zigzagoon + Wurmple + Wingull',
      'Wurmple + Wingull', 'Wingull', 'none',
    ]);
    expect(new Set(OUTCOMES.map((o) => `${o.zigzagoon}${o.wurmple}${o.wingull}`)).size).toBe(8);
  });
});

describe('exact species identities', () => {
  it('Zigzagoon equals 8 frame-type steps (frame types up to 12) and Wurmple equals Sound Mono to Stereo', () => {
    for (const base of CHARS) for (let ft = 1; ft <= 12; ft++) {
      const c = { ...base, frameType: ft, seenZigzagoon: false, seenWurmple: false, seenWingull: false, sound: 'Mono' as const };
      expect(fixedSum({ ...c, seenZigzagoon: true })).toBe(fixedSum({ ...c, frameType: ft + 8 }));
      expect(fixedSum({ ...c, seenWurmple: true })).toBe(fixedSum({ ...c, sound: 'Stereo' }));
    }
  });
  it('Wingull adds 32 to the folded checksum unless the 32-bit sum wraps', () => {
    for (const base of CHARS) for (const j of [0, 1000, 99999, 215999]) {
      const c = { ...base, seenWingull: false };
      const before = checksumAt(c, j), after = checksumAt({ ...c, seenWingull: true }, j);
      const sumHigh = (fixedSum({ ...c, seenWingull: true }) + 0x1ffff) >>> 16;
      if (sumHigh < 0xffe0) expect(after).toBe((before + 32) & 0xffff);
    }
  });
});

describe('best nudge per play time against the native golden', () => {
  for (const g of golden.cases) {
    it(g.label, () => {
      const c = toCharacter(g.input);
      const t: Technique = { ...T, baseline: variantOf(c) };
      const got = finish(bestNudges(c, { zigzagoon: c.seenZigzagoon, wurmple: c.seenWurmple, wingull: c.seenWingull, label: '' }, t, g.minFrames, g.maxFrames, Infinity));
      const list = [...got.values()].sort((a, b) => a.frames - b.frames);
      expect(list.map((n) => ({ frames: n.frames, count: n.count, key: variantKey(n.variant), changes: n.changes })))
        .toEqual(g.best);
      // With the default limit of 3, only the entries with at most 3 changes remain.
      const limited = finish(bestNudges(c, { zigzagoon: c.seenZigzagoon, wurmple: c.seenWurmple, wingull: c.seenWingull, label: '' }, t, g.minFrames, g.maxFrames));
      expect(limited.size).toBe(g.best.filter((b) => b.count <= 3).length);
    });
  }
});

describe('coverage and worst against brute force', () => {
  // Brute force from checksumAt only: all outcomes, all 1440 variants, filtered by the technique.
  const brute = (c: Character, t: Technique, p: number) => {
    const best = OUTCOMES.map((o) => {
      let min = Infinity;
      for (const v of allVariants()) {
        const n = changeCount(t.baseline, v);
        if (n > t.nudgeLimit || n >= min) continue;
        if ((Object.keys(t.mayChange) as (keyof typeof t.mayChange)[]).some((k) => !t.mayChange[k] && v[k] !== t.baseline[k])) continue;
        if (isShinySeed(checksumAt(applyVariant(withOutcome(c, o), v), p))) min = n;
      }
      return min;
    });
    const covered = best.filter((m) => m !== Infinity);
    return { coverage: covered.length, worst: covered.length ? Math.max(...covered) : 0 };
  };
  const restricted: Technique = { ...T, mayChange: { ...T.mayChange, frameType: false, buttonMode: false }, nudgeLimit: 2 };
  for (const [label, t] of [['default technique', T], ['restricted technique', restricted]] as const) {
    it(`scoreWindow equals brute force (${label})`, () => {
      for (const c of CHARS) {
        const lo = 9 * 3600 + 1234, hi = lo + 50;
        const scored = new Map(finish(scoreWindow(c, t, lo, hi)).map((s) => [s.frames, s]));
        for (let p = lo; p <= hi; p++) {
          const b = brute(c, t, p), s = scored.get(p);
          expect(s?.coverage ?? 0, `P=${p}`).toBe(b.coverage);
          if (b.coverage > 0) expect(s!.worst, `P=${p}`).toBe(b.worst);
        }
      }
    }, 120_000);
  }
  it('every returned nudge reproduces (apply it, get a shiny seed) and honors the restrictions', () => {
    let total = 0;
    for (const c of CHARS) {
      const scored = finish(scoreWindow(c, restricted, 6 * 3600, 8 * 3600 + 3599));
      total += scored.length;
      for (const s of scored) s.nudges.forEach((n, i) => {
        if (!n) return;
        expect(isShinySeed(checksumAt(applyVariant(withOutcome(c, OUTCOMES[i]!), n.variant), s.frames))).toBe(true);
        expect(n.variant.frameType).toBe(restricted.baseline.frameType);
        expect(n.variant.buttonMode).toBe(restricted.baseline.buttonMode);
        expect(n.count).toBeLessThanOrEqual(2);
        expect(n.count).toBe(changeCount(restricted.baseline, n.variant));
      });
    }
    expect(total).toBeGreaterThan(0);
  });
  it('a baseline that already hits returns zero changes', () => {
    // R with the baseline options hits F500 at 8m02s27f only after the earlier identities; find a play time by search.
    const zig = OUTCOMES[1]!;
    const c = withOutcome({ ...R, frameType: 2 }, zig);
    const t: Technique = { ...T, baseline: variantOf(c) };
    const hits = finish(bestNudges(c, zig, t, 28000, 30000));
    const zero = [...hits.values()].filter((n) => n.count === 0);
    expect(zero.length).toBeGreaterThan(0);
    for (const n of zero) {
      expect(n.changes).toEqual([]);
      expect(isShinySeed(checksumAt(c, n.frames))).toBe(true);
    }
    expect(bestNudgeAt(c, zig, t, 28947)).toMatchObject({ count: 0, changes: [], seed: 0xf500 });
  });
});

describe('ranking', () => {
  const mk = (frames: number, coverage: number, worst: number): ScoredTarget => ({ frames, coverage, worst, nudges: [] });
  it('orders coverage high, worst low, then earlier time, and filters by minimum coverage', () => {
    const ranked = rankTargets([mk(50, 3, 1), mk(40, 5, 3), mk(30, 5, 1), mk(20, 5, 1), mk(10, 1, 0)], 3);
    expect(ranked.map((r) => r.frames)).toEqual([20, 30, 40, 50]);
  });
  it('is deterministic whatever the input order', () => {
    const items = [mk(7, 4, 2), mk(3, 4, 2), mk(5, 6, 3), mk(9, 6, 1), mk(1, 2, 0)];
    const a = rankTargets(items).map((r) => r.frames);
    const b = rankTargets([...items].reverse()).map((r) => r.frames);
    expect(a).toEqual(b);
    expect(a).toEqual([9, 5, 3, 7, 1]);
  });
  it('planTargets ranks a real window and honors the minimum coverage', () => {
    const t: Technique = { ...T, windowMinutes: [5, 5], minCoverage: 2 };
    const ranked = planTargets(R, t);
    expect(ranked.every((r) => r.coverage >= 2 && r.frames >= 5 * 3600 && r.frames <= 5 * 3600 + 3599)).toBe(true);
    for (let i = 1; i < ranked.length; i++) {
      const a = ranked[i - 1]!, b = ranked[i]!;
      expect(a.coverage > b.coverage || (a.coverage === b.coverage && (a.worst < b.worst || (a.worst === b.worst && a.frames < b.frames)))).toBe(true);
    }
  });
});

describe('nearest play time with a nudge', () => {
  it('returns the nearest hit at or after notBefore, matching a brute-force walk', () => {
    for (const c of CHARS) for (const o of [OUTCOMES[0]!, none]) {
      const p = 7 * 3600 + 500;
      const lead = p - 100;
      const n = nearestNudgeTime(c, o, T, p, lead);
      expect(n).not.toBeNull();
      const has = (q: number) => q >= lead && q <= MAX_FRAMES && bestNudgeAt(c, o, T, q) !== null;
      let d = 0;
      while (!has(p - d) && !has(p + d)) d++;
      expect(Math.abs(n!.frames - p)).toBe(d);
      expect(n!.frames).toBeGreaterThanOrEqual(lead);
      expect(isShinySeed(checksumAt(applyVariant(withOutcome(c, o), n!.variant), n!.frames))).toBe(true);
    }
  });
  it('never returns a time before notBefore, and prefers the earlier time on a tie', () => {
    const p = 7 * 3600;
    const n = nearestNudgeTime(R, none, T, p, p + 50)!;
    expect(n.frames).toBeGreaterThanOrEqual(p + 50);
    const m = nearestNudgeTime(R, none, T, p, 0)!;
    const other = Math.abs(m.frames - p);
    const twin = bestNudgeAt(R, none, T, m.frames > p ? p - other : p + other);
    if (twin) expect(m.frames).toBeLessThan(p);
  });
  it('returns null when nothing is reachable', () => {
    const noMoves: Technique = { ...T, mayChange: { textSpeed: false, battleScene: false, battleStyle: false, sound: false, buttonMode: false, frameType: false } };
    const n = nearestNudgeTime(R, none, noMoves, 100, MAX_FRAMES);
    expect(n === null || n.frames === MAX_FRAMES).toBe(true);
    expect(nearestNudgeTime(R, none, T, 100, MAX_FRAMES + 5)).toBeNull();
  });
});

describe('timing', () => {
  it('a 5 to 15 minute window over all eight outcomes finishes quickly', () => {
    const t0 = performance.now();
    const ranked = planTargets(R, T);
    const ms = performance.now() - t0;
    expect(ranked.length).toBeGreaterThanOrEqual(0);
    expect(ms).toBeLessThan(3000);
    console.log(`planTargets 5-15 min: ${Math.round(ms)} ms, ${ranked.length} targets at coverage >= ${T.minCoverage}`);
  });
});

describe('the last play frame', () => {
  it('includes MAX_FRAMES itself when the range reaches past it', () => {
    // TID 231 has a one-change nudge at exactly 59:59:59 for "none seen" (found by scanning TIDs).
    const c = { ...R, tid: 231 };
    const hits = finish(bestNudges(c, none, T, MAX_FRAMES - 10, MAX_FRAMES + 1000));
    expect(bestNudgeAt(c, none, T, MAX_FRAMES)).not.toBeNull();
    expect(hits.has(MAX_FRAMES)).toBe(true);
    expect(Math.max(...hits.keys())).toBe(MAX_FRAMES);
  });
});

describe('range ends', () => {
  it('includes play time 0 itself when the range starts below it', () => {
    // TID 2506 / SID 7518 has a shiny save at 00m 00s 00F with one change (Frame type to 16), found by scanning.
    const c = { ...R, tid: 2506, sid: 7518 };
    expect(bestNudgeAt(c, none, T, 0)).not.toBeNull();
    const hits = finish(bestNudges(c, none, T, -5, 10));
    expect(hits.has(0)).toBe(true);
    expect(Math.min(...hits.keys())).toBe(0);
  });

  it('nearestNudgeTime reaches exactly maxDistance frames, and no further', () => {
    for (const p of [7 * 3600, 6 * 3600 + 1234, 9 * 3600 + 77]) {
      const found = nearestNudgeTime(R, none, T, p, 0)!;
      const d = Math.abs(found.frames - p);
      expect(nearestNudgeTime(R, none, T, p, 0, T.nudgeLimit, d)?.frames).toBe(found.frames);
      if (d > 0) expect(nearestNudgeTime(R, none, T, p, 0, T.nudgeLimit, d - 1)).toBeNull();
    }
  });
});
