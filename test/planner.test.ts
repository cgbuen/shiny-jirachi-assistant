import { describe, expect, it } from 'vitest';
import { withinRisk } from '../src/core/risk';
import golden from './golden/planner.json';
import {
  type ButtonMode, type Character, type Clock, type Gender, type Starter, type TextSpeed, type BattleScene,
  type BattleStyle, type Sound, MAX_FRAMES, checksumAt, fixedSum,
} from '../src/core/checksum';
import { SHINY_SEEDS, allVariants, applyVariant, isShinySeed } from '../src/core/shiny';
import {
  DEFAULT_TECHNIQUE, OUTCOMES, START_OPTIONS, bestNudgeAt, bestNudges, nearestNudgeTime,
  scoreWindow, withOutcome,
} from '../src/core/planner';
import { rankByRate, withQuality } from '../src/core/score';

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

describe('play times with a nudge against the native golden', () => {
  // The golden also ranks nudges by their distance from a baseline, which the app no longer has. The play times
  // that have any nudge are still the same, and every nudge returned must reach a shiny seed.
  for (const g of golden.cases) {
    it(g.label, () => {
      const c = toCharacter(g.input);
      const o = { zigzagoon: c.seenZigzagoon, wurmple: c.seenWurmple, wingull: c.seenWingull, label: '' };
      const got = finish(bestNudges(c, o, g.minFrames, g.maxFrames));
      expect([...got.keys()].sort((a, b) => a - b)).toEqual(g.best.map((b) => b.frames));
      for (const n of got.values()) expect(isShinySeed(checksumAt(applyVariant(c, n.variant), n.frames))).toBe(true);
    });
  }
});

describe('coverage against brute force', () => {
  // Brute force from checksumAt only: all outcomes, all 1440 variants.
  const brute = (c: Character, p: number) =>
    OUTCOMES.filter((o) => allVariants().some((v) => isShinySeed(checksumAt(applyVariant(withOutcome(c, o), v), p)))).length;
  it('scoreWindow equals brute force', () => {
    for (const c of CHARS) {
      const lo = 9 * 3600 + 1234, hi = lo + 50;
      const scored = new Map(finish(scoreWindow(c, lo, hi)).map((s) => [s.frames, s]));
      for (let p = lo; p <= hi; p++) expect(scored.get(p)?.coverage ?? 0, `P=${p}`).toBe(brute(c, p));
    }
  }, 120_000);
  it('seedCoverage equals brute force per shiny seed, and never counts fewer than the best nudges land on', () => {
    for (const c of CHARS) {
      const lo = 9 * 3600 + 1234, hi = lo + 50;
      for (const s of finish(scoreWindow(c, lo, hi))) {
        expect(s.seedCoverage).toHaveLength(SHINY_SEEDS.length);
        SHINY_SEEDS.forEach((seed, i) => {
          const brute = OUTCOMES.filter((o) => allVariants().some((v) => checksumAt(applyVariant(withOutcome(c, o), v), s.frames) === seed)).length;
          expect(s.seedCoverage[i], `P=${s.frames} seed ${seed}`).toBe(brute);
          expect(s.seedCoverage[i]!).toBeGreaterThanOrEqual(s.nudges.filter((n) => n?.seed === seed).length);
        });
        expect(Math.max(...s.seedCoverage)).toBeLessThanOrEqual(s.coverage);
      }
    }
  }, 120_000);
  it('a wanted seed restricts the nudge: bestNudgeAt and nearestNudgeTime only return that seed, or null', () => {
    const c = CHARS[0]!;
    const scored = finish(scoreWindow(c, 9 * 3600, 9 * 3600 + 3599));
    const row = scored.find((s) => s.seedCoverage.filter((n) => n > 0).length >= 1)!;
    const want = SHINY_SEEDS[row.seedCoverage.findIndex((n) => n > 0)]!;
    const other = SHINY_SEEDS.find((s) => s !== want)!;
    const outcome = OUTCOMES.find((o) => allVariants().some((v) => checksumAt(applyVariant(withOutcome(c, o), v), row.frames) === want))!;
    expect(bestNudgeAt(c, outcome, row.frames, want)?.seed).toBe(want);
    const nothing = bestNudgeAt(c, outcome, row.frames, other);
    if (nothing !== null) expect(nothing.seed).toBe(other);
    const near = nearestNudgeTime(c, outcome, row.frames, 0, 3600, want);
    expect(near?.seed).toBe(want);
  }, 120_000);
  it('every returned nudge reproduces (apply it, get a shiny seed) and its seed is the one reached', () => {
    let total = 0;
    for (const c of CHARS) {
      const scored = finish(scoreWindow(c, 6 * 3600, 8 * 3600 + 3599));
      total += scored.length;
      for (const s of scored) s.nudges.forEach((n, i) => {
        if (!n) return;
        const sum = checksumAt(applyVariant(withOutcome(c, OUTCOMES[i]!), n.variant), s.frames);
        expect(isShinySeed(sum)).toBe(true);
        expect(sum).toBe(n.seed);
      });
    }
    expect(total).toBeGreaterThan(0);
  });
  it('the nudge for a play time is the same whatever the starting options', () => {
    const zig = OUTCOMES[1]!;
    const a = bestNudgeAt({ ...R, frameType: 2 }, zig, 28947), b = bestNudgeAt({ ...R, frameType: 15, sound: 'Mono' }, zig, 28947);
    expect(a).not.toBeNull();
    expect(a).toEqual(b);
  });
  it('START_OPTIONS are the options a new Run starts with', () => {
    expect(START_OPTIONS).toMatchObject({ textSpeed: R.textSpeed, battleScene: R.battleScene, battleStyle: R.battleStyle, sound: R.sound, buttonMode: R.buttonMode, frameType: R.frameType });
  });
});

