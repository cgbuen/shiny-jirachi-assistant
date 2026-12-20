import { describe, expect, it } from 'vitest';
import { offsetMs, DEFAULT_PLAN } from '../src/core/flowplan';
import { pressError, pressStats, roundBias, suggestBias } from '../src/core/practice';

describe('practice statistics', () => {
  it('error is press minus target, late is positive', () => {
    expect(pressError(5030, 5000)).toBe(30);
    expect(pressError(4990, 5000)).toBe(-10);
  });
  it('mean and sample standard deviation on a known set', () => {
    const s = pressStats([2, 4, 4, 4, 5, 5, 7, 9])!; // mean 5, sum of squares 32
    expect(s.meanMs).toBe(5);
    expect(s.sdMs).toBeCloseTo(Math.sqrt(32 / 7), 10);
    expect(s.n).toBe(8);
  });
  it('one press has a mean and no deviation, none has no stats', () => {
    expect(pressStats([12])).toEqual({ n: 1, meanMs: 12, sdMs: null });
    expect(pressStats([])).toBeNull();
  });
  it('bias cancels the mean: late presses move the cue earlier, early presses delay it', () => {
    expect(suggestBias(30, 59.7275).ms).toBe(-30);
    expect(suggestBias(-30, 59.7275).ms).toBe(30);
    expect(suggestBias(0, 59.7275).ms + 0).toBe(0);
  });
  it('bias in frames equals ms / (1000 / fps)', () => {
    const b = suggestBias(-100, 59.7275);
    expect(b.frames).toBeCloseTo(100 / (1000 / 59.7275), 10);
    expect(b.frames).toBeCloseTo(5.97275, 8);
    expect(suggestBias(-100, 60).frames).toBeCloseTo(6, 10);
  });
  it('applying the bias moves the Offset by the expected milliseconds', () => {
    const P = 30_000;
    const base = offsetMs(P, DEFAULT_PLAN);
    for (const mean of [-100, -33.3, 25, 80]) {
      const frames = roundBias(suggestBias(mean, DEFAULT_PLAN.fps).frames);
      const moved = offsetMs(P, { ...DEFAULT_PLAN, biasFrames: frames }) - base;
      expect(Math.abs(moved - -mean)).toBeLessThanOrEqual(1.5); // rounding to 0.01 frame and to whole ms
    }
  });
  it('roundBias keeps two decimals', () => {
    expect(roundBias(1.23456)).toBe(1.23);
    expect(roundBias(-0.005)).toBe(-0);
  });
});
