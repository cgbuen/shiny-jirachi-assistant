import { describe, expect, it } from 'vitest';
import { DEFAULT_PLAN } from '../src/core/flowplan';
import { DEFAULT_TECHNIQUE } from '../src/core/planner';
import { DEFAULT_CUES } from '../src/cues/gating';
import {
  DEFAULT_RUN_CUES, PLAN_LIMITS, parseBiasByMode, parsePlanConstants, parseRunCues, parseTechnique, runCueSettings,
} from '../src/state/settings';

describe('parsePlanConstants', () => {
  it('gives the defaults for nothing, junk or a non-object', () => {
    for (const raw of [undefined, null, 5, 'x', [], {}]) expect(parsePlanConstants(raw)).toEqual(DEFAULT_PLAN);
  });
  it('keeps valid values and falls back field by field', () => {
    const k = parsePlanConstants({ fps: 60, idFrameAdjustment: -90.4, finalFrameAdjustment: 'x', extraDelayMs: 9000, biasFrames: 1.5 });
    expect(k).toEqual({ fps: 60, idFrameAdjustment: -90, finalFrameAdjustment: DEFAULT_PLAN.finalFrameAdjustment, extraDelayMs: 9000, biasFrames: 1.5 });
  });
  it('rejects a zero, negative, infinite or absurd FPS', () => {
    for (const fps of [0, -60, Infinity, NaN, 5000, '60']) expect(parsePlanConstants({ fps }).fps).toBe(DEFAULT_PLAN.fps);
  });
  it('clamps the adjustments and the delay', () => {
    const k = parsePlanConstants({ idFrameAdjustment: -99999, finalFrameAdjustment: 99999, extraDelayMs: -5, biasFrames: 1e9 });
    expect(k).toMatchObject({ idFrameAdjustment: -1000, finalFrameAdjustment: 1000, extraDelayMs: 0, biasFrames: 1000 });
  });
});

describe('parseTechnique', () => {
  it('gives the defaults for nothing or junk', () => {
    expect(parseTechnique(undefined)).toEqual(DEFAULT_TECHNIQUE);
    expect(parseTechnique('x')).toEqual(DEFAULT_TECHNIQUE);
  });
  it('round-trips the defaults through JSON', () => {
    expect(parseTechnique(JSON.parse(JSON.stringify(DEFAULT_TECHNIQUE)))).toEqual(DEFAULT_TECHNIQUE);
  });
  it('ignores a saved baseline, which the planner no longer uses', () => {
    expect(parseTechnique({ baseline: { textSpeed: 'Slow', frameType: 99 } })).toEqual(DEFAULT_TECHNIQUE);
  });
  it('ignores the old nudge limit and per-option permissions in saved data', () => {
    const t = parseTechnique({ nudgeLimit: 1, mayChange: { sound: false } });
    expect(t).toEqual(DEFAULT_TECHNIQUE);
  });
  it('clamps the limits and rejects a backwards window', () => {
    expect(parseTechnique({ maxPathRisk: 'medium' })).toMatchObject({ maxPathRisk: 'medium' });
    expect(parseTechnique({ maxPathRisk: 'severe' })).toMatchObject({ maxPathRisk: 'high' }); // not a level: the default
    expect(parseTechnique({ minScore: 40 })).toEqual(DEFAULT_TECHNIQUE); // the old numeric setting is ignored
    expect(parseTechnique({ minCoverage: 8 })).toEqual(DEFAULT_TECHNIQUE); // the old setting is ignored
    expect(parseTechnique({ windowMinutes: [3, 99] }).windowMinutes).toEqual([3, 59]);
    expect(parseTechnique({ windowMinutes: [10, 4] }).windowMinutes).toEqual(DEFAULT_TECHNIQUE.windowMinutes);
    expect(parseTechnique({ windowMinutes: [1] }).windowMinutes).toEqual(DEFAULT_TECHNIQUE.windowMinutes);
  });
});

describe('parseRunCues and runCueSettings', () => {
  it('defaults to 5 beeps 500ms and no fast-flash consent', () => {
    expect(parseRunCues(undefined)).toEqual(DEFAULT_RUN_CUES);
    expect(DEFAULT_RUN_CUES).toEqual({ interval: 500, beeps: 5, fastOk: false });
  });
  it('clamps and only accepts fastOk when it is exactly true', () => {
    expect(parseRunCues({ interval: 1, beeps: 99, fastOk: 'yes' })).toEqual({ interval: 50, beeps: 20, fastOk: false });
    expect(parseRunCues({ interval: 250, beeps: 3, fastOk: true })).toEqual({ interval: 250, beeps: 3, fastOk: true });
  });
  it('forces the sweep bar only for a fast flash rate without consent', () => {
    const fast = { interval: 250, beeps: 5, fastOk: false };
    expect(runCueSettings(fast, DEFAULT_CUES, false).noFlash).toBe(true);
    expect(runCueSettings({ ...fast, fastOk: true }, DEFAULT_CUES, false)).toEqual(DEFAULT_CUES);
    expect(runCueSettings(DEFAULT_RUN_CUES, DEFAULT_CUES, false)).toEqual(DEFAULT_CUES);
    expect(runCueSettings({ ...fast, beeps: 1 }, DEFAULT_CUES, false)).toEqual(DEFAULT_CUES); // one beep has no rate
  });
});

describe('parseBiasByMode', () => {
  it('starts every cue type at 0', () => {
    expect(parseBiasByMode(undefined, undefined)).toEqual({ visual: 0, audio: 0, both: 0 });
  });
  it('moves the one bias of an older save to Visual, the mode it was learned with', () => {
    expect(parseBiasByMode(undefined, { biasFrames: -3.5 })).toEqual({ visual: -3.5, audio: 0, both: 0 });
  });
  it('prefers the saved bias for each mode, ignoring the old one, and clamps and fills in', () => {
    expect(parseBiasByMode({ visual: 1, audio: 99999, both: 'x' }, { biasFrames: -3.5 })).toEqual({ visual: 1, audio: PLAN_LIMITS.bias, both: 0 });
  });
});
