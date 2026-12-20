import { describe, expect, it } from 'vitest';
import golden from './golden/deadbattery.json';
import { DEAD_BATTERY_SEED, MAX_ID_FRAME, idsAtFrame, searchGen3 } from '../src/core/gen3';

type Triple = [number, number, number]; // [frame, tid, sid]
const asTriples = (rows: { frame: number; tid: number; sid: number }[]): Triple[] => rows.map((r) => [r.frame, r.tid, r.sid]);

describe('dead battery lookup', () => {
  it('uses the seed 0x5A0', () => expect(DEAD_BATTERY_SEED).toBe(0x5a0));

  it('TID 17070 is frame 4500 with SID 2128; frame 4413 is TID 15456 and SID 42066', () => {
    expect(searchGen3({ tid: 17070 }).rows).toEqual([{ frame: 4500, tid: 17070, sid: 2128 }]);
    expect(idsAtFrame(4413)).toEqual({ frame: 4413, tid: 15456, sid: 42066 });
    expect(idsAtFrame(4500)).toEqual({ frame: 4500, tid: 17070, sid: 2128 });
  });

  it('idsAtFrame equals the native table for the first 20,000 frames', () => {
    const table = golden.frames as Triple[];
    expect(table).toHaveLength(20_000);
    for (const f of [0, 1, 2, 1000, 4413, 4500, 12345, 19_999]) expect(asTriples([idsAtFrame(f)])[0]).toEqual(table[f]);
    expect(asTriples(searchGen3({ minFrame: 0, maxFrame: 19_999, maxRows: 20_000 }).rows)).toEqual(table);
  });

  for (const c of golden.cases) {
    it(`matches the native search: ${c.label}`, () => {
      const r = searchGen3({ tid: c.tid ?? undefined, sid: c.sid ?? undefined, minFrame: c.min, maxFrame: c.max });
      expect(asTriples(r.rows)).toEqual(c.rows);
      expect(r.truncated).toBe(false);
    });
  }

  it('returns every match when a TID repeats, and none is chosen for the caller', () => {
    const r = searchGen3({ tid: 3, maxFrame: 400_000 });
    expect(r.rows.length).toBeGreaterThan(1);
    expect(new Set(r.rows.map((x) => x.tid))).toEqual(new Set([3]));
  });

  it('sorts by closeness to an approximate frame, earlier first on a tie, without changing the set', () => {
    const plain = searchGen3({ tid: 3, maxFrame: 400_000 }).rows;
    const near = 100_000;
    const sorted = searchGen3({ tid: 3, maxFrame: 400_000, nearFrame: near }).rows;
    expect(sorted).toHaveLength(plain.length);
    expect(new Set(sorted.map((r) => r.frame))).toEqual(new Set(plain.map((r) => r.frame)));
    for (let i = 1; i < sorted.length; i++) {
      const a = Math.abs(sorted[i - 1]!.frame - near), b = Math.abs(sorted[i]!.frame - near);
      expect(a < b || (a === b && sorted[i - 1]!.frame < sorted[i]!.frame)).toBe(true);
    }
  });

  it('puts the earlier frame first when two matches are equally close', () => {
    const plain = searchGen3({ tid: 3, maxFrame: 400_000 }).rows;
    const i = plain.findIndex((r, k) => k + 1 < plain.length && (r.frame + plain[k + 1]!.frame) % 2 === 0);
    expect(i).toBeGreaterThanOrEqual(0);
    const a = plain[i]!.frame, b = plain[i + 1]!.frame;
    const r = searchGen3({ tid: 3, minFrame: a, maxFrame: b, nearFrame: (a + b) / 2 }).rows;
    expect(r.map((x) => x.frame)).toEqual([a, b]);
  });

  it('filters by SID and by TID plus SID', () => {
    expect(asTriples(searchGen3({ sid: 42066 }).rows)[0]).toEqual([4413, 15456, 42066]);
    expect(searchGen3({ tid: 17070, sid: 1 }).rows).toEqual([]);
    expect(searchGen3({ tid: 17070, sid: 2128 }).rows).toHaveLength(1);
  });

  it('range ends are inclusive, an empty range gives nothing, and the range is clamped', () => {
    expect(searchGen3({ minFrame: 4413, maxFrame: 4413 }).rows).toHaveLength(1);
    expect(searchGen3({ minFrame: 4500, maxFrame: 4500, tid: 17070 }).rows).toHaveLength(1);
    expect(searchGen3({ minFrame: 4501, maxFrame: 4500 }).rows).toEqual([]);
    expect(searchGen3({ minFrame: -5, maxFrame: 2, maxRows: 100 }).rows.map((r) => r.frame)).toEqual([0, 1, 2]);
    expect(searchGen3({ minFrame: MAX_ID_FRAME - 1, maxFrame: 99_999_999 }).rows.map((r) => r.frame)).toEqual([MAX_ID_FRAME - 1, MAX_ID_FRAME]);
  });

  it('caps an unfiltered listing and says so', () => {
    const r = searchGen3({ minFrame: 0, maxFrame: 20_000, maxRows: 50 });
    expect(r.rows).toHaveLength(50);
    expect(r.truncated).toBe(true);
    expect(searchGen3({ minFrame: 0, maxFrame: 49, maxRows: 50 }).truncated).toBe(false);
  });

  it('a wide search to the engine limit finishes quickly', () => {
    const t0 = performance.now();
    const r = searchGen3({ tid: 17070, maxFrame: MAX_ID_FRAME });
    expect(performance.now() - t0).toBeLessThan(3000);
    expect(r.rows[0]).toEqual({ frame: 4500, tid: 17070, sid: 2128 });
  });
});