describe('masks and ranking', () => {
  const LO = 5 * 3600, HI = 5 * 3600 + 3599;
  let cached: ReturnType<typeof scoreWindow> extends Generator<unknown, infer T> ? T : never;
  const window5 = () => (cached ??= finish(scoreWindow(R, LO, HI)));
  it('masks say which shiny seeds each outcome reaches, and agree with seedCoverage and coverage', () => {
    const scored = window5();
    expect(scored.length).toBeGreaterThan(0);
    for (const s of scored) {
      expect(s.masks).toHaveLength(OUTCOMES.length);
      expect(s.masks.filter((m) => m !== 0).length).toBe(s.coverage);
      SHINY_SEEDS.forEach((_, i) => expect(s.masks.filter((m) => ((m >>> i) & 1) === 1).length, `P=${s.frames} seed ${i}`).toBe(s.seedCoverage[i]));
      s.nudges.forEach((n, o) => { if (n) expect(s.masks[o]! & (1 << SHINY_SEEDS.indexOf(n.seed))).not.toBe(0); });
    }
  });
  it('ranks a real window by the score over the attempt time and honors the minimum score', () => {
    const lo = LO, hi = HI;
    const scored = withQuality(window5(), null, 0);
    expect(scored.length).toBeGreaterThan(0);
    for (const r of scored) {
      expect(r.score).toBeGreaterThan(0);
      expect(r.score).toBeLessThanOrEqual(100 + 1e-9);
      expect(Math.abs(r.worstShift)).toBeLessThanOrEqual(hi - lo);
    }
    const ranked = rankByRate(scored, 50);
    expect(ranked.every((r) => r.score >= 50 && r.frames >= lo && r.frames <= hi)).toBe(true);
    for (let i = 1; i < ranked.length; i++) {
      const a = ranked[i - 1]!, b = ranked[i]!;
      expect(a.rate > b.rate || (a.rate === b.rate && a.frames < b.frames)).toBe(true);
    }
  });
});

