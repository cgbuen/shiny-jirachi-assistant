import { describe, expect, it } from 'vitest';
import { targetMs } from '../src/core/scheduler';
import { offsetMs, DEFAULT_PLAN, frameFor } from '../src/core/flowplan';
import { playTimeFrames } from '../src/core/checksum';
import {
  MAX_ADJUST, variableConfig,
  DEFAULT_RUN_PLAN, choicesLocked, identityLocked, initialRun, parsePlan, planReady, runCharacter, runReducer, tabsLocked,
  type RunAction, type RunState,
} from '../src/state/run';

const run = (s: RunState, ...as: RunAction[]) => as.reduce(runReducer, s);
const named = (): RunState => run(initialRun(), { type: 'plan', patch: { name: 'ＺＺＺ' } });
const ROW = { frame: 4500, tid: 17070, sid: 2128 };
// R at 8m02s27f with idFrame 4500: Frame 4413, Offset 494042, timer target 567,928 ms after Start.
const P = playTimeFrames(8, 2, 27);
const CFG = variableConfig(offsetMs(P, DEFAULT_PLAN), DEFAULT_PLAN.fps);
const T_MS = (frameFor(4500, DEFAULT_PLAN) / DEFAULT_PLAN.fps) * 1000 + offsetMs(P, DEFAULT_PLAN); // 567,927.55
const ARM = (now: number): RunAction => ({ type: 'arm', now, frame: frameFor(4500, DEFAULT_PLAN), cfg: CFG });
/** Plan confirmed and the stopwatch started (at clock reading 1000). */
const started = (): RunState => run(named(), { type: 'confirmPlan' }, { type: 'start', now: 1000 });

