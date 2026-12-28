import { describe, expect, it } from 'vitest';
import { NO_EVS, suggestedBias } from '../src/core/identify';
import { NOTHING_SEEN } from '../src/core/nudge';
import { START_OPTIONS } from '../src/core/planner';
import { approxFrames, emptyObservation, enteredObservations, parseIdentify, parseLastAim, setSix, DEFAULT_IDENTIFY } from '../src/state/identify';

describe('the approximate save time', () => {
  it('reads minutes or minutes:seconds as frames, and nothing else', () => {
    expect(approxFrames('8')).toBe(8 * 3600);
    expect(approxFrames('8:02')).toBe((8 * 60 + 2) * 60);
    expect(approxFrames(' 12:30 ')).toBe((12 * 60 + 30) * 60);
    for (const bad of ['', '8:', '8:2', '8:75', 'abc', '123', '8.5', '-1']) expect(approxFrames(bad)).toBeNull();
  });
  it('is empty with a 10 minute range by default, keeps a valid time, and clamps the range', () => {
    expect(parseIdentify({})).toMatchObject({ approx: '', approxRange: 10 });
    expect(parseIdentify({ approx: '8:02', approxRange: 5 })).toMatchObject({ approx: '8:02', approxRange: 5 });
    expect(parseIdentify({ approx: 'soon', approxRange: 500 })).toMatchObject({ approx: '', approxRange: 60 });
    expect(parseIdentify({ approx: '8:02', approxRange: 0 }).approxRange).toBe(1);
  });
});

describe('a saved Hit window (legacy field)', () => {
  it('is ignored now that the field is gone', () => {
    expect(parseIdentify({ window: 70 })).toEqual(parseIdentify({}));
    expect('window' in parseIdentify({ window: 70 })).toBe(false);
  });
});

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
  it('takes a nature saved on an observation, as it was before there was one for the Jirachi', () => {
    expect(parseIdentify({ observations: [{ nature: 'mild' }, { nature: 'Hasty' }] }).nature).toBe('Mild');
    expect(parseIdentify({ observations: [{ nature: '' }, { nature: 'Hasty' }] }).nature).toBe('Hasty');
    expect(parseIdentify({ nature: 'Bold', observations: [{ nature: 'Mild' }] }).nature).toBe('Bold');
    expect(parseIdentify({ observations: [{ nature: 'Sweet' }] }).nature).toBe('');
  });
  it('clamps stats to 0..999 and EVs to 0..255', () => {
    const o = obs({ level: 5, stats: [-5, 1, 2, 3, 4, 5000], evs: [300, 0, 0, 0, 0, -1] });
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

describe('parseLastAim', () => {
  const options = { textSpeed: 'Slow', battleScene: 'On', battleStyle: 'Shift', sound: 'Mono', buttonMode: 'LR', frameType: 7 };
  it('keeps the options and encounters saved with the aim', () => {
    const seen = { zigzagoon: true, wurmple: false, wingull: true };
    expect(parseLastAim({ seed: 0xf500, frames: 100, options, seen })).toEqual({ seed: 0xf500, frames: 100, options, seen });
  });
  it('treats a record saved before them as the starting options with nothing met', () => {
    expect(parseLastAim({ seed: 0xf500, frames: 100 })).toEqual({ seed: 0xf500, frames: 100, options: START_OPTIONS, seen: NOTHING_SEEN });
  });
  it('replaces options that are not the game\'s choices and reads only true as seen', () => {
    const got = parseLastAim({ seed: 1, frames: 2, options: { ...options, sound: 'Surround' }, seen: { zigzagoon: 'yes', wurmple: true } })!;
    expect(got.options).toEqual(START_OPTIONS);
    expect(got.seen).toEqual({ zigzagoon: false, wurmple: true, wingull: false });
    expect(parseLastAim({ seed: 1, frames: 2, options: { ...options, frameType: 99 } })!.options).toEqual(START_OPTIONS);
  });
  it('rejects a record without a usable seed or play time', () => {
    expect(parseLastAim({ seed: 'x', frames: 2 })).toBeNull();
    expect(parseLastAim(null)).toBeNull();
  });
});

describe('the Bias kept with the last aim', () => {
  const base = { seed: 0xf500, frames: 100, options: START_OPTIONS, seen: NOTHING_SEEN };
  it('is read back with its cue type, and dropped when either is missing or wrong', () => {
    expect(parseLastAim({ ...base, bias: -3.5, mode: 'both' })).toMatchObject({ bias: -3.5, mode: 'both' });
    expect(parseLastAim({ ...base, bias: 2 })).not.toHaveProperty('bias');
    expect(parseLastAim({ ...base, mode: 'audio' })).not.toHaveProperty('mode');
    expect(parseLastAim({ ...base, bias: 'x', mode: 'nope' })).not.toHaveProperty('bias');
  });
});

describe('suggestedBias', () => {
  it('raises Bias by the miss when early and lowers it when late, from the Bias that attempt used', () => {
    expect(suggestedBias(-10, 0)).toBe(10);
    expect(suggestedBias(-10, 4)).toBe(14);
    expect(suggestedBias(9, 0)).toBe(-9);
    expect(suggestedBias(9, 2.5)).toBe(-6.5);
    expect(suggestedBias(-1, 0.333)).toBe(1.33);
  });
});

describe('the play time range', () => {
  it('is one of the choices, and 5 seconds when missing or odd', () => {
    expect(parseIdentify({ range: 30 }).range).toBe(30);
    expect(parseIdentify({ range: 0 }).range).toBe(0);
    expect(parseIdentify({ range: 7 }).range).toBe(5);
    expect(parseIdentify({}).range).toBe(5);
  });
});
