import { describe, expect, it } from 'vitest';
import golden from './golden/shiny.json';
import {
  type ButtonMode, type Character, type Clock, type Gender, type Starter, type TextSpeed, type BattleScene,
  type BattleStyle, type Sound, checksumAt, hex4, formatPlayTime, MAX_FRAMES,
} from '../src/core/checksum';
import {
  SHINY_SEEDS, allVariants, applyVariant, changesBetween, isShiny, minutesToFrames, pid, searchShiny, shinyTargets,
  variantKey, variantOf,
} from '../src/core/shiny';

interface GoldenInput {
  name: string; gender: string; tid: number; sid: number; clock: string; starter: string;
  seenZigzagoon: boolean; seenWurmple: boolean; seenWingull: boolean;
  textSpeed: string; battleScene: string; battleStyle: string; sound: string; buttonMode: string; frameType: number;
}
interface GoldenTarget { frames: number; seed: string; changes: string[]; key: string }
interface GoldenCase {
  label: string; input: GoldenInput; minFrames: number; maxFrames: number; tune: boolean;
  totalMatches: number; targets: GoldenTarget[];
}
const toCharacter = (i: GoldenInput): Character => ({
  name: i.name, gender: i.gender as Gender, tid: i.tid, sid: i.sid, clock: i.clock as Clock, starter: i.starter as Starter,
  seenZigzagoon: i.seenZigzagoon, seenWurmple: i.seenWurmple, seenWingull: i.seenWingull,
  textSpeed: i.textSpeed as TextSpeed, battleScene: i.battleScene as BattleScene, battleStyle: i.battleStyle as BattleStyle,
  sound: i.sound as Sound, buttonMode: i.buttonMode as ButtonMode, frameType: i.frameType,
});

// Reference character R, written out here independently of the golden file.
const R: Character = {
  name: '\uFF3A\uFF3A\uFF3A\uFF27\uFF27', gender: 'Boy', tid: 17070, sid: 2128, clock: 'XX:00', starter: 'Mudkip',
  seenZigzagoon: true, seenWurmple: false, seenWingull: false,
  textSpeed: 'Fast', battleScene: 'Off', battleStyle: 'Set', sound: 'Stereo', buttonMode: 'L=A', frameType: 2,
};
const fmt = (n: number) => n.toString(16).toUpperCase().padStart(4, '0');

describe('shiny seeds', () => {
  it('are the nine from the spec, computed not hard-coded', () => {
    expect(SHINY_SEEDS.map(fmt)).toEqual(['353D', '3D60', '7236', '7360', '9359', 'A030', 'CF37', 'ECDD', 'F500']);
    expect(SHINY_SEEDS.map(fmt)).toEqual(golden.seeds);
  });
  it('PIDs and the shiny rule match the native code', () => {
    for (const p of golden.pids) {
      expect(pid(p.seed).toString(16).toUpperCase().padStart(8, '0')).toBe(p.pid);
      expect(isShiny(p.seed)).toBe(p.shiny);
    }
  });
});

describe('option variants', () => {
  it('has 1440 distinct combinations', () => {
    const v = allVariants();
    expect(v).toHaveLength(1440);
    expect(new Set(v.map(variantKey)).size).toBe(1440);
  });
  it('lists changes as text', () => {
    const from = variantOf(R);
    expect(changesBetween(from, from)).toEqual([]);
    expect(changesBetween(from, { ...from, frameType: 5, sound: 'Mono' })).toEqual(['Sound → Mono', 'Frame type → 5']);
  });
});

describe('search against the native golden', () => {
  for (const g of golden.cases as GoldenCase[]) {
    it(g.label, () => {
      const c = toCharacter(g.input);
      const r = shinyTargets(c, g.minFrames, g.maxFrames, g.tune, g.targets.length === g.totalMatches ? Infinity : g.targets.length);
      expect(r.totalMatches).toBe(g.totalMatches);
      expect(r.targets.map((t) => ({ frames: t.frames, seed: fmt(t.seed), changes: t.changes, key: variantKey(t.variant) }))).toEqual(g.targets);
    });
  }
});

