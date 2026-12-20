import { describe, expect, it } from 'vitest';
import { describeKey, nudgeItems, NOTHING_SEEN, outcomeFor } from '../src/core/nudge';
import { DEFAULT_TECHNIQUE, OUTCOMES } from '../src/core/planner';

const base = DEFAULT_TECHNIQUE.baseline;

describe('nudgeItems', () => {
  it('lists nothing for the baseline itself', () => expect(nudgeItems(base, base)).toEqual([]));
  it('lists only changed options, in option order, with stable keys', () => {
    const v = { ...base, frameType: base.frameType === 12 ? 11 : 12, sound: base.sound === 'Stereo' ? 'Mono' : 'Stereo' } as typeof base;
    const items = nudgeItems(base, v);
    expect(items.map((i) => i.option)).toEqual(['Sound', 'Frame type']);
    expect(items[1]).toMatchObject({ key: `frameType=${v.frameType}`, from: String(base.frameType), to: String(v.frameType) });
  });
  it('describes a key for the stale warning', () => expect(describeKey('frameType=12')).toBe('Frame type 12'));
});

describe('outcomeFor', () => {
  it('maps every combination of ticks to a distinct outcome', () => {
    const seen = new Set<unknown>();
    for (const z of [false, true]) for (const w of [false, true]) for (const g of [false, true]) {
      const o = outcomeFor({ zigzagoon: z, wurmple: w, wingull: g });
      expect(o).toMatchObject({ zigzagoon: z, wurmple: w, wingull: g });
      seen.add(o);
    }
    expect(seen.size).toBe(OUTCOMES.length);
  });
  it('nothing seen is the all-false outcome', () => expect(outcomeFor(NOTHING_SEEN)).toMatchObject({ zigzagoon: false, wurmple: false, wingull: false }));
});
