import { describe, expect, it } from 'vitest';
import { validateAttempt, type Attempt, type Identification } from '../src/core/attemptlog';
import { playTimeFrames } from '../src/core/checksum';
import { DEFAULT_PLAN } from '../src/core/flowplan';
import { START_OPTIONS, bestNudgeAt, OUTCOMES } from '../src/core/planner';
import { DEFAULT_CUES } from '../src/cues/gating';
import { ATTACH_WINDOW_MS, attachIdentification, attemptFromRun, standaloneAttempt, type Context } from '../src/state/log';
import { initialRun, runCharacter, runReducer, type RunAction, type RunState } from '../src/state/run';
import { offsetMs, frameFor } from '../src/core/flowplan';
import { variableConfig } from '../src/state/run';

const P = playTimeFrames(8, 2, 27);
const CTX: Context = { plan: DEFAULT_PLAN, cue: { ...DEFAULT_CUES, flashMs: 150 }, runCues: { interval: 400, beeps: 4 }, now: Date.UTC(2026, 0, 2, 3, 4, 5), id: 'fixed' };
const run = (s: RunState, ...as: RunAction[]) => as.reduce(runReducer, s);
function armed(extra: RunAction[] = []): RunState {
  const s = run(initialRun(), { type: 'plan', patch: { name: 'ＺＺＺＧＧ', starter: 'Mudkip' } }, { type: 'confirmPlan' }, { type: 'start', now: 1000 },
    { type: 'pickId', row: { frame: 4500, tid: 17070, sid: 2128 } }, { type: 'pickTarget', frames: P },
    { type: 'arm', now: 1000, frame: frameFor(4500, DEFAULT_PLAN), cfg: variableConfig(offsetMs(P, DEFAULT_PLAN), DEFAULT_PLAN.fps) });
  return run(s, ...extra);
}
const found = (over: Partial<Identification> = {}): Identification => ({ candidates: 54, nearestSeed: 0x2354, nearestDistance: 3, level: 5, ...over });

describe('attemptFromRun', () => {
  it('is null before there is a TID, a target or an armed engine', () => {
    expect(attemptFromRun(initialRun(), CTX)).toBeNull();
    expect(attemptFromRun(run(initialRun(), { type: 'plan', patch: { name: 'Ａ' } }), CTX)).toBeNull();
  });
  it('holds the character, ids, constants, cues, idFrame and the aim, and is a valid entry', () => {
    const s = armed();
    const a = attemptFromRun(s, CTX)!;
    expect(validateAttempt(a)).toEqual(a);
    expect(a).toMatchObject({ id: 'fixed', at: '2026-01-02T03:04:05.000Z', idFrame: 4500, constants: DEFAULT_PLAN, outcome: { shiny: null, notes: '' }, identification: null });
    expect(a.character).toMatchObject({ name: 'ＺＺＺＧＧ', gender: 'Boy', tid: 17070, sid: 2128, starter: 'Mudkip', clock: 'XX:00' });
    expect(a.cues).toEqual({ interval: 400, beeps: 4, flashMs: 150, latencyMs: 0, noFlash: null, mode: 'visual', audioLatencyMs: 0 });
    const none = OUTCOMES.find((o) => !o.zigzagoon && !o.wurmple && !o.wingull)!;
    const nudge = bestNudgeAt(runCharacter(s), none, P);
    expect(nudge).not.toBeNull();
    expect(a.aim).toEqual({ frames: P, seed: nudge!.seed });
    expect(a.character).toMatchObject(nudge!.variant); // the options the nudge asked for
  });
  it('follows the encounters ticked and the play time re-aimed', () => {
    // Zigzagoon alone has a nudge at P + 1.
    const s = armed([{ type: 'seen', patch: { zigzagoon: true } }, { type: 'reaim', frames: P + 1, now: 2000, k: DEFAULT_PLAN }]);
    const a = attemptFromRun(s, CTX)!;
    expect(a.character).toMatchObject({ seenZigzagoon: true, seenWurmple: false, seenWingull: false });
    const o = OUTCOMES.find((x) => x.zigzagoon && !x.wurmple && !x.wingull)!;
    const n = bestNudgeAt({ ...runCharacter(s), seenZigzagoon: true }, o, P + 1)!;
    expect(n).not.toBeNull();
    expect(a.aim).toEqual({ frames: P + 1, seed: n.seed });
    expect(a.character).toMatchObject(n.variant);
  });
  it('has no aim and the starting options when there is no nudge for what was met', () => {
    // Zigzagoon and Wingull together have no nudge at P.
    const s = armed([{ type: 'seen', patch: { zigzagoon: true, wingull: true } }]);
    const o = OUTCOMES.find((x) => x.zigzagoon && !x.wurmple && x.wingull)!;
    expect(bestNudgeAt({ ...runCharacter(s), seenZigzagoon: true, seenWingull: true }, o, P)).toBeNull();
    const a = attemptFromRun(s, CTX)!;
    expect(a.aim).toBeNull();
    expect(a.character).toMatchObject({ ...START_OPTIONS, seenZigzagoon: true, seenWingull: true });
    expect(validateAttempt(a)).toEqual(a);
  });
  it('makes an id and a time when none is given', () => {
    const rest: Context = { plan: CTX.plan, cue: CTX.cue, runCues: CTX.runCues, now: CTX.now };
    const a = attemptFromRun(armed(), rest)!;
    expect(a.id).toMatch(/^[0-9a-z]+-[0-9a-z]+$/);
    expect(a.at).toBe(new Date(CTX.now).toISOString());
  });
});

