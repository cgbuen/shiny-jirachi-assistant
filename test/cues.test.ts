import { describe, expect, it } from 'vitest';
import { cuesFor, fixedCues, minCueGap } from '../src/core/scheduler';
import {
  DEFAULT_CUES, FAST_INTERVAL_MS, flashEnabled, needsConfirmation, parseCueSettings,
} from '../src/cues/gating';
import {
  DEFAULT_PERIOD_MS, dueNow, nearestFrame, scheduleCues, startCueLoop, startLoopState, step, type Fired, type FlashKind,
} from '../src/cues/raf-engine';
import { SWEEP_LEAD_MS, sweepAt } from '../src/cues/sweep';

/** A fake display: calls the frame callback at `hz` with a start phase, driven by `run(untilMs)`. */
function fakeDisplay(hz: number, phase: number) {
  const period = 1000 / hz;
  let cb: ((t: number) => void) | null = null;
  let t = phase;
  return {
    period,
    raf: (f: (t: number) => void) => { cb = f; return 1; },
    caf: () => { cb = null; },
    run(untilMs: number) { while (cb && t <= untilMs) { const f = cb; cb = null; f(t); t += period; } },
  };
}

describe('nearest frame selection', () => {
  for (const hz of [30, 60, 120]) {
    it(`offline choice is within half a frame at ${hz} Hz for many target phases`, () => {
      const period = 1000 / hz;
      const frames = Array.from({ length: 400 }, (_, i) => 3.7 + i * period);
      for (let k = 0; k < 500; k++) {
        const target = 50 + k * 0.7311;
        const i = nearestFrame(target, frames);
        expect(Math.abs(frames[i]! - target)).toBeLessThanOrEqual(period / 2 + 1e-9);
      }
    });

    it(`the frame loop fires every cue once, within half a frame, at ${hz} Hz`, () => {
      for (const phase of [0, 1.3, 5.1, 9.9]) {
        const d = fakeDisplay(hz, phase);
        const cues = scheduleCues(cuesFor(3000, 500, 5), 100, 0);
        const fired: Fired[] = [];
        startCueLoop({ cues, flashMs: 120, onFrame: () => {}, onFire: (f) => fired.push(f), raf: d.raf, caf: d.caf });
        d.run(5000);
        expect(fired).toHaveLength(5);
        expect(fired.map((f) => f.index)).toEqual([0, 1, 2, 3, 4]);
        expect(fired.map((f) => f.final)).toEqual([false, false, false, false, true]);
        for (const f of fired) {
          // The first cue may not have a measured period yet, but 1/60s is the right size for 60Hz and
          // the bound below uses the true period for the others.
          if (f.index > 0) expect(Math.abs(f.errorMs), `${hz} Hz phase ${phase} cue ${f.index}`).toBeLessThanOrEqual(d.period / 2 + 1e-9);
        }
      }
    });

    it(`the online choice equals the offline nearest frame at ${hz} Hz`, () => {
      const d = fakeDisplay(hz, 2.2);
      const period = d.period;
      const target = 1000.4;
      const fired: Fired[] = [];
      startCueLoop({ cues: [{ target, final: true }], flashMs: 100, onFrame: () => {}, onFire: (f) => fired.push(f), raf: d.raf, caf: d.caf });
      d.run(1500);
      const frames = Array.from({ length: 2000 }, (_, i) => 2.2 + i * period);
      expect(fired[0]!.frameTime).toBeCloseTo(frames[nearestFrame(target, frames)]!, 9);
    });
  }

  it('dueNow is true from half a period before the frame, and a tie goes to the earlier frame', () => {
    expect(dueNow(1008.4, 1000, 16.6)).toBe(false);
    expect(dueNow(1008.4, 1000, 16.9)).toBe(true);
    expect(dueNow(1008, 1000, 16)).toBe(true); // exactly half: this frame, not the next
  });
});

