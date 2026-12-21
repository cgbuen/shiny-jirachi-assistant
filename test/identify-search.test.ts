import { describe, expect, it } from 'vitest';
import { MAX_FRAMES, checksumAt, playTimeFrames, type Character } from '../src/core/checksum';
import {
  DEFAULT_WINDOW, NO_EVS, allSpreads, findCandidates, insertBest, matches, nearTarget, nearTargetByTime, playTimesFor, seedDistance, statsAt,
  loggedResult, observationNote, validateObservation, type Observation, type Six,
} from '../src/core/identify';
import { spreadOf } from '../src/core/jirachi';
import { NATURES, natureIndex } from '../src/core/natures';
import { shinyTargets } from '../src/core/shiny';

const R: Character = {
  name: '\uFF3A\uFF3A\uFF3A\uFF27\uFF27', gender: 'Boy', tid: 17070, sid: 2128, clock: 'XX:00', starter: 'Mudkip',
  seenZigzagoon: true, seenWurmple: false, seenWingull: false,
  textSpeed: 'Fast', battleScene: 'Off', battleStyle: 'Set', sound: 'Stereo', buttonMode: 'L=A', frameType: 2,
};
const hex = (n: number) => n.toString(16).toUpperCase().padStart(4, '0');
const LV5: Observation = { level: 5, stats: [26, 15, 13, 17, 15, 15], evs: NO_EVS, nature: 'Mild' };
const lv10 = (seed: number): Observation => ({ level: 10, stats: statsAt(spreadOf(seed).ivs, NO_EVS, natureIndex(spreadOf(seed).nature), 10) as unknown as Six, evs: NO_EVS });

describe('stat formulas', () => {
  it('HP and other stats at level 5 and 10 for known IVs (no EVs, neutral nature)', () => {
    // IV 31: HP floor(231*L/100)+L+10, other floor(231*L/100)+5
    expect(statsAt([31, 31, 31, 31, 31, 31], NO_EVS, natureIndex('Hardy'), 5)).toEqual([26, 16, 16, 16, 16, 16]);
    expect(statsAt([0, 0, 0, 0, 0, 0], NO_EVS, natureIndex('Hardy'), 100)).toEqual([310, 205, 205, 205, 205, 205]);
    expect(statsAt([31, 31, 31, 31, 31, 31], NO_EVS, natureIndex('Hardy'), 100)).toEqual([341, 236, 236, 236, 236, 236]);
  });
  it('a nature raises one stat by 10 percent and lowers one by 10 percent, rounding down, and never HP', () => {
    const iv: Six = [31, 31, 31, 31, 31, 31];
    expect(statsAt(iv, NO_EVS, natureIndex('Adamant'), 100)).toEqual([341, 259, 236, 212, 236, 236]); // +Atk -SpA
    expect(statsAt(iv, NO_EVS, natureIndex('Naughty'), 100)).toEqual([341, 259, 236, 236, 212, 236]); // +Atk -SpD
    expect(statsAt(iv, NO_EVS, natureIndex('Mild'), 100)).toEqual([341, 236, 212, 259, 236, 236]); // +SpA -Def
    expect(statsAt(iv, NO_EVS, natureIndex('Timid'), 100)).toEqual([341, 212, 236, 236, 236, 259]); // +Spe -Atk
  });
  it('EVs add floor(EV / 4) to the IV term', () => {
    const iv: Six = [0, 0, 0, 0, 0, 0];
    const base = statsAt(iv, NO_EVS, 0, 100);
    expect(statsAt(iv, [252, 252, 6, 3, 0, 4], 0, 100)).toEqual(base.map((b, i) => b + [63, 63, 1, 0, 0, 1][i]!));
  });
  it('validates the observation', () => {
    expect(validateObservation(LV5)).toBeNull();
    expect(validateObservation({ ...LV5, level: 0 })).toMatch(/Level/);
    expect(validateObservation({ ...LV5, level: 5.5 })).toMatch(/Level/);
    expect(validateObservation({ ...LV5, level: 100 })).toBeNull();
    expect(validateObservation({ ...LV5, level: 101 })).toMatch(/Level/);
    expect(validateObservation({ ...LV5, stats: [26, 15, 13, 17, 15, 0] })).toMatch(/stat/);
    expect(validateObservation({ ...LV5, evs: [255, 255, 1, 0, 0, 0] })).toMatch(/510/);
    expect(validateObservation({ ...LV5, evs: [256, 0, 0, 0, 0, 0] })).toMatch(/EV/);
    expect(validateObservation({ ...LV5, nature: 'Sweet' })).toMatch(/not a nature/);
    expect(validateObservation({ ...LV5, nature: '' })).toBeNull();
  });
});

