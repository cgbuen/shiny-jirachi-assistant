import { describe, expect, it } from 'vitest';
import { NO_EVS, findCandidates, nearTargetByTime, type Observation, type PlayTime } from '../src/core/identify';
import { buildLogEntry, candidateFor, type LogInput } from '../src/state/identify-log';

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
