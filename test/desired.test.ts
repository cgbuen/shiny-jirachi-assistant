import { describe, expect, it } from 'vitest';
import { SEEDS_BY_NATURE, desiredSummary, natureOf, planRowNatures, wantedSeeds } from '../src/core/desired';
import { OUTCOMES, START_OPTIONS, bestNudgeAt, scoreWindow } from '../src/core/planner';
import { SHINY_SEEDS } from '../src/core/shiny';
import { DEFAULT_CHARACTER, type Character } from '../src/core/checksum';
import { DEFAULT_RUN_PLAN, initialRun, parsePlan, planReady, runReducer, type RunState } from '../src/state/run';

const seed = (name: string) => SHINY_SEEDS.find((s) => natureOf(s) === name)!;
const two = [seed('Jolly'), seed('Timid')];
const C: Character = { ...DEFAULT_CHARACTER, ...START_OPTIONS, name: 'MAY', gender: 'Girl', tid: 100, sid: 65000, starter: 'Mudkip', clock: 'XX:00' };

describe('desired natures: text', () => {
  it('has nine different natures', () => expect(new Set(SEEDS_BY_NATURE.map(natureOf)).size).toBe(9));
  it('summarises any, names, a count and none', () => {
    expect(desiredSummary(SHINY_SEEDS)).toBe('any');
    expect(desiredSummary(two)).toBe('Jolly, Timid');
    expect(desiredSummary(SHINY_SEEDS.slice(0, 3))).toBe('3 of 9');
    expect(desiredSummary([])).toBe('none');
    expect(planRowNatures(SHINY_SEEDS)).toBe('');
    expect(planRowNatures(SHINY_SEEDS.slice(0, 6))).toBe('6 natures');
    expect(wantedSeeds(SHINY_SEEDS)).toBeUndefined();
    expect(wantedSeeds(two)).toEqual(two);
  });
});

describe('desired natures: scoring', () => {
  it('lists only play times, seeds and masks of desired natures', () => {
    const g = scoreWindow(C, 7 * 3600, 10 * 3600 + 3599, two);
    let s = g.next();
    while (!s.done) s = g.next();
    const rows = s.value;
    expect(rows.length).toBeGreaterThan(0);
    const allowed = two.reduce((m, sd) => m | (1 << SHINY_SEEDS.indexOf(sd)), 0);
    for (const r of rows) {
      expect(r.masks.every((m) => (m & ~allowed) === 0)).toBe(true);
      expect(r.nudges.every((n) => n === null || two.includes(n.seed))).toBe(true);
      expect(r.coverage).toBeGreaterThan(0);
    }
    for (const o of OUTCOMES) {
      const n = bestNudgeAt(C, o, rows[0]!.frames, two);
      if (n) expect(two).toContain(n.seed);
    }
  });
});

describe('desired natures: run state', () => {
  const plan = { ...DEFAULT_RUN_PLAN, name: 'MAY' };
  const atArm: RunState = { ...initialRun(plan), step: 'arm', startedAt: 0, id: { frame: 1000, tid: 1, sid: 2 }, target: 30000, want: seed('Jolly'), settled: true };

  it('defaults to all nine and needs at least one', () => {
    expect(DEFAULT_RUN_PLAN.natures).toEqual(SHINY_SEEDS);
    expect(planReady(plan)).toBe(true);
    expect(planReady({ ...plan, natures: [] })).toBe(false);
  });
  it('reads a saved choice, and all nine for an unusable one', () => {
    expect(parsePlan({ natures: two }).natures).toEqual([...two].sort((a, b) => a - b));
    expect(parsePlan({ natures: [] }).natures).toEqual([]);
    for (const natures of [undefined, 'Jolly', [1, 2]]) expect(parsePlan({ natures }).natures).toEqual(SHINY_SEEDS);
  });
  it('clears a picked target when changed before commit', () => {
    const next = runReducer(atArm, { type: 'plan', patch: { natures: two } });
    expect(next).toMatchObject({ step: 'target', target: null, want: null, settled: false, dropped: 'natures' });
  });
  it('is locked after commit', () => {
    const armed = { ...atArm, armed: true };
    expect(runReducer(armed, { type: 'plan', patch: { natures: two } }).plan.natures).toEqual(SHINY_SEEDS);
  });
});
