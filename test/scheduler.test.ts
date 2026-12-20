import { describe, expect, it } from 'vitest';
import {
  IDLE, NUDGE_GUARD_MS, RUN_MARGIN_MS, adjust, canAdjust, canSubmit, cueSpan, cuesFor, earliestReachable, elapsed, fixedCues,
  fixedRemaining, isRunning, nextRepeat, reachability, remaining, start, submit, targetForPlay, targetMs, undo, variableCues,
  type VariableConfig, type VariableState,
} from '../src/core/scheduler';
import { validateFixed } from '../src/core/timerspec';
import { DEFAULT_PLAN, offsetMs } from '../src/core/flowplan';
import { MAX_FRAMES, playTimeFrames } from '../src/core/checksum';

// A fake clock: tests pass `now` explicitly.
const cfg: VariableConfig = { fps: 60, offsetMs: 1000, interval: 500, beeps: 5 }; // span 2000
const started = (at = 10_000): VariableState => start(at);
const must = (r: ReturnType<typeof submit>): VariableState => { if (!r.ok) throw new Error(r.reason); return r.state; };

describe('cue times', () => {
  it('the j-th cue from the end is at offset - j*interval and the last is exactly at the offset', () => {
    const cues = cuesFor(5000, 500, 5);
    expect(cues.map((c) => c.atMs)).toEqual([3000, 3500, 4000, 4500, 5000]);
    expect(cues.map((c) => c.final)).toEqual([false, false, false, false, true]);
    expect(cues.map((c) => c.index)).toEqual([0, 1, 2, 3, 4]);
  });

  it('one beep is just the final cue, zero beeps no cues', () => {
    expect(cuesFor(700, 500, 1)).toEqual([{ atMs: 700, index: 0, final: true }]);
    expect(cuesFor(700, 500, 0)).toEqual([]);
    expect(cueSpan(500, 0)).toBe(0);
    expect(cueSpan(500, 1)).toBe(0);
    expect(cueSpan(500, 5)).toBe(2000);
  });

  it('Fixed 567928/73886/249918 at 500 ms and 5 beeps: each last cue is on its offset', () => {
    const r = validateFixed({ offsets: '567928/73886/249918', interval: '500', beeps: '5' });
    if (!r.ok) throw new Error('should validate');
    const cues = fixedCues(r.info);
    expect(cues).toHaveLength(15);
    expect(cues.map((c) => c.atMs)).toEqual([...cues.map((c) => c.atMs)].sort((a, b) => a - b));
    expect(cues.filter((c) => c.final).map((c) => c.atMs)).toEqual([73_886, 249_918, 567_928]);
    expect(cues[0]!.atMs).toBe(73_886 - 2000);
    expect(fixedRemaining(r.info, 0)).toBe(567_928);
    expect(fixedRemaining(r.info, 567_928)).toBe(0);
    expect(fixedRemaining(r.info, 600_000)).toBe(0);
  });

  it('overlapping groups interleave in time order', () => {
    const cues = fixedCues({ offsets: [1000, 1500], interval: 500, beeps: 3 });
    expect(cues.map((c) => c.atMs)).toEqual([0, 500, 500, 1000, 1000, 1500]);
    expect(cues.filter((c) => c.final).map((c) => c.atMs)).toEqual([1000, 1500]);
  });
});

describe('Variable Offset target and remaining time', () => {
  it('target = frame/fps*1000 + offset + adjusted frames', () => {
    const s = must(submit(started(), 600, cfg, 10_000)); // 600/60 = 10 s
    expect(targetMs(s, cfg)).toBe(11_000);
    expect(targetMs({ ...s, adjusted: 3 }, cfg)).toBeCloseTo(11_050, 9);
    expect(targetMs({ ...s, adjusted: -2 }, cfg)).toBeCloseTo(10_966.6666667, 6);
    expect(targetMs(IDLE, cfg)).toBeNull();
  });

  it('remaining counts down from the target and elapsed counts up from Start', () => {
    const s = must(submit(started(10_000), 600, cfg, 10_000));
    expect(elapsed(s, 12_500)).toBe(2500);
    expect(remaining(s, cfg, 12_500)).toBe(8500);
    expect(remaining(s, cfg, 10_000 + 11_000)).toBe(0);
    expect(remaining(s, cfg, 10_000 + 11_500)).toBe(-500);
    expect(remaining(started(), cfg, 10_500)).toBeNull();
    expect(elapsed(IDLE, 5)).toBe(0);
  });

  it('is running until the target passes and stopped before Start', () => {
    const s = must(submit(started(0), 600, cfg, 0));
    expect(isRunning(IDLE, cfg, 0)).toBe(false);
    expect(isRunning(started(0), cfg, 99_999)).toBe(true); // no target yet: stopwatch
    expect(isRunning(s, cfg, 10_999)).toBe(true);
    expect(isRunning(s, cfg, 11_000)).toBe(false);
  });

  it('cues for a submitted target end exactly on it', () => {
    const s = must(submit(started(0), 600, cfg, 0));
    const c = variableCues(s, cfg);
    expect(c.map((x) => x.atMs)).toEqual([9000, 9500, 10_000, 10_500, 11_000]);
    expect(variableCues(started(), cfg)).toEqual([]);
  });
});