describe('attachIdentification', () => {
  const base = (id: string, aim: Attempt['aim'], at = '2026-01-02T00:00:00.000Z'): Attempt =>
    ({ ...attemptFromRun(armed(), { ...CTX, id })!, aim, at });
  const fb = () => standaloneAttempt(armed(), { ...CTX, id: 'new' });
  const AIM = { frames: P, seed: 0xf500 };

  it('puts the result on the newest attempt with the same aim that has none', () => {
    const a = base('a', AIM), b = base('b', AIM), c = base('c', { frames: 5, seed: 0xf500 });
    const r = attachIdentification([a, b, c], found(), AIM, fb());
    expect(r.attached).toBe(true);
    expect(r.id).toBe('b');
    expect(r.attempts.map((x) => x.identification !== null)).toEqual([false, true, false]);
    expect(r.attempts).toHaveLength(3);
  });
  it('attaches only to an attempt made in the last 24 hours, otherwise it starts a new entry', () => {
    const now = Date.parse(fb().at);
    expect(ATTACH_WINDOW_MS).toBe(24 * 3600 * 1000);
    const iso = (ms: number) => new Date(ms).toISOString();
    const inside = base('in', AIM, iso(now - ATTACH_WINDOW_MS)); // exactly 24 hours is still inside
    expect(attachIdentification([inside], found(), AIM, fb())).toMatchObject({ attached: true, id: 'in' });
    const old = base('old', AIM, iso(now - ATTACH_WINDOW_MS - 1));
    const r = attachIdentification([old], found(), AIM, fb());
    expect(r).toMatchObject({ attached: false, id: 'new' });
    expect(r.attempts[0]!.identification).toBeNull(); // the old entry is left alone
    expect(r.attempts[1]).toMatchObject({ aim: AIM, identification: { candidates: 54 } });
    // an old and a recent attempt with the same aim: the recent one gets it
    const recent = base('recent', AIM, iso(now - 60_000));
    expect(attachIdentification([old, recent], found(), AIM, fb()).id).toBe('recent');
    // an attempt dated in the future (a clock change) still counts as recent
    expect(attachIdentification([base('future', AIM, iso(now + 3600_000))], found(), AIM, fb()).attached).toBe(true);
  });
  it('skips an attempt that already has an identification', () => {
    const a = base('a', AIM), b = { ...base('b', AIM), identification: found() };
    const r = attachIdentification([a, b], found({ candidates: 1 }), AIM, fb());
    expect(r.id).toBe('a');
    expect(r.attempts[0]!.identification!.candidates).toBe(1);
    expect(r.attempts[1]!.identification!.candidates).toBe(54);
  });
  it('adds a new entry when nothing matches or there is no aim', () => {
    const a = base('a', AIM);
    const r = attachIdentification([a], found(), { frames: 1, seed: 2 }, fb());
    expect(r).toMatchObject({ attached: false, id: 'new' });
    expect(r.attempts).toHaveLength(2);
    expect(r.attempts[1]).toMatchObject({ aim: { frames: 1, seed: 2 }, identification: { candidates: 54 } });
    const none = attachIdentification([a], found(), null, fb());
    expect(none.attached).toBe(false);
    expect(none.attempts[1]!.aim).toBeNull();
    expect(none.attempts[0]!.identification).toBeNull();
  });
  describe('with a derived result', () => {
    const derived = { shiny: false, notes: 'Lv 5, Mild\n26/15/13/17/15/15' };
    it('fills a pending result and empty notes on the attempt it attaches to', () => {
      const r = attachIdentification([base('a', AIM)], found(), AIM, fb(), derived);
      expect(r.attempts[0]!.outcome).toEqual({ shiny: false, notes: derived.notes });
    });
    it('never replaces a result or notes that were already set', () => {
      const a = { ...base('a', AIM), outcome: { shiny: true, notes: 'my own note' } };
      const r = attachIdentification([a], found(), AIM, fb(), derived);
      expect(r.attempts[0]!.outcome).toEqual({ shiny: true, notes: 'my own note' });
      const half = { ...base('b', AIM), outcome: { shiny: null, notes: 'kept' } };
      expect(attachIdentification([half], found(), AIM, fb(), derived).attempts[0]!.outcome).toEqual({ shiny: false, notes: 'kept' });
    });
    it('a new entry starts with it', () => {
      const r = attachIdentification([], found(), null, fb(), { shiny: null, notes: 'x' });
      expect(r.attempts[0]!.outcome).toEqual({ shiny: null, notes: 'x' });
      expect(attachIdentification([], found(), null, fb()).attempts[0]!.outcome).toEqual({ shiny: null, notes: '' });
    });
  });
  it('a standalone entry takes the character and ids of the aim, not those of a later Run', () => {
    const who = { name: 'ＡＢ', gender: 'Girl' as const, starter: 'Torchic' as const, clock: '00:00' as const, tid: 5, sid: 6, frame: 4600 };
    const s = standaloneAttempt(armed(), CTX, { options: START_OPTIONS, seen: { zigzagoon: false, wurmple: false, wingull: false }, who });
    expect(s).toMatchObject({ idFrame: 4600, character: { name: 'ＡＢ', gender: 'Girl', starter: 'Torchic', clock: '00:00', tid: 5, sid: 6 } });
    expect(validateAttempt(s)).toEqual(s);
  });
  it('standalone entries are valid even without a TID', () => {
    const s = standaloneAttempt(initialRun(), CTX);
    expect(validateAttempt(s)).toEqual(s);
    expect(s).toMatchObject({ idFrame: null, aim: null });
  });
  it('a standalone entry takes the ids it is given when the Run has none, as after New attempt', () => {
    const ids = { frame: 4500, tid: 1234, sid: 5678 };
    const s = standaloneAttempt(initialRun(), CTX, null, ids);
    expect(s).toMatchObject({ idFrame: 4500, character: { tid: 1234, sid: 5678 } });
    expect(validateAttempt(s)).toEqual(s);
    expect(standaloneAttempt(initialRun(), CTX, null, null)).toMatchObject({ idFrame: null, character: { tid: 0, sid: 0 } });
  });
  it('standalone entries use the options and encounters of the last aim when there is one', () => {
    const options = { ...START_OPTIONS, frameType: 12, sound: 'Mono' as const };
    const s = standaloneAttempt(armed(), CTX, { options, seen: { zigzagoon: true, wurmple: false, wingull: true } });
    expect(validateAttempt(s)).toEqual(s);
    expect(s.character).toMatchObject({ ...options, seenZigzagoon: true, seenWurmple: false, seenWingull: true });
    expect(standaloneAttempt(armed(), CTX).character).toMatchObject(START_OPTIONS);
  });
});
