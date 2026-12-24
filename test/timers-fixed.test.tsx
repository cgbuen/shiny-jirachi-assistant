// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/preact';
import type { KeyValueStore } from '../src/state/persist';
import { parseFixedFields } from '../src/state/timer';
import { Timers } from '../src/ui/timers';
import { App } from '../src/app';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.useRealTimers(); });

function memoryStore(initial?: unknown): KeyValueStore & { raw: () => string | null } {
  let v: string | null = initial === undefined ? null : JSON.stringify(initial);
  return { getItem: () => v, setItem: (_k, s) => { v = s; }, raw: () => v };
}
const field = (label: string) => screen.getByLabelText(label) as HTMLInputElement;
const type = (label: string, value: string) => fireEvent.input(field(label), { target: { value } });
const start = () => screen.getByText('Start') as HTMLButtonElement;
const OFFSETS = 'Offset(s), ms, separated by /';

describe('manual Fixed Offset timer', () => {
  it('starts with the defaults 5000 / 500 / 5, and Start is enabled', () => {
    render(<Timers store={memoryStore()} reducedMotion={false} />);
    expect(field(OFFSETS).value).toBe('5000');
    expect(field('Interval (ms)').value).toBe('500');
    expect(field('Beeps').value).toBe('5');
    expect(start().disabled).toBe(false);
  });

  it('accepts 567928/73886/249918 at 500ms and 5 beeps', () => {
    render(<Timers store={memoryStore()} reducedMotion={false} />);
    type(OFFSETS, '567928/73886/249918');
    expect(start().disabled).toBe(false);
    expect(document.querySelector('.err')).toBeNull();
  });

  it('says what is wrong once, below the row, and marks the fields that are wrong', () => {
    render(<Timers store={memoryStore()} reducedMotion={false} />);
    const alertText = () => document.getElementById('fixed-row-err')?.textContent ?? null;
    type(OFFSETS, '1999'); // below 500 * 4
    expect(field(OFFSETS).getAttribute('aria-invalid')).toBe('true');
    expect(field(OFFSETS).getAttribute('aria-describedby')).toBe('fixed-row-err');
    expect(alertText()).toContain('2,000');
    expect(start().disabled).toBe(true);
    type(OFFSETS, '5000');
    type('Interval (ms)', 'abc');
    expect(alertText()).toContain('whole number');
    type('Beeps', '99999999999');
    expect(document.querySelectorAll('#fixed-row-err > span')).toHaveLength(2); // one line per problem, one element
    expect(field(OFFSETS).getAttribute('aria-invalid')).toBeNull();
    type(OFFSETS, '33553920');
    type('Interval (ms)', '500');
    type('Beeps', '5');
    expect(alertText()).toContain('33,553,920');
    type(OFFSETS, '5000//6000');
    expect(alertText()).toContain('empty');
    expect(start().disabled).toBe(true);
  });

  it('keeps the fixed fields across a reload, including an invalid entry', () => {
    const store = memoryStore();
    const first = render(<Timers store={store} reducedMotion={false} />);
    type(OFFSETS, '8000/x');
    type('Interval (ms)', '250');
    first.unmount();
    render(<Timers store={store} reducedMotion={false} />);
    expect(field(OFFSETS).value).toBe('8000/x');
    expect(field('Interval (ms)').value).toBe('250');
  });

  it('has no Save or Load buttons', () => {
    render(<Timers store={memoryStore()} reducedMotion={false} />);
    expect(screen.queryByText(/^(save|load)/i)).toBeNull();
  });

  it('asks for confirmation below 334ms before Start works', () => {
    render(<Timers store={memoryStore()} reducedMotion={false} />);
    type('Interval (ms)', '300');
    type(OFFSETS, '5000');
    expect(start().disabled).toBe(true);
    fireEvent.click(screen.getByLabelText('I understand, flash anyway'));
    expect(start().disabled).toBe(false);
  });

  it('asks for confirmation when two offsets put cues closer than 334ms, even with a slow interval', () => {
    render(<Timers store={memoryStore()} reducedMotion={false} />);
    type('Interval (ms)', '500');
    type('Beeps', '1');
    type(OFFSETS, '10000/10200');
    expect(start().disabled).toBe(true);
    fireEvent.click(screen.getByLabelText('I understand, flash anyway'));
    expect(start().disabled).toBe(false);
  });

  it('needs none when the offsets are 334ms apart or more, or the same', () => {
    render(<Timers store={memoryStore()} reducedMotion={false} />);
    type('Beeps', '1');
    type(OFFSETS, '10000/10334');
    expect(start().disabled).toBe(false);
    type(OFFSETS, '10000/10333');
    expect(start().disabled).toBe(true);
    type(OFFSETS, '10000/10000');
    expect(start().disabled).toBe(false);
  });

  it('asks again after any field changes', () => {
    render(<Timers store={memoryStore()} reducedMotion={false} />);
    type('Interval (ms)', '300');
    fireEvent.click(screen.getByLabelText('I understand, flash anyway'));
    expect(start().disabled).toBe(false);
    type('Interval (ms)', '200');
    expect(start().disabled).toBe(true);
  });

  it('needs no confirmation under reduced motion', () => {
    render(<Timers store={memoryStore()} reducedMotion />);
    type('Interval (ms)', '300');
    expect(start().disabled).toBe(false);
  });

  it('points to Settings for the cue sound and flash, and has no cue controls of its own', () => {
    render(<Timers store={memoryStore()} reducedMotion={false} />);
    expect(screen.queryByLabelText(/No flashing/)).toBeNull();
    expect(screen.queryByText('Start cue test')).toBeNull();
    expect(document.body.textContent).toContain('set in Settings');
  });

  it('parses damaged saved fields back to the defaults', () => {
    expect(parseFixedFields(null)).toEqual({ offsets: '5000', interval: '500', beeps: '5' });
    expect(parseFixedFields({ offsets: 5, interval: 'x'.repeat(500), beeps: '3' })).toEqual({ offsets: '5000', interval: '500', beeps: '3' });
  });
});