describe('candidate search', () => {
  it('level 5, Mild, 26/15/13/17/15/15: 54 candidates, 31 with Salac, 2354 is one and is not Salac', () => {
    const c = findCandidates([LV5]);
    expect(c).toHaveLength(54);
    expect(c.filter((s) => s.berry === 'Salac')).toHaveLength(31);
    const own = c.find((s) => s.seed === 0x2354)!;
    expect(own).toBeTruthy();
    expect(own.berry).toBe('Ganlon');
    expect(['1720', '1C0C', '1F18', '2D3C'].every((h) => c.some((s) => hex(s.seed) === h && s.berry === 'Salac'))).toBe(true);
    expect(c.map((s) => s.seed)).toEqual([...c.map((s) => s.seed)].sort((a, b) => a - b));
    expect(c.every((s) => s.nature === 'Mild')).toBe(true);
  });
  it('the berry rule splits the 54 candidates into 31 Salac and 23 Ganlon', () => {
    const all = findCandidates([LV5]);
    expect(all).toHaveLength(54);
    expect(all.filter((c) => c.berry === 'Salac')).toHaveLength(31);
    expect(all.filter((c) => c.berry === 'Ganlon')).toHaveLength(23);
  });
  it('without a nature the stats still pin the nature (the candidates are the same here)', () => {
    const c = findCandidates([{ level: LV5.level, stats: LV5.stats, evs: LV5.evs }]);
    expect(c.length).toBeGreaterThanOrEqual(54);
    expect(c.filter((s) => s.nature === 'Mild')).toHaveLength(54);
  });
  it('every candidate shows the same stats at level 5, and at level 10 the five seeds give five distinct lines', () => {
    for (const s of findCandidates([LV5])) expect(statsAt(s.ivs, NO_EVS, natureIndex(s.nature), 5)).toEqual([26, 15, 13, 17, 15, 15]);
    const seeds = [0x02f9, 0x1720, 0x1911, 0x1c0c, 0x1f18];
    const lines = seeds.map((s) => statsAt(spreadOf(s).ivs, NO_EVS, natureIndex(spreadOf(s).nature), 10).join('/'));
    expect(lines).toEqual(['42/25/23/29/26/25', '42/26/23/30/25/26', '42/26/22/29/25/25', '42/25/22/30/25/25', '42/25/22/29/26/26']);
    expect(new Set(lines).size).toBe(5);
    expect(seeds.every((s) => findCandidates([LV5]).some((c) => c.seed === s))).toBe(true);
  });
  it('a second observation keeps only the seeds that match both', () => {
    const second = findCandidates([LV5, lv10(0x1720)]);
    expect(second.map((s) => hex(s.seed))).toEqual(['1720']);
    // Other seeds of the five share level 5 stats but not these level 10 stats.
    // 02F9 shares its stats at both levels with one other seed (6BB5), so two seeds can stay.
    const other = findCandidates([LV5, lv10(0x02f9)]);
    expect(other.map((s) => hex(s.seed))).toEqual(['02F9', '6BB5']);
    expect(other.every((s) => statsAt(s.ivs, NO_EVS, natureIndex(s.nature), 10).join() === lv10(0x02f9).stats.join())).toBe(true);
    expect(findCandidates([LV5, { ...lv10(0x1720), stats: [1, 1, 1, 1, 1, 1] }])).toEqual([]);
    expect(findCandidates([])).toEqual([]);
  });
  it('property: a seed\'s own stats at any level find that seed (sampled seeds, levels and EVs)', () => {
    let x = 12345;
    const rnd = (n: number) => { x = (Math.imul(x, 1103515245) + 12345) >>> 0; return (x >>> 8) % n; };
    for (let k = 0; k < 120; k++) {
      const seed = rnd(65536);
      const s = spreadOf(seed);
      const level = 1 + rnd(100);
      const evs = [rnd(253), rnd(253), 0, rnd(5), 0, rnd(10)] as unknown as Six;
      const obs: Observation = { level, stats: statsAt(s.ivs, evs, NATURES.indexOf(s.nature), level) as unknown as Six, evs, nature: s.nature };
      expect(matches(s, obs), `${hex(seed)} L${level}`).toBe(true);
      expect(findCandidates([obs]).some((c) => c.seed === seed)).toBe(true);
    }
  });
  it('the wrong nature excludes a seed whose stats would otherwise fit', () => {
    const s = spreadOf(0x2354);
    const obs: Observation = { level: 5, stats: statsAt(s.ivs, NO_EVS, natureIndex(s.nature), 5) as unknown as Six, evs: NO_EVS };
    expect(matches(s, obs)).toBe(true);
    expect(matches(s, { ...obs, nature: 'Adamant' })).toBe(false);
    expect(matches(s, { ...obs, nature: 'mild' })).toBe(true);
  });
  it('allSpreads covers 65536 seeds in order', () => {
    expect(allSpreads()).toHaveLength(65536);
    expect(allSpreads()[0x2354]!.seed).toBe(0x2354);
  });
});