describe('flash and cue colors', () => {
  const cues = scheduleCues(cuesFor(1000, 500, 3), 0, 0); // 0, 500, 1000
  it('lights for flashMs, with the final cue a different kind', () => {
    let st = startLoopState();
    const kinds: Array<[number, FlashKind]> = [];
    for (let t = 0; t <= 1300; t += 10) {
      const r = step(st, cues, t, 10, 120);
      st = r.state;
      kinds.push([t, r.flash]);
    }
    const at = (t: number) => kinds.find(([x]) => x === t)![1];
    expect(at(0)).toBe('cue');
    expect(at(110)).toBe('cue');
    expect(at(120)).toBe('none');
    expect(at(490)).toBe('none');
    expect(at(500)).toBe('cue');
    expect(at(1000)).toBe('final');
    expect(at(1110)).toBe('final');
    expect(at(1120)).toBe('none');
  });

  it('flash length is configurable', () => {
    let st = startLoopState();
    st = step(st, cues, 0, 10, 40).state;
    expect(step(st, cues, 39, 10, 40).flash).toBe('cue');
    expect(step(st, cues, 40, 10, 40).flash).toBe('none');
  });

  it('a cue missed by a long gap fires once, late, with its error', () => {
    const r = step(startLoopState(), cues, 700, 16.7, 120);
    expect(r.fired.map((f) => f.index)).toEqual([0, 1]);
    expect(r.fired[1]!.errorMs).toBe(200);
    expect(r.flash).toBe('cue');
  });

  it('a final cue sharing a frame with an earlier one shows the final color', () => {
    const r = step(startLoopState(), [{ target: 0, final: false }, { target: 1, final: true }], 5, 16.7, 100);
    expect(r.flash).toBe('final');
  });
});

describe('display delay (latency offset)', () => {
  it('is signed: positive draws the flash earlier, negative later', () => {
    const base = scheduleCues(cuesFor(1000, 500, 1), 100, 0)[0]!.target;
    expect(base).toBe(1100);
    expect(scheduleCues(cuesFor(1000, 500, 1), 100, 30)[0]!.target).toBe(1070);
    expect(scheduleCues(cuesFor(1000, 500, 1), 100, -25)[0]!.target).toBe(1125);
  });

  it('fires on the frame nearest the shifted target', () => {
    const d = fakeDisplay(60, 0);
    const fired: Fired[] = [];
    startCueLoop({ cues: scheduleCues(cuesFor(1000, 500, 1), 0, 100), flashMs: 50, onFrame: () => {}, onFire: (f) => fired.push(f), raf: d.raf, caf: d.caf });
    d.run(1500);
    expect(Math.abs(fired[0]!.frameTime - 900)).toBeLessThanOrEqual(d.period / 2 + 1e-9);
  });
});

describe('loop control', () => {
  it('stop() ends the loop', () => {
    const d = fakeDisplay(60, 0);
    let frames = 0;
    const loop = startCueLoop({ cues: [], flashMs: 100, onFrame: () => { frames++; }, raf: d.raf, caf: d.caf });
    d.run(100);
    const n = frames;
    loop.stop();
    d.run(500);
    expect(frames).toBe(n);
  });

  it('measures the display period as a median, ignoring one dropped frame', () => {
    let cb: ((t: number) => void) | null = null;
    const loop = startCueLoop({ cues: [], flashMs: 100, onFrame: () => {}, raf: (f) => { cb = f; return 1; }, caf: () => {} });
    expect(loop.period()).toBe(DEFAULT_PERIOD_MS);
    let t = 0;
    for (let i = 0; i < 30; i++) { cb!(t); t += i === 15 ? 100 : 1000 / 120; }
    expect(loop.period()).toBeCloseTo(1000 / 120, 6);
  });
});