describe('Run steps', () => {
  it('begins at Plan with the default plan, nothing started, nothing locked', () => {
    const s = initialRun();
    expect(s).toMatchObject({ step: 'plan', startedAt: null, id: null, armed: false, plan: DEFAULT_RUN_PLAN });
    expect(identityLocked(s)).toBe(false);
    expect(choicesLocked(s)).toBe(false);
  });

  it('cannot leave Plan without a name', () => {
    expect(planReady(initialRun().plan)).toBe(false);
    expect(run(initialRun(), { type: 'confirmPlan' }).step).toBe('plan');
    expect(run(named(), { type: 'confirmPlan' }).step).toBe('start');
  });

  it('the stopwatch starts only on a start action, once, after the plan is confirmed', () => {
    expect(run(named(), { type: 'start', now: 5 }).startedAt).toBeNull(); // still on Plan
    const s = run(named(), { type: 'confirmPlan' });
    expect(s.startedAt).toBeNull();
    const t = run(s, { type: 'start', now: 5 });
    expect(t).toMatchObject({ startedAt: 5, step: 'tid' });
    expect(run(t, { type: 'start', now: 99 }).startedAt).toBe(5);
  });

  it('cannot start with the name cleared while the Plan is reopened', () => {
    const s = run(run(named(), { type: 'confirmPlan' }), { type: 'plan', patch: { name: '' } });
    expect(run(s, { type: 'start', now: 5 }).startedAt).toBeNull();
  });

  it('a TID can be picked only after Start, and moves on to Target', () => {
    expect(run(run(named(), { type: 'confirmPlan' }), { type: 'pickId', row: ROW }).id).toBeNull();
    const s = run(started(), { type: 'pickId', row: ROW });
    expect(s).toMatchObject({ step: 'target', id: ROW });
  });

  it('name and gender lock once the TID exists, starter and clock stay editable', () => {
    const s = run(started(), { type: 'pickId', row: ROW });
    expect(identityLocked(s)).toBe(true);
    const t = run(s, { type: 'plan', patch: { name: 'ＡＡ', gender: 'Girl', starter: 'Mudkip', clock: 'XX:01-59' } });
    expect(t.plan).toEqual({ name: 'ＺＺＺ', gender: 'Boy', starter: 'Mudkip', clock: 'XX:01-59' });
  });

  it('name and gender are still editable before the TID, even after Start', () => {
    const t = run(started(), { type: 'plan', patch: { name: 'Ａ', gender: 'Girl' } });
    expect(t.plan).toMatchObject({ name: 'Ａ', gender: 'Girl' });
  });

  it('starter and clock lock when armed', () => {
    const s = run(started(), { type: 'pickId', row: ROW }, { type: 'pickTarget', frames: P }, ARM(1000));
    expect(choicesLocked(s)).toBe(true);
    expect(s.step).toBe('arm');
    const t = run(s, { type: 'plan', patch: { starter: 'Mudkip', clock: '00:00' } });
    expect(t.plan.starter).toBe(s.plan.starter);
    expect(t.plan.clock).toBe(s.plan.clock);
  });

  it('cannot arm before a TID is picked', () => {
    expect(run(started(), ARM(1000)).armed).toBe(false);
    expect(run(run(started(), { type: 'pickId', row: ROW }), ARM(1000)).armed).toBe(false); // no target yet
  });

  it('the Plan form can be reopened after Plan, and Done only closes it', () => {
    const s = run(started(), { type: 'editPlan', open: true });
    expect(s.editingPlan).toBe(true);
    const t = run(s, { type: 'confirmPlan' });
    expect(t).toMatchObject({ editingPlan: false, step: 'tid' });
    expect(run(named(), { type: 'editPlan', open: true }).editingPlan).toBe(false); // nothing to reopen on Plan itself
  });

  it('changing the TID goes back to the TID step, but not once armed', () => {
    const s = run(started(), { type: 'pickId', row: ROW });
    expect(run(s, { type: 'changeId' }).step).toBe('tid');
    const armed = run(s, { type: 'pickTarget', frames: P }, ARM(1000));
    expect(armed.armed).toBe(true);
    expect(run(armed, { type: 'changeId' }).step).toBe('arm');
    expect(run(s, { type: 'pickTarget', frames: P }, { type: 'changeId' })).toMatchObject({ step: 'tid', target: null });
    expect(run(s, { type: 'changeId' }).id).toEqual(ROW); // the old pick stays until a new one
  });

  it('Start over keeps the plan and unlocks everything', () => {
    const s = run(started(), { type: 'pickId', row: ROW }, { type: 'pickTarget', frames: P }, ARM(1000), { type: 'reset' });
    expect(s).toMatchObject({ step: 'plan', startedAt: null, id: null, armed: false, editingPlan: false, target: null, engine: null, adjust: 0 });
    expect(s.plan.name).toBe('ＺＺＺ');
    expect(identityLocked(s)).toBe(false);
  });
});

const atTarget = (): RunState => run(started(), { type: 'pickId', row: ROW });
const atArm = (): RunState => run(atTarget(), { type: 'pickTarget', frames: P });