describe('near-target check', () => {
  it('luck is candidates * (2 * window + 1) / 65536, about 3.4% for 54 and window 20, 1.9% for the 31 Salac', () => {
    const c = findCandidates([LV5]);
    expect(nearTarget(c, 0xf500).luck).toBeCloseTo((54 * 41) / 65536, 12);
    expect(nearTarget(c, 0xf500).luck * 100).toBeCloseTo(3.38, 2);
    expect(nearTarget(findCandidates([LV5]).filter((c) => c.berry === 'Salac'), 0xf500).luck * 100).toBeCloseTo(1.94, 2);
    expect(nearTarget(c, 0xf500, 0).luck).toBeCloseTo(54 / 65536, 12);
    expect(DEFAULT_WINDOW).toBe(20);
  });
  it('is supported only when a candidate is within the window, with the distance and the nearest listed', () => {
    const seeds = [0x1000, 0x1010, 0x2000].map(spreadOf);
    const r = nearTarget(seeds, 0x1008, 8);
    expect(r.supported).toBe(true);
    expect(r.within.map((w) => [w.spread.seed, w.distance])).toEqual([[0x1000, 8], [0x1010, 8]]);
    expect(nearTarget(seeds, 0x1008, 7).supported).toBe(false);
    expect(nearTarget(seeds, 0x1008, 7).nearest).toMatchObject({ distance: 8, spread: { seed: 0x1000 } });
    expect(nearTarget([], 5).nearest).toBeNull();
    expect(nearTarget([], 5).luck).toBe(0);
  });
  it('is not supported when so many candidates fill the window that a hit is likely by luck (5% or more)', () => {
    const all = allSpreads();
    const r = nearTarget(all, 0, 20);
    expect(r.within.length).toBeGreaterThan(0);
    expect(r.supported).toBe(false);
    expect(r.luck).toBe(1);
    // Just under the line is still supported: 3 candidates, window 400 is 3 * 801 / 65536 = 3.7%.
    const few = nearTarget([0x1000, 0x2000, 0x3000].map(spreadOf), 0x1000, 400);
    expect(few.luck).toBeLessThan(0.05);
    expect(few.supported).toBe(true);
    // 5% exactly is not under 5%: 41 candidates in a 1-wide window is 41/65536, so use a wide window instead.
    expect(nearTarget([0x1000, 0x2000, 0x3000, 0x4000].map(spreadOf), 0x1000, 410).supported).toBe(false); // 4 * 821 / 65536 = 5.01%
  });
  it('distance wraps around the end of the 16 bit range, and the luck chance is capped at 1', () => {
    expect(seedDistance(0xfffe, 0x0003)).toBe(5);
    expect(seedDistance(0x0003, 0xfffe)).toBe(5);
    expect(nearTarget([spreadOf(0xfffe)], 0x0003, 5).supported).toBe(true);
    expect(nearTarget([spreadOf(0xfffe)], 0x0003, 4).supported).toBe(false);
    expect(nearTarget(allSpreads(), 0, 20).luck).toBe(1);
  });
});