describe('photosensitivity gating', () => {
  const s = DEFAULT_CUES;
  it('defaults: 120ms flash, no delay, follow the system setting', () => {
    expect(s).toMatchObject({ flashMs: 120, latencyMs: 0, noFlash: null });
  });

  it('an interval below 334ms (more than three flashes a second) needs confirmation, 334 does not', () => {
    expect(FAST_INTERVAL_MS).toBe(334);
    expect(needsConfirmation(333, 5, s, false)).toBe(true);
    expect(needsConfirmation(334, 5, s, false)).toBe(false);
    expect(needsConfirmation(0, 5, s, false)).toBe(true);
  });

  it('is not needed for one beep, or when flashing is off', () => {
    expect(needsConfirmation(100, 1, s, false)).toBe(false);
    expect(needsConfirmation(100, 5, { ...s, noFlash: true }, false)).toBe(false);
  });

  it('reduced motion turns flashing off unless the user turned it on', () => {
    expect(flashEnabled(s, true)).toBe(false);
    expect(flashEnabled(s, false)).toBe(true);
    expect(flashEnabled({ ...s, noFlash: false }, true)).toBe(true);
    expect(flashEnabled({ ...s, noFlash: true }, false)).toBe(false);
    expect(needsConfirmation(100, 5, s, true)).toBe(false);
    expect(needsConfirmation(100, 5, { ...s, noFlash: false }, true)).toBe(true);
  });

  it('reads saved settings field by field and clamps', () => {
    expect(parseCueSettings(undefined)).toEqual(DEFAULT_CUES);
    expect(parseCueSettings({ flashMs: 5, latencyMs: 99999, noFlash: true })).toMatchObject({ flashMs: 20, latencyMs: 1000, noFlash: true });
    expect(parseCueSettings({ flashMs: 'x', latencyMs: -40.4, noFlash: 'yes' })).toMatchObject({ flashMs: 120, latencyMs: -40, noFlash: null });
    expect(parseCueSettings({ flashMs: NaN })).toEqual(DEFAULT_CUES);
  });
});

describe('sweep bar geometry', () => {
  const cues = cuesFor(10_000, 500, 5); // 8000..10000
  it('has a tick per beep and the final cue at the right end', () => {
    const sw = sweepAt(cues, 0, 2000)!;
    expect(sw.ticks).toHaveLength(5);
    expect(sw.ticks[4]).toBe(1);
    const width = 2000 + SWEEP_LEAD_MS;
    expect(sw.ticks[0]).toBeCloseTo(SWEEP_LEAD_MS / width, 9);
    expect(sw.ticks[2]).toBeCloseTo((SWEEP_LEAD_MS + 1000) / width, 9);
  });

  it('fills from empty, reaches full at the final cue, and stays full after', () => {
    expect(sweepAt(cues, 0, 2000)!.progress).toBe(0);
    expect(sweepAt(cues, 8000 - SWEEP_LEAD_MS, 2000)!.progress).toBe(0);
    expect(sweepAt(cues, 9000, 2000)!.progress).toBeCloseTo((SWEEP_LEAD_MS + 1000) / 3000, 9);
    expect(sweepAt(cues, 10_000, 2000)!.progress).toBe(1);
    expect(sweepAt(cues, 20_000, 2000)!.progress).toBe(1);
    expect(sweepAt(cues, 9000, 2000)!.toFinal).toBe(1000);
  });

  it('moves to the next group once the previous final cue has passed', () => {
    const two = [...cuesFor(5000, 500, 3), ...cuesFor(9000, 500, 3)];
    expect(sweepAt(two, 4000, 1000)!.toFinal).toBe(1000);
    expect(sweepAt(two, 5001, 1000)!.toFinal).toBe(3999);
    expect(sweepAt(two, 5001, 1000)!.ticks).toHaveLength(3);
  });

  it('a single beep has span 0 and still shows a bar', () => {
    const sw = sweepAt(cuesFor(4000, 500, 1), 3500, 0)!;
    expect(sw.ticks).toEqual([1]);
    expect(sw.progress).toBeCloseTo(0.5, 9);
  });

  it('is null with no cues', () => {
    expect(sweepAt([], 0, 0)).toBeNull();
  });
});

describe('minCueGap (the flash rate of a whole Fixed timer)', () => {
  it('is the interval for one group, and infinity for a single cue', () => {
    expect(minCueGap(cuesFor(5000, 500, 5))).toBe(500);
    expect(minCueGap(cuesFor(5000, 500, 1))).toBe(Infinity);
  });
  it('sees two groups that overlap, and counts cues at the same time as one flash', () => {
    expect(minCueGap(fixedCues({ offsets: [10000, 10200], interval: 500, beeps: 1 }))).toBe(200);
    expect(minCueGap(fixedCues({ offsets: [10000, 10000], interval: 500, beeps: 1 }))).toBe(Infinity);
    expect(minCueGap(fixedCues({ offsets: [10000, 10500], interval: 500, beeps: 5 }))).toBe(500); // the two groups interleave on the same grid
  });
});