describe('Target and Arm', () => {
  it('picking a target needs the TID step done, and moves to Arm', () => {
    expect(run(started(), { type: 'pickTarget', frames: P }).target).toBeNull();
    expect(atArm()).toMatchObject({ step: 'arm', target: P, adjust: 0, armed: false });
  });

  it('a target is picked only on the Target step', () => {
    expect(run(atArm(), { type: 'pickTarget', frames: P + 1 }).target).toBe(P);
  });

  it('changing the target goes back to the Target step, not once armed', () => {
    expect(run(atArm(), { type: 'changeTarget' }).step).toBe('target');
    const armed = run(atArm(), ARM(1000));
    expect(run(armed, { type: 'changeTarget' }).step).toBe('arm');
  });

  it('changing starter or clock drops the target and returns to Target', () => {
    for (const patch of [{ starter: 'Mudkip' }, { clock: '00:00' }] as const) {
      expect(run(atArm(), { type: 'plan', patch })).toMatchObject({ step: 'target', target: null });
    }
    expect(run(atTarget(), { type: 'plan', patch: { clock: '00:00' } }).step).toBe('target');
    // setting the same value again changes nothing
    expect(run(atArm(), { type: 'plan', patch: { starter: DEFAULT_RUN_PLAN.starter } }).step).toBe('arm');
  });

  it('plus and minus count frames before arming, up to the limit, and Reset clears them', () => {
    let s = run(atArm(), { type: 'adjust', delta: 1 }, { type: 'adjust', delta: 1 }, { type: 'adjust', delta: -1 });
    expect(s.adjust).toBe(1);
    expect(run(s, { type: 'resetAdjust' }).adjust).toBe(0);
    for (let i = 0; i < MAX_ADJUST + 5; i++) s = run(s, { type: 'adjust', delta: 1 });
    expect(s.adjust).toBe(MAX_ADJUST);
    for (let i = 0; i < 2 * MAX_ADJUST + 5; i++) s = run(s, { type: 'adjust', delta: -1 });
    expect(s.adjust).toBe(-MAX_ADJUST);
    expect(run(atTarget(), { type: 'adjust', delta: 1 }).adjust).toBe(0); // only on the Arm step
  });

  it('arms with Frame 4413 and a target 567,928 ms after Start, and nothing arms by itself', () => {
    expect(atArm().armed).toBe(false);
    const s = run(atArm(), ARM(1000 + 60_000));
    expect(s.armed).toBe(true);
    expect(s.engine).toMatchObject({ startedAt: 1000, frame: 4413, adjusted: 0 });
    expect(targetMs(s.engine!, CFG)).toBeCloseTo(T_MS, 6);
    expect(Math.round(T_MS)).toBe(567_928);
  });

  it('applies the pre-arm adjustment to the armed target', () => {
    const s = run(atArm(), { type: 'adjust', delta: 1 }, { type: 'adjust', delta: 1 }, ARM(1000 + 60_000));
    expect(s.engine!.adjusted).toBe(2);
    expect(targetMs(s.engine!, CFG)).toBeCloseTo(T_MS + 2 * (1000 / DEFAULT_PLAN.fps), 6);
  });

  it('refuses to arm when the target is closer than the cue span plus 3 s, and says so', () => {
    // the limit is 5,000 ms (span 2,000 plus 3,000) before the target
    const edge = 1000 + T_MS - 5000;
    expect(run(atArm(), ARM(edge - 1)).armed).toBe(true);
    const late = run(atArm(), ARM(edge + 1));
    expect(late.armed).toBe(false);
    expect(late.armError).toBe('too close');
    expect(run(late, { type: 'adjust', delta: 1 }).armError).toBeNull(); // a new press clears the message
  });

  it('a pre-arm adjustment that pushes the target inside the margin is refused too', () => {
    const now = 1000 + T_MS - 5000 - 5; // 5 ms inside the limit: one frame (16.7 ms) matters
    expect(run(atArm(), ARM(now)).armed).toBe(true);
    expect(run(atArm(), { type: 'adjust', delta: -1 }, ARM(now)).armed).toBe(false); // one frame earlier is too close
    expect(run(atArm(), { type: 'adjust', delta: 1 }, ARM(now)).armed).toBe(true);
  });

  it('cannot arm twice', () => {
    const s = run(atArm(), ARM(1000));
    const t = run(s, ARM(5000));
    expect(t.engine).toEqual(s.engine);
  });

  it('Abort goes back to Target, keeping the stopwatch and TID, and unlocks starter and clock', () => {
    const s = run(atArm(), ARM(1000), { type: 'abort' });
    expect(s).toMatchObject({ armed: false, engine: null, target: null, step: 'target', startedAt: 1000, id: ROW });
    expect(choicesLocked(s)).toBe(false);
    expect(identityLocked(s)).toBe(true);
    expect(run(atArm(), { type: 'abort' }).step).toBe('arm'); // nothing to abort
  });
});