describe('nearest play time with a nudge', () => {
  it('returns the nearest hit at or after notBefore, matching a brute-force walk', () => {
    for (const c of CHARS) for (const o of [OUTCOMES[0]!, none]) {
      const p = 7 * 3600 + 500;
      const lead = p - 100;
      const n = nearestNudgeTime(c, o, p, lead);
      expect(n).not.toBeNull();
      const has = (q: number) => q >= lead && q <= MAX_FRAMES && bestNudgeAt(c, o, q) !== null;
      let d = 0;
      while (!has(p - d) && !has(p + d)) d++;
      expect(Math.abs(n!.frames - p)).toBe(d);
      expect(n!.frames).toBeGreaterThanOrEqual(lead);
      expect(isShinySeed(checksumAt(applyVariant(withOutcome(c, o), n!.variant), n!.frames))).toBe(true);
    }
  }, 60_000); // about 1s alone, but over 5s when the full suite runs in parallel
  it('never returns a time before notBefore, and prefers the earlier time on a tie', () => {
    const p = 7 * 3600;
    const n = nearestNudgeTime(R, none, p, p + 50)!;
    expect(n.frames).toBeGreaterThanOrEqual(p + 50);
    const m = nearestNudgeTime(R, none, p, 0)!;
    const other = Math.abs(m.frames - p);
    const twin = bestNudgeAt(R, none, m.frames > p ? p - other : p + other);
    if (twin) expect(m.frames).toBeLessThan(p);
  });
  it('returns null when nothing is reachable', () => {
    expect(nearestNudgeTime(R, none, 100, MAX_FRAMES + 5)).toBeNull();
  });
});

describe('timing', () => {
  it('a 5 to 15 minute window over all eight outcomes, scored and ranked, finishes quickly', () => {
    const t0 = performance.now();
    const ranked = rankByRate(withQuality(finish(scoreWindow(R, 5 * 3600, 15 * 3600 + 3599)), null, 0).filter((r) => withinRisk(r.success, T.maxRisk)));
    const ms = performance.now() - t0;
    expect(ranked.length).toBeGreaterThanOrEqual(0);
    expect(ms).toBeLessThan(3000);
    console.log(`scoreWindow and ranking 5-15min: ${Math.round(ms)} ms, ${ranked.length} targets at risk up to ${T.maxRisk}`);
  });
});

describe('the last play frame', () => {
  it('includes MAX_FRAMES itself when the range reaches past it', () => {
    // TID 231 has a one-change nudge at exactly 59:59:59 for "none seen" (found by scanning TIDs).
    const c = { ...R, tid: 231 };
    const hits = finish(bestNudges(c, none, MAX_FRAMES - 10, MAX_FRAMES + 1000));
    expect(bestNudgeAt(c, none, MAX_FRAMES)).not.toBeNull();
    expect(hits.has(MAX_FRAMES)).toBe(true);
    expect(Math.max(...hits.keys())).toBe(MAX_FRAMES);
  });
});

describe('range ends', () => {
  it('includes play time 0 itself when the range starts below it', () => {
    // TID 2506 / SID 7518 has a shiny save at 00m 00s 00F with one change (Frame type to 16), found by scanning.
    const c = { ...R, tid: 2506, sid: 7518 };
    expect(bestNudgeAt(c, none, 0)).not.toBeNull();
    const hits = finish(bestNudges(c, none, -5, 10));
    expect(hits.has(0)).toBe(true);
    expect(Math.min(...hits.keys())).toBe(0);
  });

  it('nearestNudgeTime reaches exactly maxDistance frames, and no further', () => {
    for (const p of [7 * 3600, 6 * 3600 + 1234, 9 * 3600 + 77]) {
      const found = nearestNudgeTime(R, none, p, 0)!;
      const d = Math.abs(found.frames - p);
      expect(nearestNudgeTime(R, none, p, 0, d)?.frames).toBe(found.frames);
      if (d > 0) expect(nearestNudgeTime(R, none, p, 0, d - 1)).toBeNull();
    }
  });
});