describe('Submit enable rules', () => {
  it('needs the timer running', () => {
    expect(submit(IDLE, 600, cfg, 0)).toEqual({ ok: false, reason: 'not running' });
    expect(canSubmit(IDLE, 600, cfg, 0)).toBe(false);
  });

  it('refuses a second submit', () => {
    const s = must(submit(started(0), 600, cfg, 0));
    expect(submit(s, 600, cfg, 0)).toEqual({ ok: false, reason: 'already submitted' });
  });

  it('accepts a target exactly cue-span ahead and refuses one millisecond closer', () => {
    // target 11000 ms on the timer; span 2000; so elapsed 9000 is the last accepted moment
    expect(canSubmit(started(0), 600, cfg, 9000)).toBe(true);
    expect(canSubmit(started(0), 600, cfg, 9001)).toBe(false);
    expect(submit(started(0), 600, cfg, 9001)).toEqual({ ok: false, reason: 'too close' });
  });

  it('the Run margin adds three seconds to the span', () => {
    expect(RUN_MARGIN_MS).toBe(3000);
    expect(canSubmit(started(0), 600, cfg, 6000, RUN_MARGIN_MS)).toBe(true);
    expect(canSubmit(started(0), 600, cfg, 6001, RUN_MARGIN_MS)).toBe(false);
  });

  it('a one-beep timer has no span, so only the margin applies', () => {
    const one = { ...cfg, beeps: 1 };
    expect(canSubmit(started(0), 600, one, 11_000)).toBe(true);
    expect(canSubmit(started(0), 600, one, 11_001)).toBe(false);
  });

  it('rejects frames outside 0 to 16,776,959 and non-integers', () => {
    expect(submit(started(0), -1, cfg, 0)).toEqual({ ok: false, reason: 'bad frame' });
    expect(submit(started(0), 1.5, cfg, 0)).toEqual({ ok: false, reason: 'bad frame' });
    expect(submit(started(0), NaN, cfg, 0)).toEqual({ ok: false, reason: 'bad frame' });
    expect(submit(started(0), 16_776_960, cfg, 0)).toEqual({ ok: false, reason: 'bad frame' });
    expect(submit(started(0), 16_776_959, cfg, 0).ok).toBe(true);
    expect(submit(started(0), 0, { ...cfg, offsetMs: 5000 }, 0).ok).toBe(true);
  });

  it('Submit does not change the clock', () => {
    const s0 = started(123);
    const s = must(submit(s0, 600, cfg, 200));
    expect(s.startedAt).toBe(123);
    expect(s.frame).toBe(600);
    expect(s.adjusted).toBe(0);
    expect(s0.frame).toBeNull(); // the input state is not mutated
  });
});

describe('plus, minus and Undo', () => {
  const sub = () => must(submit(started(0), 600, cfg, 0));

  it('each press moves the target by one frame (1000/fps ms)', () => {
    let s = sub();
    const base = targetMs(s, cfg)!;
    s = must(adjust(s, 1, cfg, 100));
    expect(targetMs(s, cfg)! - base).toBeCloseTo(1000 / 60, 9);
    s = must(adjust(s, -1, cfg, 100));
    s = must(adjust(s, -1, cfg, 100));
    expect(targetMs(s, cfg)! - base).toBeCloseTo(-1000 / 60, 9);
    expect(s.adjusted).toBe(-1);
  });

  it('needs a submitted, running timer', () => {
    expect(adjust(IDLE, 1, cfg, 0)).toEqual({ ok: false, reason: 'not running' });
    expect(adjust(started(0), 1, cfg, 0)).toEqual({ ok: false, reason: 'not submitted' });
    expect(canAdjust(started(0), cfg, 0)).toBe(false);
  });

  it('is allowed while the target is more than span + 50 ms ahead, refused at exactly that', () => {
    expect(NUDGE_GUARD_MS).toBe(50);
    const s = sub(); // target 11000, span 2000, so the limit is elapsed 8950
    expect(canAdjust(s, cfg, 8949)).toBe(true);
    expect(canAdjust(s, cfg, 8950)).toBe(false);
    expect(adjust(s, 1, cfg, 8950)).toEqual({ ok: false, reason: 'too close' });
    expect(adjust(s, 1, cfg, 11_000)).toEqual({ ok: false, reason: 'finished' });
    expect(canAdjust(s, cfg, 8950, 0)).toBe(true); // a smaller guard moves the threshold
  });

  it('Undo cancels the submission and its presses, and Submit works again', () => {
    let s = sub();
    s = must(adjust(s, 1, cfg, 100));
    const u = undo(s, cfg, 200);
    expect(u.ok).toBe(true);
    const back = must(u);
    expect(back).toEqual({ startedAt: 0, frame: null, adjusted: 0 });
    expect(submit(back, 650, cfg, 200).ok).toBe(true);
  });

  it('Undo needs a submission and a running timer', () => {
    expect(undo(IDLE, cfg, 0)).toEqual({ ok: false, reason: 'not running' });
    expect(undo(started(0), cfg, 0)).toEqual({ ok: false, reason: 'not submitted' });
    expect(undo(sub(), cfg, 11_000)).toEqual({ ok: false, reason: 'finished' });
  });
});