describe('A finished Run', () => {
  it('finish marks an armed Run finished, and does nothing before arming', () => {
    expect(run(atArm(), ARM(1000), { type: 'finish' }).finished).toBe(true);
    expect(run(atArm(), { type: 'finish' }).finished).toBe(false);
    expect(run(initialRun(), { type: 'finish' }).finished).toBe(false);
    expect(initialRun().finished).toBe(false);
  });
  it('keeps everything the log and Identify need, and can no longer be aborted or changed', () => {
    const f = run(atArm(), ARM(1000), { type: 'seen', patch: { zigzagoon: true } }, { type: 'finish' });
    expect(run(f, { type: 'abort' })).toBe(f);
    expect(run(f, { type: 'seen', patch: { wurmple: true } }).seen).toEqual(f.seen);
    expect(f).toMatchObject({ armed: true, startedAt: 1000, id: ROW, seen: { zigzagoon: true } });
  });
  it('a reset clears it, a new Run is not finished', () => {
    const f = run(atArm(), ARM(1000), { type: 'finish' }, { type: 'reset' });
    expect(f.finished).toBe(false);
    expect(f.armed).toBe(false);
  });
  it('the tabs are locked from Start until the Run finishes, and open again after it', () => {
    expect(tabsLocked(initialRun())).toBe(false);
    expect(tabsLocked(started())).toBe(true);
    expect(tabsLocked(run(atArm(), ARM(1000)))).toBe(true);
    expect(tabsLocked(run(atArm(), ARM(1000), { type: 'finish' }))).toBe(false);
    expect(tabsLocked(run(atArm(), ARM(1000), { type: 'finish' }, { type: 'reset' }))).toBe(false);
  });
});

describe('Run character and saved plan', () => {
  it('builds a character from the plan, the ids and the technique baseline', () => {
    const s = run(started(), { type: 'plan', patch: { starter: 'Mudkip' } }, { type: 'pickId', row: ROW });
    expect(runCharacter(s)).toMatchObject({
      name: 'ＺＺＺ', gender: 'Boy', starter: 'Mudkip', clock: 'XX:00', tid: 17070, sid: 2128,
      textSpeed: 'Fast', battleScene: 'Off', battleStyle: 'Set', sound: 'Stereo', buttonMode: 'L=A', frameType: 10,
    });
    expect(runCharacter(named())).toMatchObject({ tid: 0, sid: 0 });
  });

  it('reads a saved plan field by field', () => {
    expect(parsePlan(undefined)).toEqual(DEFAULT_RUN_PLAN);
    expect(parsePlan({ name: 'ＺＺ', gender: 'Girl', starter: 'Mudkip', clock: '00:00' })).toEqual({ name: 'ＺＺ', gender: 'Girl', starter: 'Mudkip', clock: '00:00' });
    expect(parsePlan({ name: 'abc', gender: 'x', starter: 'Pikachu', clock: 5 })).toEqual(DEFAULT_RUN_PLAN); // not in the character table
    expect(parsePlan({ name: 'ＺＺＺＺＺＺＺＺ' }).name).toBe(''); // 8 characters
    expect(parsePlan({ name: 'ＺＺＺＺＺＺＺ' }).name).toBe('ＺＺＺＺＺＺＺ');
  });
});

