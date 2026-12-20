import { describe, expect, it } from 'vitest';
import { describeKey, nudgeRows, NOTHING_SEEN, outcomeFor } from '../src/core/nudge';
import { OUTCOMES, START_OPTIONS } from '../src/core/planner';

describe('nudgeRows', () => {
  it('lists every option with its value, in the game option order, with stable keys', () => {
    const v = { ...START_OPTIONS, frameType: 12, sound: 'Mono' } as typeof START_OPTIONS;
    const rows = nudgeRows(v);
    expect(rows.map((r) => r.option)).toEqual(['Text speed', 'Battle scene', 'Battle style', 'Sound', 'Button mode', 'Frame type']);
    expect(rows.map((r) => r.value)).toEqual(['Fast', 'Off', 'Set', 'Mono', 'L=A', '12']);
    expect(rows[5]).toMatchObject({ key: 'frameType=12' });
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