describe('play times per candidate', () => {
  it('for the nine shiny seeds they equal the shiny search for R (same frames and seeds)', () => {
    const shiny = [0x353d, 0x3d60, 0x7236, 0x7360, 0x9359, 0xa030, 0xcf37, 0xecdd, 0xf500];
    const mine = playTimesFor(R, shiny, false, 1e9).map((p) => `${p.frames}:${p.seed}`).sort();
    const theirs = shinyTargets(R, 0, MAX_FRAMES, false, 1e9).targets.map((t) => `${t.frames}:${t.seed}`).sort();
    expect(mine).toEqual(theirs);
    expect(mine.length).toBeGreaterThan(0);
    expect(playTimesFor(R, [0xf500], false).some((p) => p.frames === 8 * 3600 + 2 * 60 + 27)).toBe(true); // R at 8m02s27f
  });
  it('lists each seed in order with the nearest-in-changes first when option variants are allowed, and caps the list', () => {
    const t = playTimesFor(R, [0x2354, 0x0001], true, 3);
    expect(t.filter((p) => p.seed === 0x2354)).toHaveLength(3);
    expect(t.filter((p) => p.seed === 0x0001)).toHaveLength(3);
    expect(t.map((p) => p.seed)).toEqual([...t.map((p) => p.seed)].sort((a, b) => a - b));
    const own = t.filter((p) => p.seed === 0x2354);
    expect(own.map((p) => p.changes.length)).toEqual([...own.map((p) => p.changes.length)].sort((a, b) => a - b));
  });
  it('with a reference time, lists each seed nearest to it first, and the cap keeps the nearest rather than the earliest', () => {
    const at = (m: number, sec: number, f: number) => m * 3600 + sec * 60 + f;
    const t = playTimesFor(R, [0xf500], false, 50, at(8, 2, 27));
    expect(t[0]!.frames).toBe(at(8, 2, 27));
    const distances = t.map((p) => Math.abs(p.frames - at(8, 2, 27)));
    expect(distances).toEqual([...distances].sort((a, b) => a - b));
    // A time late in the hour is beyond the first few by clock, so only a nearest first cap keeps it.
    const everything = playTimesFor(R, [0xf500], false, 1e9);
    const lastOne = everything.reduce((a, b) => (b.frames > a.frames ? b : a));
    const late = playTimesFor(R, [0xf500], false, 3, lastOne.frames - 5);
    expect(late.map((p) => p.frames)).toContain(lastOne.frames);
    expect(late).toHaveLength(3);
    expect(playTimesFor(R, [0xf500], false, 3).map((p) => p.frames)).not.toContain(lastOne.frames);
  });
  it('without a reference time, the order is by time as before', () => {
    const t = playTimesFor(R, [0xf500], false, 5);
    expect(t.map((p) => p.frames)).toEqual([...t.map((p) => p.frames)].sort((a, b) => a - b));
  });
  it('keeps only the best few per seed while scanning, with the same result as sorting everything and cutting', () => {
    const near = 8 * 3600 + 2 * 60 + 27;
    const seeds = Array.from({ length: 300 }, (_, i) => (i * 211) & 0xffff);
    const everything = playTimesFor(R, seeds, true, 1e9, near);
    const capped = playTimesFor(R, seeds, true, 4, near);
    const reference = [...new Set(everything.map((p) => p.seed))].flatMap((sd) => everything.filter((p) => p.seed === sd).slice(0, 4));
    expect(capped).toEqual(reference);
    expect(capped.length).toBeLessThanOrEqual(4 * seeds.length);
  }, 60_000);
  describe('insertBest (the bounded list the scan keeps for each seed)', () => {
    type Item = { n: number; away: number; frames: number; id: number };
    const cmp = (a: Item, b: Item) => a.n - b.n || a.away - b.away || a.frames - b.frames;
    it('never grows past the limit and holds the best items in order, earlier ones first on a tie', () => {
      let seed = 12345;
      const rand = (m: number) => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return seed % m; };
      const items: Item[] = Array.from({ length: 500 }, (_, id) => ({ n: rand(4), away: rand(50), frames: rand(30), id }));
      const list: Item[] = [];
      for (const it of items) { insertBest(list, it, 7, cmp); expect(list.length).toBeLessThanOrEqual(7); }
      const expected = items.map((it, i) => ({ it, i })).sort((a, b) => cmp(a.it, b.it) || a.i - b.i).slice(0, 7).map((x) => x.it);
      expect(list).toEqual(expected);
    });
    it('a limit of one keeps the first of equal items, and nothing is lost below the limit', () => {
      const a = { n: 0, away: 1, frames: 1, id: 1 }, b = { n: 0, away: 1, frames: 1, id: 2 };
      const one: Item[] = [];
      insertBest(one, a, 1, cmp); insertBest(one, b, 1, cmp);
      expect(one).toEqual([a]);
      const few: Item[] = [];
      insertBest(few, b, 5, cmp); insertBest(few, a, 5, cmp);
      expect(few).toEqual([b, a]);
    });
  });
  it('with every seed wanted it visits every play time of the hour exactly once, the last being 59m59s59f', () => {
    const t = playTimesFor(R, Array.from({ length: 65536 }, (_, i) => i), false, 1e9);
    expect(t).toHaveLength(MAX_FRAMES + 1);
    expect(t.reduce((m, p) => Math.max(m, p.frames), 0)).toBe(MAX_FRAMES);
    expect(new Set(t.map((p) => p.frames)).size).toBe(MAX_FRAMES + 1);
  });
  it('with the options as set, every play time has no option changes and a time inside the hour', () => {
    const t = playTimesFor(R, [0x2354], false);
    expect(t.every((p) => p.changes.length === 0 && p.frames >= 0 && p.frames <= MAX_FRAMES)).toBe(true);
  });
});