describe('armed nudge actions', () => {
  const K = DEFAULT_PLAN;
  const armed = (): RunState => run(started(), { type: 'pickId', row: ROW }, { type: 'pickTarget', frames: P }, ARM(1000));
  const NOW = 1000 + 10_000;

  it('seen and markDone only act while armed, and markDone toggles without duplicates', () => {
    const idle = run(started(), { type: 'seen', patch: { wurmple: true } }, { type: 'markDone', key: 'a=1', done: true });
    expect(idle.seen.wurmple).toBe(false);
    expect(idle.doneItems).toEqual([]);
    const s = run(armed(), { type: 'seen', patch: { wurmple: true } }, { type: 'markDone', key: 'a=1', done: true }, { type: 'markDone', key: 'a=1', done: true });
    expect(s.seen).toMatchObject({ wurmple: true, zigzagoon: false });
    expect(s.doneItems).toEqual(['a=1']);
    expect(run(s, { type: 'markDone', key: 'a=1', done: false }).doneItems).toEqual([]);
  });

  it('armedAdjust moves the target one frame, records history, and Undo restores it', () => {
    const a = armed();
    const b = run(a, { type: 'armedAdjust', delta: 1, now: NOW, k: K });
    expect(b.engine!.adjusted).toBe(1);
    expect(b.history).toEqual([{ target: P, adjusted: 0 }]);
    const c = run(b, { type: 'armedAdjust', delta: -1, now: NOW, k: K }, { type: 'armedAdjust', delta: -1, now: NOW, k: K });
    expect(c.engine!.adjusted).toBe(-1);
    const d = run(c, { type: 'undo', now: NOW, k: K });
    expect(d.engine!.adjusted).toBe(0);
    expect(d.history).toHaveLength(2);
    expect(run(a, { type: 'undo', now: NOW, k: K })).toBe(a);
  });

  it('armedAdjust and undo are refused inside the guard before the cue span', () => {
    const b = run(armed(), { type: 'armedAdjust', delta: 1, now: NOW, k: K });
    const late = T_MS + 1000 - 100; // 100 ms before the target, well inside the cue span
    const c = run(b, { type: 'armedAdjust', delta: 1, now: late, k: K });
    expect(c.engine!.adjusted).toBe(1);
    expect(c.armError).not.toBeNull();
    const d = run(b, { type: 'undo', now: late, k: K });
    expect(d.engine!.adjusted).toBe(1);
    expect(d.armError).toBe('too close');
  });

  it('reaim moves to a new play time with no adjustment and Undo goes back', () => {
    const a = armed();
    const b = run(a, { type: 'armedAdjust', delta: 1, now: NOW, k: K }, { type: 'armedAdjust', delta: 1, now: NOW, k: K }, { type: 'reaim', frames: P + 600, now: NOW, k: K });
    expect(b.target).toBe(P + 600);
    expect(b.engine!.adjusted).toBe(0);
    expect(b.history).toHaveLength(3);
    const c = run(b, { type: 'undo', now: NOW, k: K });
    expect(c.target).toBe(P);
    expect(c.engine!.adjusted).toBe(2);
  });

  it('reaim is refused when the new time is already too close', () => {
    const a = armed();
    const b = run(a, { type: 'reaim', frames: P + 30, now: 1000 + T_MS - 1000, k: K }); // half a second later, 1 s before the old target
    expect(b.target).toBe(P);
    expect(b.armError).not.toBeNull();
  });

  it('the cue group in Settings sets how close an adjustment may come', () => {
    // 20 beeps 5 s apart is a 95 s span: an adjustment 90 s before the target is refused, with the default group it is allowed.
    const now = 1000 + T_MS - 90_000;
    expect(run(armed(), { type: 'armedAdjust', delta: 1, now, k: K }).engine!.adjusted).toBe(1);
    const slow = run(armed(), { type: 'armedAdjust', delta: 1, now, k: K, cues: { interval: 5000, beeps: 20 } });
    expect(slow.engine!.adjusted).toBe(0);
    expect(slow.armError).not.toBeNull();
    const re = run(armed(), { type: 'reaim', frames: P + 30, now, k: K, cues: { interval: 5000, beeps: 20 } });
    expect(re.target).toBe(P);
  });

  it('abort clears the nudge state', () => {
    const s = run(armed(), { type: 'seen', patch: { wingull: true } }, { type: 'markDone', key: 'x=1', done: true }, { type: 'armedAdjust', delta: 1, now: NOW, k: K }, { type: 'abort' });
    expect(s).toMatchObject({ doneItems: [], history: [] });
    expect(s.seen).toEqual({ zigzagoon: false, wurmple: false, wingull: false });
  });
});
