import { describe, expect, it } from 'vitest';
import {
  DEFAULT_RUN_PLAN, choicesLocked, identityLocked, initialRun, parsePlan, planReady, runCharacter, runReducer,
  type RunAction, type RunState,
} from '../src/state/run';

const run = (s: RunState, ...as: RunAction[]) => as.reduce(runReducer, s);
const named = (): RunState => run(initialRun(), { type: 'plan', patch: { name: 'ＺＺＺ' } });
const ROW = { frame: 4500, tid: 17070, sid: 2128 };
/** Plan confirmed and the stopwatch started. */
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
    const s = run(started(), { type: 'pickId', row: ROW }, { type: 'arm' });
    expect(choicesLocked(s)).toBe(true);
    expect(s.step).toBe('arm');
    const t = run(s, { type: 'plan', patch: { starter: 'Mudkip', clock: '00:00' } });
    expect(t.plan.starter).toBe(s.plan.starter);
    expect(t.plan.clock).toBe(s.plan.clock);
  });

  it('cannot arm before a TID is picked', () => {
    expect(run(started(), { type: 'arm' }).armed).toBe(false);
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
    expect(run(s, { type: 'arm' }, { type: 'changeId' }).step).toBe('arm');
    expect(run(s, { type: 'changeId' }).id).toEqual(ROW); // the old pick stays until a new one
  });

  it('Start over keeps the plan and unlocks everything', () => {
    const s = run(started(), { type: 'pickId', row: ROW }, { type: 'arm' }, { type: 'reset' });
    expect(s).toMatchObject({ step: 'plan', startedAt: null, id: null, armed: false, editingPlan: false });
    expect(s.plan.name).toBe('ＺＺＺ');
    expect(identityLocked(s)).toBe(false);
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
