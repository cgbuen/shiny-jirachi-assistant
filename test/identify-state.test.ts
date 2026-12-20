import { describe, expect, it } from 'vitest';
import { NO_EVS } from '../src/core/identify';
import { emptyObservation, enteredObservations, parseIdentify, setSix, DEFAULT_IDENTIFY } from '../src/state/identify';

describe('setSix', () => {
  it('replaces only the chosen entry and leaves the original alone', () => {
    const base = [1, 2, 3, 4, 5, 6] as const;
    for (let i = 0; i < 6; i++) {
      const out = setSix(base, i, 99);
      expect(out.map((v, j) => (j === i ? v === 99 : v === base[j]))).toEqual([true, true, true, true, true, true]);
    }
    expect(base).toEqual([1, 2, 3, 4, 5, 6]);
  });
});

describe('stored observation fields', () => {
  const obs = (o: object) => parseIdentify({ observations: [o] }).observations[0]!;
  it('clamps stats to 0..999 and EVs to 0..255', () => {
    const o = obs({ level: 5, stats: [-5, 1, 2, 3, 4, 5000], evs: [300, 0, 0, 0, 0, -1], nature: '' });
    expect(o.stats).toEqual([0, 1, 2, 3, 4, 999]);
    expect(o.evs).toEqual([255, 0, 0, 0, 0, 0]);
  });
  it('falls back to zeros for a wrong length, a non number or a missing array', () => {
    for (const bad of [[1, 2, 3], [1, 2, 3, 4, 5, 'x'], [1, 2, 3, 4, 5, NaN], null, 'abc', undefined]) {
      expect(obs({ stats: bad, evs: bad }).stats).toEqual(NO_EVS);
      expect(obs({ stats: bad, evs: bad }).evs).toEqual(NO_EVS);
    }
  });
  it('an empty form has no entered observation, and one stat is enough to count', () => {
    expect(enteredObservations(DEFAULT_IDENTIFY)).toEqual([]);
    const one = { ...emptyObservation(), stats: setSix(NO_EVS, 3, 17) };
    expect(enteredObservations({ ...DEFAULT_IDENTIFY, observations: [one] })).toHaveLength(1);
  });
});