describe('what Add to log records', () => {
  const mild = findCandidates([LV5]);
  it('the result is Not shiny when no candidate is shiny, and Shiny when every candidate or the picked one is', () => {
    expect(mild.some((c) => c.shiny)).toBe(false);
    expect(loggedResult(mild, null)).toBe(false);
    const shiny = spreadOf(0xf500), plain = spreadOf(0x2354);
    expect([shiny.shiny, plain.shiny]).toEqual([true, false]);
    expect(loggedResult([shiny], null)).toBe(true);
    expect(loggedResult([shiny, plain], null)).toBeNull(); // the stats fit both, so it is not certain
    expect(loggedResult([shiny, plain], 0xf500)).toBe(true);
    expect(loggedResult([shiny, plain], 0x2354)).toBe(false);
    expect(loggedResult([], null)).toBeNull();
  });
  it('the note gives the level, nature, stats and, when it is known, the berry', () => {
    expect(observationNote(LV5, mild, null, 'any')).toBe('Lv 5, Mild\n26/15/13/17/15/15'); // the candidates hold both berries
    expect(observationNote(LV5, mild, null, 'Salac')).toBe('Lv 5, Salac, Mild\n26/15/13/17/15/15');
    const one = mild.find((c) => c.berry === 'Ganlon')!;
    expect(observationNote(LV5, mild, one.seed, 'any')).toBe('Lv 5, Ganlon, Mild\n26/15/13/17/15/15');
    expect(observationNote(LV5, [one], null, 'any')).toBe('Lv 5, Ganlon, Mild\n26/15/13/17/15/15'); // one berry left
  });
  it('leaves the berry out when the log row will already show an identified candidate', () => {
    const one = mild.find((c) => c.berry === 'Ganlon')!;
    expect(observationNote(LV5, mild, one.seed, 'any', true)).toBe('Lv 5, Mild\n26/15/13/17/15/15');
    expect(observationNote(LV5, mild, null, 'Salac', true)).toBe('Lv 5, Mild\n26/15/13/17/15/15');
    expect(observationNote(LV5, mild, null, 'Salac', false)).toBe('Lv 5, Salac, Mild\n26/15/13/17/15/15');
  });
  it('without a nature typed in, the note takes the one every candidate shares', () => {
    expect(observationNote({ ...LV5, nature: '' }, mild, null, 'any')).toBe('Lv 5, Mild\n26/15/13/17/15/15');
    expect(observationNote({ ...LV5, nature: undefined }, [spreadOf(0x2354), spreadOf(0xf500)], null, 'any')).toBe('Lv 5\n26/15/13/17/15/15'); // they differ
  });
});

