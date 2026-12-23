import { describe, expect, it } from 'vitest';
import {
  LOG_FORMAT, MAX_NOTES, mergeLog, newAttemptId, parseLog, readStoredLog, serializeLog, validateAttempt,
  type Attempt,
} from '../src/core/attemptlog';
import { DEFAULT_PLAN } from '../src/core/flowplan';
import type { Character } from '../src/core/checksum';

const R: Character = {
  name: '\uFF3A\uFF3A\uFF3A\uFF27\uFF27', gender: 'Boy', tid: 17070, sid: 2128, clock: 'XX:00', starter: 'Mudkip',
  seenZigzagoon: true, seenWurmple: false, seenWingull: false,
  textSpeed: 'Fast', battleScene: 'Off', battleStyle: 'Set', sound: 'Stereo', buttonMode: 'L=A', frameType: 2,
};
const attempt = (over: Partial<Attempt> = {}): Attempt => ({
  id: 'a1', at: '2026-01-02T03:04:05.000Z', character: R, constants: DEFAULT_PLAN,
  cues: { interval: 500, beeps: 5, flashMs: 120, latencyMs: 0, noFlash: null }, idFrame: 4500,
  aim: { frames: 8 * 3600 + 2 * 60 + 27, seed: 0xf500 }, outcome: { shiny: null, notes: '' }, identification: null, ...over,
});
const ident = () => ({ candidates: 54, nearestSeed: 0x2354, nearestDistance: 3, level: 5 });

describe('export and import', () => {
  const full = [
    attempt(),
    attempt({ id: 'a2', at: '2026-02-01T00:00:00.000Z', idFrame: null, aim: null, outcome: { shiny: true, notes: 'Salac, 8min — ok' }, identification: ident() }),
    attempt({ id: 'a3', at: '2026-03-01T00:00:00.000Z', cues: { interval: 300, beeps: 3, flashMs: 50, latencyMs: -20, noFlash: true }, constants: { ...DEFAULT_PLAN, biasFrames: -5.97 } }),
  ];
  it('round trips the cue type and audio delay, and still reads an entry without them', () => {
    const withMode = [attempt({ cues: { interval: 500, beeps: 5, flashMs: 120, latencyMs: 0, noFlash: null, mode: 'both', audioLatencyMs: 90 } })];
    expect(parseLog(serializeLog(withMode))).toEqual({ ok: true, attempts: withMode });
    expect(parseLog(serializeLog([attempt()]))).toMatchObject({ ok: true }); // the base entry has neither
  });
  it('reads an older entry that stored `supported`, and drops the field', () => {
    const old = JSON.stringify({ format: LOG_FORMAT, version: 1, attempts: [{ ...attempt(), identification: { ...ident(), supported: true } }] });
    const r = parseLog(old);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.attempts[0]!.identification).toEqual(ident());
  });
  it('round trips losslessly', () => {
    const text = serializeLog(full);
    expect(JSON.parse(text).format).toBe(LOG_FORMAT);
    const back = parseLog(text);
    expect(back).toEqual({ ok: true, attempts: full });
    expect(serializeLog((back as { attempts: Attempt[] }).attempts)).toBe(text);
  });
  it('an empty log round trips', () => expect(parseLog(serializeLog([]))).toEqual({ ok: true, attempts: [] }));

  it('rejects files that are not a log, with a message', () => {
    for (const [text, msg] of [
      ['not json {', /not JSON/], ['[]', /not a Shiny Jirachi RNG Manipulation Assistant attempt log/], ['{"format":"other"}', /not a Shiny Jirachi RNG Manipulation Assistant attempt log/],
      [JSON.stringify({ format: LOG_FORMAT, version: 2, attempts: [] }), /version 2/], [JSON.stringify({ format: LOG_FORMAT, version: 1 }), /no list/],
    ] as const) {
      const r = parseLog(text);
      expect(r.ok).toBe(false);
      expect((r as { error: string }).error).toMatch(msg);
    }
  });
  it('rejects the whole file when one entry is bad, naming the entry, and when ids repeat', () => {
    const doc = (attempts: unknown[]) => JSON.stringify({ format: LOG_FORMAT, version: 1, attempts });
    const bad = parseLog(doc([attempt(), { ...attempt({ id: 'x' }), constants: null }]));
    expect(bad).toEqual({ ok: false, error: 'Entry 2: constants are missing.' });
    const dup = parseLog(doc([attempt(), attempt()]));
    expect(dup).toEqual({ ok: false, error: 'Entry 2: the id a1 appears twice.' });
  });
  it('merge keeps existing entries, adds new ones in time order, and importing twice changes nothing', () => {
    const mine = [full[2]!, attempt({ id: 'a1', outcome: { shiny: false, notes: 'mine' } })];
    const m = mergeLog(mine, full);
    expect(m.added).toBe(1);
    expect(m.skipped).toBe(2);
    expect(m.attempts.map((a) => a.id)).toEqual(['a1', 'a2', 'a3']);
    expect(m.attempts.find((a) => a.id === 'a1')!.outcome.notes).toBe('mine'); // the existing entry wins
    expect(mergeLog(m.attempts, full).added).toBe(0);
    expect(mergeLog(m.attempts, full).attempts).toEqual(m.attempts);
  });
});