describe('running the timer', () => {
  function fakeClock() {
    let cb: ((t: number) => void) | null = null;
    let now = 0;
    vi.stubGlobal('requestAnimationFrame', (f: (t: number) => void) => { cb = f; return 1; });
    vi.stubGlobal('cancelAnimationFrame', () => { cb = null; });
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    return (t: number) => { now = t; act(() => { const f = cb; cb = null; f?.(t); }); };
  }

  it('counts down in seconds with 3 decimals, ends after the last offset and keeps no state', () => {
    const frame = fakeClock();
    render(<Timers store={memoryStore()} reducedMotion={false} />);
    type(OFFSETS, '3000');
    type('Beeps', '3');
    type('Interval (ms)', '500');
    fireEvent.click(start());
    const panel = () => document.querySelector('.cue-panel') as HTMLElement;
    expect(panel().hidden).toBe(false);
    expect(screen.getByTestId('countdown').textContent).toBe('3.000');
    frame(0);
    frame(1250);
    expect(screen.getByTestId('countdown').textContent).toBe('1.750');
    frame(3000);
    expect(screen.getByTestId('countdown').textContent).toBe('0.000');
    expect(panel().className).toContain('final');
    frame(3600);
    expect(panel().hidden).toBe(false);
    frame(3000 + 600 + 120);
    expect(panel().hidden).toBe(true);
    expect(start().disabled).toBe(false);
  });

  it('flashes on the cues (3 beeps at 500ms before 3000ms: 2000, 2500, 3000) and Stop ends the run', () => {
    const frame = fakeClock();
    render(<Timers store={memoryStore()} reducedMotion={false} />);
    type('Beeps', '3');
    type(OFFSETS, '3000');
    fireEvent.click(start());
    const panel = () => document.querySelector('.cue-panel') as HTMLElement;
    frame(0);
    expect(panel().className).toBe('cue-panel');
    frame(2000);
    expect(panel().className).toBe('cue-panel cue');
    frame(2500);
    expect(panel().className).toBe('cue-panel cue');
    frame(3000);
    expect(panel().className).toBe('cue-panel final');
    fireEvent.click(screen.getByText('Stop'));
    expect(panel().hidden).toBe(true);
  });

  it('locks the fields while running', () => {
    fakeClock();
    render(<Timers store={memoryStore()} reducedMotion={false} />);
    fireEvent.click(start());
    expect(field(OFFSETS).disabled).toBe(true);
    expect(field('Beeps').disabled).toBe(true);
  });

  it('nothing starts by itself', () => {
    const frame = fakeClock();
    render(<Timers store={memoryStore()} reducedMotion={false} />);
    frame(100);
    expect((document.querySelector('.cue-panel') as HTMLElement).hidden).toBe(true);
  });

  it('warns when the tab was hidden during a run', () => {
    fakeClock();
    render(<Timers store={memoryStore()} reducedMotion={false} />);
    fireEvent.click(start());
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    expect(screen.getByText(/hidden during the run/)).toBeTruthy();
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
  });
});

describe('in the app', () => {
  it('the Timers tab shows the manual timer and no Practice view', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('tab', { name: 'Timers' }));
    expect(screen.getByText('Manual timer (Fixed Offset)', { selector: 'h3' })).toBeTruthy();
    expect(screen.queryByLabelText('Practice')).toBeNull();
  });
});