describe('near the aim by time', () => {
  const [a, b, c] = [0x7288, 0x1000, 0x2000].map(spreadOf);
  const shifts = new Map([[0x7288, -20], [0x1000, 500]]); // 0x2000 has no play time
  it('20 frames across a second is 216 seed steps, which is why the seed distance is not the time', () => {
    const f = playTimeFrames(8, 37, 3);
    expect(seedDistance(checksumAt(R, f), checksumAt(R, f - 20))).toBe(216);
    expect(seedDistance(checksumAt(R, f), checksumAt(R, f - 2))).toBe(2); // inside one second they agree
  });
  it('counts a candidate by how many frames its play time is from the aimed time', () => {
    const r = nearTargetByTime([a!, b!, c!], shifts, 20);
    expect(r.unit).toBe('frames');
    expect(r.within.map((w) => [w.spread.seed, w.distance, w.shift])).toEqual([[0x7288, 20, -20]]);
    expect(r.nearest).toMatchObject({ distance: 20, shift: -20, spread: { seed: 0x7288 } });
    expect(r.supported).toBe(true);
    expect(r.window).toBe(20);
  });
  it('the window is in frames: 19 misses the candidate 20 frames away, and a candidate with no play time never counts', () => {
    const r = nearTargetByTime([a!, b!, c!], shifts, 19);
    expect(r.within).toEqual([]);
    expect(r.supported).toBe(false);
    expect(r.nearest).toMatchObject({ distance: 20 });
    const none = nearTargetByTime([c!], shifts, 1000);
    expect(none.nearest).toBeNull();
    expect(none.supported).toBe(false);
  });
  it('keeps the luck chance and the 5% rule of the seed version, and the seed version says its unit', () => {
    const r = nearTargetByTime([a!, b!, c!], shifts, 20);
    expect(r.luck).toBeCloseTo((3 * 41) / 65536, 12);
    expect(nearTarget([a!], 0x7360, 300).unit).toBe('seed steps');
    const many = allSpreads().slice(0, 100);
    const wide = nearTargetByTime(many, new Map(many.map((s) => [s.seed, 3])), 20);
    expect(wide.within).toHaveLength(100);
    expect(wide.luck).toBeCloseTo((100 * 41) / 65536, 12);
    expect(wide.supported).toBe(false); // 6.3% by luck is not under 5%
  });
});
