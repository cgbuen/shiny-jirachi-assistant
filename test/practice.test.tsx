// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/preact';
import { App } from '../src/app';
import type { KeyValueStore } from '../src/state/persist';

let clock = 0;
beforeEach(() => {
  clock = 1000;
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  vi.spyOn(performance, 'now').mockImplementation(() => clock);
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('cancelAnimationFrame', () => {});
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

const memoryStore = (): KeyValueStore & { dump(): Record<string, unknown> } => {
  let v: string | null = null;
  return { getItem: () => v, setItem: (_k, s) => { v = s; }, dump: () => (v === null ? {} : JSON.parse(v)) };
};
const panel = (id: string) => within(document.getElementById(`panel-${id}`)!);
const goto = (name: string) => fireEvent.click(screen.getByRole('tab', { name }));
const spacePress = (timeStamp: number, repeat = false) => {
  const e = new KeyboardEvent('keydown', { key: ' ', code: 'Space', repeat, cancelable: true });
  Object.defineProperty(e, 'timeStamp', { value: timeStamp });
  act(() => { window.dispatchEvent(e); });
  return e;
};
/** The final cue of the running timer is at start + 5000 (the default 5 beeps 500ms apart fit in 5s). */
const advance = (ms: number) => act(() => { clock += ms; vi.advanceTimersByTime(ms); });

async function openPractice() {
  const store = memoryStore();
  render(<App store={store} reducedMotion={false} />);
  goto('Timers');
  fireEvent.click(panel('timers').getByLabelText('Practice'));
  return store;
}

describe('Practice', () => {
  it('runs rounds, records each first press against the final cue, and reports the mean and deviation', async () => {
    await openPractice();
    const t = panel('timers');
    fireEvent.input(t.getByLabelText('Presses'), { target: { value: '3' } });
    fireEvent.click(t.getByRole('button', { name: 'Start practice' }));
    expect(screen.getByTestId('practice-progress').textContent).toContain('Press 1 of 3');
    // Round 1 starts at clock 1000, final cue at 6000. Press 30ms late, then a repeat and a second press that do not count.
    spacePress(6030);
    spacePress(6040, true);
    spacePress(6100);
    advance(6000); // round ends at start + 5000 + 1000
    advance(800); // gap, round 2 starts at clock 7800, final cue 12800
    spacePress(12800 - 10);
    advance(6000); advance(800); // round 3 starts at 14600, final 19600
    spacePress(19600 + 40);
    advance(6000);
    expect(screen.getByTestId('practice-progress').textContent).toBe('Done');
    // errors: +30, -10, +40 -> mean 20, sample SD sqrt(((10)^2 + (30)^2 + (20)^2) / 2) = sqrt(700)
    expect(screen.getByTestId('presses').textContent).toBe('+30.0, -10.0, +40.0ms');
    expect(screen.getByTestId('mean').textContent).toBe('+20.0ms');
    expect(screen.getByTestId('sd').textContent).toBe('26.5ms');
    expect(screen.getByTestId('bias').textContent).toBe('-20.0ms = -1.19 frames');
  });

  it('a round with no press is counted and does not count as a press', () => {
    return openPractice().then(() => {
      const t = panel('timers');
      fireEvent.input(t.getByLabelText('Presses'), { target: { value: '3' } });
      fireEvent.click(t.getByRole('button', { name: 'Start practice' }));
      advance(6000);
      expect(screen.getByTestId('practice-progress').textContent).toContain('1 round with no press');
      expect(screen.queryByTestId('practice-stats')).toBeNull();
    });
  });

  it('Space is taken while practicing and presses before the timer starts are ignored', async () => {
    await openPractice();
    const before = spacePress(900);
    expect(before.defaultPrevented).toBe(false); // not running: Space keeps its normal job
    fireEvent.click(panel('timers').getByRole('button', { name: 'Start practice' }));
    expect(spacePress(500).defaultPrevented).toBe(true); // a stamp from before the round started is not a press
    advance(6000);
    expect(screen.getByTestId('practice-progress').textContent).toContain('1 round with no press');
  });

  it('Apply bias stores the frames, moves the Calculator Offset by the expected ms, and Reset puts it back', async () => {
    const store = await openPractice();
    const offset = () => Number(panel('calculator').getByLabelText('Offset').textContent);
    goto('Calculator');
    const before = offset();
    goto('Timers');
    const t = panel('timers');
    fireEvent.input(t.getByLabelText('Presses'), { target: { value: '3' } });
    fireEvent.click(t.getByRole('button', { name: 'Start practice' }));
    spacePress(6000 + 100);               // 100ms late
    advance(6800);
    spacePress(12800 + 100); advance(6800);
    spacePress(19600 + 100); advance(6000);
    expect(screen.getByTestId('bias').textContent).toBe('-100.0ms = -5.97 frames');
    expect((t.getByRole('button', { name: 'Reset bias to 0' }) as HTMLButtonElement).disabled).toBe(true); // nothing to reset yet
    fireEvent.click(t.getByRole('button', { name: 'Apply bias' }));
    expect((t.getByRole('button', { name: 'Reset bias to 0' }) as HTMLButtonElement).disabled).toBe(false);
    expect(store.dump().biasByMode).toEqual({ visual: -5.97, audio: 0, both: 0 });
    expect(screen.getByTestId('bias-now').textContent).toBe('-5.97 frames');
    goto('Calculator');
    expect(before - offset()).toBeGreaterThanOrEqual(99);
    expect(before - offset()).toBeLessThanOrEqual(101);
    goto('Timers');
    fireEvent.click(t.getByRole('button', { name: 'Reset bias to 0' }));
    expect(store.dump().biasByMode).toEqual({ visual: 0, audio: 0, both: 0 });
    goto('Calculator');
    expect(offset()).toBe(before);
  });

  it('names the cue type, keeps the bias of each cue type apart and moves the Offset with the current one', async () => {
    const store = await openPractice();
    const offset = () => Number(panel('calculator').getByLabelText('Offset').textContent);
    goto('Calculator');
    const before = offset();
    goto('Timers');
    const t = panel('timers');
    expect(t.getByText(/It runs with the current cue type \(Visual\)/)).toBeTruthy();
    const setMode = (name: string) => { goto('Settings'); fireEvent.click(panel('settings').getByLabelText(name)); goto('Timers'); };
    setMode('Audio');
    expect(t.getByText(/It runs with the current cue type \(Audio\)/)).toBeTruthy();
    fireEvent.input(t.getByLabelText('Presses'), { target: { value: '3' } });
    fireEvent.click(t.getByRole('button', { name: 'Start practice' }));
    spacePress(6000 + 100); advance(6800);
    spacePress(12800 + 100); advance(6800);
    spacePress(19600 + 100); advance(6000);
    expect(t.getByText('Bias now (Audio)')).toBeTruthy();
    fireEvent.click(t.getByRole('button', { name: 'Apply bias' }));
    expect(store.dump().biasByMode).toEqual({ visual: 0, audio: -5.97, both: 0 });
    goto('Calculator');
    expect(before - offset()).toBeGreaterThanOrEqual(99); // Audio is the current cue type, so it moved
    goto('Timers');
    setMode('Visual');
    goto('Calculator');
    expect(offset()).toBe(before); // Visual still has no bias
  });

  it('Stop ends the practice and keeps what was recorded', async () => {
    await openPractice();
    const t = panel('timers');
    fireEvent.click(t.getByRole('button', { name: 'Start practice' }));
    spacePress(6000);
    fireEvent.click(t.getByRole('button', { name: 'Stop' }));
    expect(screen.getByTestId('practice-progress').textContent).toContain('Stopped');
    expect(screen.getByTestId('mean').textContent).toBe('+0.0ms'.replace('+', ''));
    expect((t.getByRole('button', { name: 'Apply bias' }) as HTMLButtonElement).disabled).toBe(false);
  });
});