describe('validation', () => {
  const bad = (patch: object) => validateAttempt({ ...attempt(), ...patch });
  it('accepts a good entry and returns a clean copy', () => {
    const a = validateAttempt({ ...attempt(), extra: 1, character: { ...R, extra: 2 } });
    expect(a).toEqual(attempt());
  });
  it.each([
    ['null', null], ['an array', []], ['no id', { ...attempt(), id: '' }],
  ])('rejects %s', (_n, v) => expect(typeof validateAttempt(v)).toBe('string'));
  it('rejects each bad field with its own message', () => {
    expect(bad({ at: 'yesterday' })).toBe('time is not valid');
    expect(bad({ character: { ...R, name: 'ＺＺＺＧＧＧＧＧ' } })).toBe('character name is not valid');
    expect(bad({ character: { ...R, name: 'abc' } })).toBe('character name is not valid');
    expect(bad({ character: { ...R, tid: 70000 } })).toBe('TID or SID is not valid');
    expect(bad({ character: { ...R, frameType: 21 } })).toBe('frame type is not valid');
    expect(bad({ character: { ...R, frameType: 0 } })).toBe('frame type is not valid');
    expect(bad({ id: 'x'.repeat(65) })).toBe('id is not valid');
    expect(bad({ character: { ...R, sound: 'Surround' } })).toBe('sound is not valid');
    expect(bad({ character: null })).toBe('character is missing');
    expect(bad({ constants: { ...DEFAULT_PLAN, fps: 0 } })).toBe('FPS is not valid');
    expect(bad({ constants: { ...DEFAULT_PLAN, biasFrames: 'x' } })).toBe('timing constants are not valid');
    expect(bad({ cues: { interval: 500 } })).toBe('cue settings are not valid');
    expect(bad({ cues: { interval: 1, beeps: 1, flashMs: 1, latencyMs: 0, noFlash: 'no' } })).toBe('cue flash setting is not valid');
    expect(bad({ cues: { interval: 1, beeps: 1, flashMs: 1, latencyMs: 0, noFlash: null, mode: 'loud' } })).toBe('cue type is not valid');
    expect(bad({ cues: { interval: 1, beeps: 1, flashMs: 1, latencyMs: 0, noFlash: null, audioLatencyMs: 'x' } })).toBe('audio delay is not valid');
    expect(bad({ idFrame: -1 })).toBe('idFrame is not valid');
    expect(bad({ aim: { frames: 216000, seed: 1 } })).toBe('aim is not valid');
    expect(bad({ aim: { frames: 1, seed: 65536 } })).toBe('aim is not valid');
    expect(bad({ outcome: { shiny: 'yes', notes: '' } })).toBe('outcome is not valid');
    expect(bad({ outcome: { shiny: null, notes: 'x'.repeat(MAX_NOTES + 1) } })).toBe('outcome is not valid');
    expect(bad({ identification: { ...ident(), candidates: -1 } })).toBe('identification is not valid');
    expect(bad({ identification: { ...ident(), level: 0 } })).toBe('identification level is not valid');
    expect(bad({ identification: 5 })).toBe('identification is not valid');
  });
  it('keeps the picked candidate of an identification, and old entries without one stay valid', () => {
    const picked = { seed: 0x7338, frames: 8 * 3600 + 4 * 60 + 2, shift: 62, changes: ['Sound → Stereo'] };
    const a = validateAttempt({ ...attempt(), identification: { ...ident(), picked } }) as Attempt;
    expect(a.identification!.picked).toEqual(picked);
    const old = validateAttempt({ ...attempt(), identification: ident() }) as Attempt;
    expect(old.identification!.picked).toBeUndefined();
    const unknown = { seed: 0x7338, frames: null, shift: null, changes: [] };
    expect((validateAttempt({ ...attempt(), identification: { ...ident(), picked: unknown } }) as Attempt).identification!.picked).toEqual(unknown);
    expect((validateAttempt({ ...attempt(), identification: { ...ident(), picked: null } }) as Attempt).identification!.picked).toBeUndefined();
  });
  it('keeps the nearest candidate with its play time and berry, and rejects a bad one', () => {
    const nearest = { seed: 0xece1, frames: 8 * 3600 + 2 * 60 + 7, shift: 4, changes: [], berry: 'Ganlon' };
    const a = validateAttempt({ ...attempt(), identification: { ...ident(), nearest } }) as Attempt;
    expect(a.identification!.nearest).toEqual(nearest);
    expect(a.identification!.picked).toBeUndefined();
    const bad = (n: unknown) => validateAttempt({ ...attempt(), identification: { ...ident(), nearest: n } });
    expect(bad({ ...nearest, berry: 'Oran' })).toBe('nearest candidate is not valid');
    expect(bad({ ...nearest, seed: -1 })).toBe('nearest candidate is not valid');
    const picked = (berry: unknown) => validateAttempt({ ...attempt(), identification: { ...ident(), picked: { ...nearest, berry } } });
    expect((picked('Salac') as Attempt).identification!.picked!.berry).toBe('Salac');
    expect(picked(7)).toBe('picked candidate is not valid');
  });
  it('keeps the unit of the nearest distance, and rejects an unknown one', () => {
    const withUnit = (nearestUnit: unknown) => validateAttempt({ ...attempt(), identification: { ...ident(), nearestUnit } });
    expect((withUnit('frames') as Attempt).identification!.nearestUnit).toBe('frames');
    expect((withUnit(undefined) as Attempt).identification!.nearestUnit).toBeUndefined(); // older entries: seed steps
    expect(withUnit('furlongs')).toBe('identification is not valid');
  });
  it('rejects a picked candidate that is not valid', () => {
    const p = { seed: 0x7338, frames: 100, shift: 5, changes: [] };
    const withPicked = (picked: unknown) => validateAttempt({ ...attempt(), identification: { ...ident(), picked } });
    for (const x of [5, { ...p, seed: 65536 }, { ...p, frames: 216000 }, { ...p, shift: 1.5 }, { ...p, changes: 'Sound' }, { ...p, changes: [3] },
      { ...p, changes: ['x'.repeat(61)] }, { ...p, changes: Array(7).fill('Sound') }]) {
      expect(withPicked(x)).toBe('picked candidate is not valid');
    }
  });
  it('accepts boundary values', () => {
    expect(typeof bad({ aim: { frames: 215_999, seed: 65535 }, idFrame: 16_776_959, character: { ...R, name: '', tid: 0, sid: 65535, frameType: 1 } })).toBe('object');
    expect(typeof bad({ outcome: { shiny: false, notes: 'x'.repeat(MAX_NOTES) } })).toBe('object');
    expect(typeof bad({ id: 'x'.repeat(64) })).toBe('object');
  });
});

describe('stored log', () => {
  it('reads good entries and sets bad ones aside instead of dropping them', () => {
    const junk = { id: 'bad' };
    const r = readStoredLog([attempt(), junk, attempt(), attempt({ id: 'a9' })]);
    expect(r.attempts.map((a) => a.id)).toEqual(['a1', 'a9']);
    expect(r.unusable).toEqual([junk, attempt()]); // the junk entry and the repeated id
  });
  it('nothing stored is an empty log, and a stored value that is not a list is set aside whole', () => {
    expect(readStoredLog(undefined)).toEqual({ attempts: [], unusable: [] });
    expect(readStoredLog(null)).toEqual({ attempts: [], unusable: [] });
    expect(readStoredLog('oops')).toEqual({ attempts: [], unusable: ['oops'] });
  });
});

describe('ids', () => {
  it('are built from the time and a random part', () => {
    expect(newAttemptId(0, () => 0)).toBe('0-0');
    expect(newAttemptId(1700000000000, () => 0.5)).toMatch(/^[0-9a-z]+-[0-9a-z]+$/);
    expect(newAttemptId(1, () => 0.1)).not.toBe(newAttemptId(1, () => 0.2));
  });
});