describe('reachability (Run screen)', () => {
  const k = DEFAULT_PLAN;
  const idFrame = 4500;
  const R = playTimeFrames(8, 2, 27);

  it('R target: frame 4413 / 59.7275 + offset 494042 ms', () => {
    expect(targetForPlay(R, idFrame, k)).toBeCloseTo((4413 / 59.7275) * 1000 + 494_042, 6);
  });

  it('flags a play time closer than span + 3 s with the shortfall', () => {
    const t = targetForPlay(R, idFrame, k);
    const need = cueSpan(500, 5) + RUN_MARGIN_MS; // 5000
    const ok = reachability(R, idFrame, t - need, 500, 5, k);
    expect(ok).toMatchObject({ ok: true, neededMs: 5000, shortByMs: 0 });
    expect(ok.leadMs).toBeCloseTo(5000, 6);
    const late = reachability(R, idFrame, t - need + 1, 500, 5, k);
    expect(late.ok).toBe(false);
    expect(late.shortByMs).toBeCloseTo(1, 6);
    const past = reachability(R, idFrame, t + 1000, 500, 5, k);
    expect(past.ok).toBe(false);
    expect(past.shortByMs).toBeCloseTo(6000, 6);
  });

  it('earliestReachable is the first play time that passes, found by search', () => {
    const elapsedMs = 200_000;
    const p = earliestReachable(idFrame, elapsedMs, 500, 5, k)!;
    expect(reachability(p, idFrame, elapsedMs, 500, 5, k).ok).toBe(true);
    expect(p).toBeGreaterThan(0);
    expect(reachability(p - 1, idFrame, elapsedMs, 500, 5, k).ok).toBe(false);
  });

  it('earliestReachable matches a linear scan for several clocks', () => {
    for (const elapsedMs of [0, 1, 12_345, 99_999, 321_000]) {
      for (const [interval, beeps, margin] of [[500, 5, 3000], [250, 3, 0], [1000, 1, 3000]] as const) {
        let want: number | null = null;
        for (let p = 0; p <= MAX_FRAMES; p++) {
          if (reachability(p, idFrame, elapsedMs, interval, beeps, k, margin).ok) { want = p; break; }
        }
        expect(earliestReachable(idFrame, elapsedMs, interval, beeps, k, margin), `${elapsedMs} ${interval} ${beeps}`).toBe(want);
      }
    }
  });

  it('is 0 when everything is reachable and null when nothing is', () => {
    expect(earliestReachable(idFrame, -1e9, 500, 5, k)).toBe(0);
    expect(earliestReachable(idFrame, 1e9, 500, 5, k)).toBeNull();
    // The very last play time is the boundary
    const last = targetForPlay(MAX_FRAMES, idFrame, k);
    expect(earliestReachable(idFrame, last - 5000, 500, 5, k)).toBeLessThanOrEqual(MAX_FRAMES);
    expect(earliestReachable(idFrame, last - 5000 + 1, 500, 5, k)).toBeNull();
  });

  it('uses the plan bias: a positive bias delays the target', () => {
    const biased = { ...k, biasFrames: 3 };
    expect(offsetMs(R, biased)).toBeGreaterThan(offsetMs(R, k));
    expect(targetForPlay(R, idFrame, biased)).toBeGreaterThan(targetForPlay(R, idFrame, k));
  });
});

describe('next target', () => {
  it('is +3599 frames, and none past the largest play time', () => {
    expect(nextRepeat(playTimeFrames(8, 2, 27))).toBe(playTimeFrames(9, 2, 26));
    expect(nextRepeat(MAX_FRAMES - 3599)).toBe(MAX_FRAMES);
    expect(nextRepeat(MAX_FRAMES - 3598)).toBeNull();
  });
});
