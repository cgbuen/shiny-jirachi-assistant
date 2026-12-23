import { describe, expect, it } from 'vitest';
import type { Attempt } from '../src/core/attemptlog';
import { DEFAULT_PLAN } from '../src/core/flowplan';
import { NO_EVS, findCandidates, nearTargetByTime, type Observation, type PlayTime } from '../src/core/identify';
import { biasHint, biasHintFor, biasHintOfEntry, buildLogEntry, candidateFor, type LogInput } from '../src/state/identify-log';

const LV5: Observation = { level: 5, stats: [26, 15, 13, 17, 15, 15], evs: NO_EVS, nature: 'Mild' };
const listed = findCandidates([LV5]);
const AIM = 28_800;
const one = listed.find((c) => c.berry === 'Ganlon')!;
const other = listed.find((c) => c.seed !== one.seed)!;
const times = (...t: [number, number, string[]?][]): Map<number, PlayTime[]> => {
  const m = new Map<number, PlayTime[]>();
  for (const [seed, frames, changes] of t) m.set(seed, [...(m.get(seed) ?? []), { seed, frames, changes: changes ?? [] }]);
  return m;
};
const input = (over: Partial<LogInput> = {}): LogInput => ({
  listed, first: LV5, window: 20, near: null, pickedSeed: null, timesBySeed: new Map(), aimFrames: null, berryFilter: 'any', ...over,
});

describe('candidateFor', () => {
  it('takes the berry and the first play time, and how far that is from the aim', () => {
    const c = candidateFor(one.seed, { listed, aimFrames: AIM, timesBySeed: times([one.seed, AIM + 62, ['Frame type → 5']], [one.seed, AIM + 70]) });
    expect(c).toEqual({ seed: one.seed, berry: 'Ganlon', frames: AIM + 62, shift: 62, changes: ['Frame type → 5'] });
  });
  it('has no time, shift or changes for a seed with no play time, and no shift without an aim', () => {
    expect(candidateFor(one.seed, { listed, aimFrames: AIM, timesBySeed: new Map() })).toEqual({ seed: one.seed, berry: 'Ganlon', frames: null, shift: null, changes: [] });
    expect(candidateFor(one.seed, { listed, aimFrames: null, timesBySeed: times([one.seed, AIM + 5]) }).shift).toBeNull();
  });
});

describe('buildLogEntry', () => {
  it('counts the candidates and keeps the window and level, with no pick or nearest when there is nothing to show', () => {
    const { found, derived } = buildLogEntry(input());
    expect(found).toEqual({ candidates: 54, window: 20, supported: false, nearestSeed: null, nearestDistance: null, level: 5 });
    expect(derived).toEqual({ shiny: false, notes: 'Lv 5, Mild\n26/15/13/17/15/15' });
  });
  it('keeps the picked candidate, and leaves its berry out of the notes', () => {
    const { found, derived } = buildLogEntry(input({ pickedSeed: one.seed, aimFrames: AIM, timesBySeed: times([one.seed, AIM + 4]) }));
    expect(found.picked).toEqual({ seed: one.seed, berry: 'Ganlon', frames: AIM + 4, shift: 4, changes: [] });
    expect(found.nearest).toBeUndefined();
    expect(derived.notes).toBe('Lv 5, Mild\n26/15/13/17/15/15');
  });
  it('keeps the nearest candidate in frames when it has a play time, and says so with the unit', () => {
    const near = nearTargetByTime(listed, new Map([[one.seed, 4], [other.seed, -30]]), 20);
    const { found } = buildLogEntry(input({ near, aimFrames: AIM, timesBySeed: times([one.seed, AIM + 4], [other.seed, AIM - 30]) }));
    expect(found).toMatchObject({ supported: near.supported, nearestSeed: one.seed, nearestDistance: 4, nearestUnit: 'frames' });
    expect(found.nearest).toMatchObject({ seed: one.seed, frames: AIM + 4, shift: 4 });
  });
  it('does not keep a nearest candidate that has no play time, and then the note may name the berry', () => {
    const near = nearTargetByTime(listed, new Map([[one.seed, 4]]), 20);
    const { found, derived } = buildLogEntry(input({ near, aimFrames: AIM, timesBySeed: new Map(), berryFilter: 'Ganlon', listed: listed.filter((c) => c.berry === 'Ganlon') }));
    expect(found.nearest).toBeUndefined();
    expect(derived.notes).toBe('Lv 5, Ganlon, Mild\n26/15/13/17/15/15');
  });
  it('has empty notes and no level with no observation', () => {
    const { found, derived } = buildLogEntry(input({ first: undefined }));
    expect(found.level).toBeNull();
    expect(derived.notes).toBe('');
  });
});

describe('suggested Bias', () => {
  it('turns an early shift into a higher Bias and a late one into a lower Bias, for the cue type used', () => {
    expect(biasHintFor(-15, 70, 0, 'visual')).toEqual({ shift: -15, mode: 'visual', used: 0, suggested: 15 });
    expect(biasHintFor(9, 20, 4, 'audio')).toEqual({ shift: 9, mode: 'audio', used: 4, suggested: -5 });
  });
  it('gives nothing for no shift, a shift of 0, a miss beyond the window, or an attempt that kept no Bias or cue type', () => {
    expect(biasHintFor(null, 20, 0, 'visual')).toBeNull();
    expect(biasHintFor(0, 20, 0, 'visual')).toBeNull();
    expect(biasHintFor(21, 20, 0, 'visual')).toBeNull();
    expect(biasHintFor(-5, 20, undefined, 'visual')).toBeNull();
    expect(biasHintFor(-5, 20, 0, undefined)).toBeNull();
  });
  it('on the Identify tab uses only the picked candidate, and never guesses from the nearest', () => {
    const base = { listed, aimFrames: AIM, window: 20, timesBySeed: times([one.seed, AIM - 10]) };
    expect(biasHint({ ...base, pickedSeed: one.seed }, { bias: 4, mode: 'audio' })).toMatchObject({ shift: -10, suggested: 14 });
    expect(biasHint({ ...base, pickedSeed: null }, { bias: 4, mode: 'audio' })).toBeNull();
    expect(biasHint({ ...base, pickedSeed: one.seed, aimFrames: null }, { bias: 4, mode: 'audio' })).toBeNull(); // a typed aim has no time
    expect(biasHint({ ...base, pickedSeed: one.seed }, null)).toBeNull();
  });
  it('for a logged entry uses the picked candidate with the Bias and cue type the entry kept', () => {
    const entry = (over: Partial<Attempt>): Attempt => ({
      id: 'a', at: '2026-01-01T00:00:00.000Z', character: {} as never, constants: { ...DEFAULT_PLAN, biasFrames: 3 }, cues: { interval: 500, beeps: 5, flashMs: 120, latencyMs: 0, noFlash: null, mode: 'both' },
      idFrame: 1, aim: { frames: AIM, seed: one.seed }, outcome: { shiny: null, notes: '' }, identification: null, ...over,
    });
    const id = { candidates: 5, window: 20, supported: false, nearestSeed: one.seed, nearestDistance: 6, nearestUnit: 'frames' as const, level: 5 };
    const cand = { seed: one.seed, frames: AIM + 6, shift: 6, changes: [] as string[] };
    expect(biasHintOfEntry(entry({ identification: { ...id, picked: cand } }))).toEqual({ shift: 6, mode: 'both', used: 3, suggested: -3 });
    expect(biasHintOfEntry(entry({ identification: { ...id, nearest: cand } }))).toBeNull();
    expect(biasHintOfEntry(entry({ identification: null }))).toBeNull();
  });
});

