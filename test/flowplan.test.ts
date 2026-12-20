import { describe, expect, it } from 'vitest';
import golden from './golden/flowplan.json';
import { DEFAULT_PLAN, frameFor, offsetMs, planNumbers, validatePlan, type PlanConstants } from '../src/core/flowplan';
import { playTimeFrames } from '../src/core/checksum';

interface Entry { idFrame: number; playFrames: number; frame: number; offsetMs: number; constants?: Omit<PlanConstants, 'biasFrames'> }
const withConstants = (e: Entry): PlanConstants => ({ ...DEFAULT_PLAN, ...e.constants });

describe('Frame and Offset', () => {
  it('has the defaults from the owner sheet', () => {
    expect(DEFAULT_PLAN).toEqual({ fps: 59.7275, idFrameAdjustment: -87, finalFrameAdjustment: -20, extraDelayMs: 9726, biasFrames: 0 });
  });

  it('idFrame 4500 and R at 28,947 frames give Frame 4413 and Offset 494,042', () => {
    expect(planNumbers(28947, 4500)).toEqual({ frame: 4413, offsetMs: 494_042 });
  });

  it('the other known offsets', () => {
    for (const [p, want] of [[18150, 313_271], [21749, 373_528], [25348, 433_785], [18126, 312_869]] as const) {
      expect(offsetMs(p, DEFAULT_PLAN), String(p)).toBe(want);
    }
  });

  it('9m02s26f differs from 8m02s27f by one play-time minute less one frame: 60,256 or 60,257 ms', () => {
    const a = offsetMs(playTimeFrames(8, 2, 27), DEFAULT_PLAN), b = offsetMs(playTimeFrames(9, 2, 26), DEFAULT_PLAN);
    expect([60_256, 60_257]).toContain(b - a);
  });

  it('shows only the offset when no idFrame is known', () => {
    expect(planNumbers(28947, null)).toEqual({ frame: null, offsetMs: 494_042 });
  });

  it('bias shifts the play time before converting', () => {
    for (const b of [-3, 0, 2, 40]) expect(offsetMs(28947, { ...DEFAULT_PLAN, biasFrames: b })).toBe(offsetMs(28947 + b, DEFAULT_PLAN));
  });

  it('equals the native numbers for the default constants', () => {
    const rows = golden.defaults as Entry[];
    expect(rows.length).toBeGreaterThan(300);
    for (const e of rows) expect(planNumbers(e.playFrames, e.idFrame), JSON.stringify(e)).toEqual({ frame: e.frame, offsetMs: e.offsetMs });
  });

  it('equals the native numbers for random constants', () => {
    for (const e of golden.custom as Entry[]) {
      expect(planNumbers(e.playFrames, e.idFrame, withConstants(e)), JSON.stringify(e)).toEqual({ frame: e.frame, offsetMs: e.offsetMs });
    }
  });

  it('rounds exact halves away from zero like the native code, also when negative', () => {
    for (const e of golden.halves as Entry[]) expect(offsetMs(e.playFrames, withConstants(e)), JSON.stringify(e)).toBe(e.offsetMs);
    expect(offsetMs(1, { ...DEFAULT_PLAN, fps: 2000, finalFrameAdjustment: -10, extraDelayMs: 0 })).toBe(-5);
  });

  it('frameFor applies only the id adjustment', () => {
    expect(frameFor(4500, DEFAULT_PLAN)).toBe(4413);
    expect(frameFor(100, { ...DEFAULT_PLAN, idFrameAdjustment: 5 })).toBe(105);
  });

  it('validates the constants', () => {
    expect(validatePlan(DEFAULT_PLAN)).toBeNull();
    expect(validatePlan({ ...DEFAULT_PLAN, fps: 0 })).toMatch(/FPS/);
    expect(validatePlan({ ...DEFAULT_PLAN, fps: NaN })).toMatch(/FPS/);
    expect(validatePlan({ ...DEFAULT_PLAN, extraDelayMs: Infinity })).toMatch(/Extra delay/);
  });
});