describe('spec acceptance numbers', () => {
  it('R, current options', () => {
    const [lo, hi15] = minutesToFrames(0, 15);
    const a = shinyTargets(R, lo, hi15, false);
    expect(a.totalMatches).toBe(16);
    expect(formatPlayTime(a.targets[0]!.frames)).toBe('00m 02s 35F');
    expect(formatPlayTime(a.targets.at(-1)!.frames)).toBe('15m 02s 20F');
    for (let i = 1; i < a.targets.length; i++) expect(a.targets[i]!.frames - a.targets[i - 1]!.frames).toBe(3599);
    expect(shinyTargets(R, ...minutesToFrames(0, 12), false).totalMatches).toBe(13);
  });
  it('R, tuned: 1,572 in 5 to 8 min, first four are the no-change F500 rows, then Frame type 5', () => {
    const t = shinyTargets(R, ...minutesToFrames(5, 8), true);
    expect(t.totalMatches).toBe(1572);
    expect(t.targets.slice(0, 4).every((x) => x.changes.length === 0 && x.seed === 0xf500)).toBe(true);
    const fifth = t.targets[4]!;
    expect(formatPlayTime(fifth.frames)).toBe('05m 02s 06F');
    expect(fifth.changes).toEqual(['Frame type → 5']);
    expect(shinyTargets(R, ...minutesToFrames(0, 59), true).totalMatches).toBe(11232);
  });
});

describe('search properties', () => {
  const brute = (c: Character, lo: number, hi: number, tune: boolean) => {
    const variants = tune ? allVariants() : [variantOf(c)];
    let n = 0;
    for (const v of variants) {
      const vc = applyVariant(c, v);
      for (let j = lo; j <= hi; j++) if (SHINY_SEEDS.includes(checksumAt(vc, j))) n++;
    }
    return n;
  };
  it('matches brute force (checksumAt) over all frames and over all 1440 variants on a window', () => {
    for (const c of [R, { ...R, starter: 'Torchic' as const, clock: '00:00' as const, buttonMode: 'Normal' as const }]) {
      expect(shinyTargets(c, 0, MAX_FRAMES, false, 0).totalMatches).toBe(brute(c, 0, MAX_FRAMES, false));
      expect(shinyTargets(c, 30_000, 30_400, true, 0).totalMatches).toBe(brute(c, 30_000, 30_400, true));
    }
  }, 60_000); // about 1 s alone, but it timed out at 5 s when the whole suite ran at once
  it('every result reproduces when applied, and ends are inclusive', () => {
    const lo = 5 * 3600 + 100, hi = 8 * 3600;
    const r = shinyTargets(R, lo, hi, true, Infinity);
    for (const t of r.targets) {
      expect(t.frames).toBeGreaterThanOrEqual(lo);
      expect(t.frames).toBeLessThanOrEqual(hi);
      expect(hex4(checksumAt(applyVariant(R, t.variant), t.frames))).toBe(hex4(t.seed));
      expect(SHINY_SEEDS).toContain(t.seed);
    }
    const one = shinyTargets(R, 28947, 28947, false);
    expect(one.totalMatches).toBe(1);
    expect(shinyTargets(R, 28948, 28947, false).totalMatches).toBe(0);
  });
  it('orders by fewest changes, then time, and clamps the range', () => {
    const r = shinyTargets(R, -50, 10_000_000, true, Infinity);
    for (let i = 1; i < r.targets.length; i++) {
      const a = r.targets[i - 1]!, b = r.targets[i]!;
      expect(a.changes.length < b.changes.length || (a.changes.length === b.changes.length && a.frames <= b.frames)).toBe(true);
    }
    expect(r.targets.every((t) => t.frames >= 0 && t.frames <= MAX_FRAMES)).toBe(true);
  });
  it('the generator reports progress per variant and returns the same list', () => {
    const gen = searchShiny(R, 0, 3599, true);
    let last = { done: 0, total: 0 };
    let step = gen.next();
    while (!step.done) { last = step.value; step = gen.next(); }
    expect(last).toEqual({ done: 1440, total: 1440 });
    expect(step.value.length).toBe(shinyTargets(R, 0, 3599, true, Infinity).totalMatches);
  });
});
