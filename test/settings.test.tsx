// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import { App } from '../src/app';
import { DEFAULT_PLAN } from '../src/core/flowplan';
import { playTimeFrames } from '../src/core/checksum';
import { DEFAULT_TECHNIQUE } from '../src/core/planner';
import { targetForPlay } from '../src/core/scheduler';
import { STORAGE_KEY, type KeyValueStore } from '../src/state/persist';
import { fixedPlanRunner } from './support/fixed-plan';

afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

const memoryStore = (): KeyValueStore & { dump(): Record<string, unknown> } => {
  let v: string | null = null;
  return { getItem: () => v, setItem: (_k, s) => { v = s; }, dump: () => (v === null ? {} : JSON.parse(v)) };
};
const panel = (id: string) => within(document.getElementById(`panel-${id}`)!);
const goto = (name: string) => fireEvent.click(screen.getByRole('tab', { name }));
const type = (scope: ReturnType<typeof panel>, label: string, v: string) => fireEvent.input(scope.getByLabelText(label), { target: { value: v } });
const mount = (store: KeyValueStore, extra: object = {}) => render(<App store={store} reducedMotion={false} {...extra} />);

describe('bias help', () => {
  it('the Bias field has a tip saying which way to change it', () => {
    mount(memoryStore());
    goto('Settings');
    const tip = panel('settings').getAllByRole('note').find((n) => /raise it by the miss/.test(n.getAttribute('aria-label') ?? ''));
    expect(tip).toBeDefined();
  });
});

describe('bias for each cue type', () => {
  it('an older save with one bias becomes the Visual bias, and the other types start at 0', () => {
    const store = memoryStore();
    store.setItem(STORAGE_KEY, JSON.stringify({ constants: { ...DEFAULT_PLAN, biasFrames: -4 } }));
    mount(store);
    goto('Settings');
    const s = panel('settings');
    expect((s.getByLabelText('Bias (frames)') as HTMLInputElement).value).toBe('-4');
    expect(store.dump().biasByMode).toEqual({ visual: -4, audio: 0, both: 0 });
    expect(store.dump().constants).not.toHaveProperty('biasFrames'); // the old single bias is not written back
    fireEvent.click(s.getByLabelText('Audio'));
    expect((s.getByLabelText('Bias (frames)') as HTMLInputElement).value).toBe('0');
    expect(s.getByText(/the bias for Audio cues/)).toBeTruthy();
  });
  it('typing a bias sets it for the current cue type only, and Reset clears every type', () => {
    const store = memoryStore();
    mount(store);
    goto('Settings');
    const s = panel('settings');
    fireEvent.click(s.getByLabelText('Both'));
    type(s, 'Bias (frames)', '2.5');
    expect(store.dump().biasByMode).toEqual({ visual: 0, audio: 0, both: 2.5 });
    fireEvent.blur(s.getByLabelText('Bias (frames)'));
    fireEvent.click(s.getByLabelText('Visual'));
    expect((s.getByLabelText('Bias (frames)') as HTMLInputElement).value).toBe('0');
    fireEvent.click(s.getByRole('button', { name: 'Reset to defaults…' }));
    fireEvent.click(s.getByRole('button', { name: 'Yes, reset them' }));
    expect(store.dump().biasByMode).toEqual({ visual: 0, audio: 0, both: 0 });
  });
});

describe('Settings tab', () => {
  it('shows the defaults and the Settings tab is no longer a placeholder', () => {
    mount(memoryStore());
    goto('Settings');
    const s = panel('settings');
    expect((s.getByLabelText('FPS') as HTMLInputElement).value).toBe(String(DEFAULT_PLAN.fps));
    expect((s.getByLabelText('Extra delay (ms)') as HTMLInputElement).value).toBe('9726');
    expect(s.getByLabelText('Minimum encounter coverage (of 8)').textContent).toBe(String(DEFAULT_TECHNIQUE.minCoverage));
    expect(s.queryByText('Baseline options')).toBeNull();
    expect(s.queryByText(/arrive in Task/)).toBeNull();
  });

  it('constants persist across a reload and change Frame and Offset in the Calculator at once', () => {
    const store = memoryStore();
    const a = mount(store);
    const offset = () => Number(panel('calculator').getByLabelText('Offset').textContent);
    const before = offset();
    goto('Settings');
    type(panel('settings'), 'Extra delay (ms)', '9826');
    goto('Calculator');
    expect(offset()).toBe(before + 100);
    expect(store.dump().constants).toMatchObject({ extraDelayMs: 9826, fps: 59.7275 });
    a.unmount();
    mount(store);
    goto('Settings');
    expect((panel('settings').getByLabelText('Extra delay (ms)') as HTMLInputElement).value).toBe('9826');
    goto('Calculator');
    expect(offset()).toBe(before + 100);
  });

  it('FPS is a plain positive number: a bad value is flagged and not used', () => {
    const store = memoryStore();
    mount(store);
    goto('Settings');
    const s = panel('settings');
    type(s, 'FPS', '60');
    expect(store.dump().constants).toMatchObject({ fps: 60 });
    for (const bad of ['0', '-5', 'abc', '']) {
      type(s, 'FPS', bad);
      expect(s.getByRole('alert').textContent).toContain('Enter a number');
      expect(s.getByRole('alert').className).toContain('err'); // the same error line as every other field
      expect((store.dump().constants as { fps: number }).fps).toBe(60);
    }
    type(s, 'FPS', '59.8');
    expect(s.queryByRole('alert')).toBeNull();
    expect((store.dump().constants as { fps: number }).fps).toBe(59.8);
  });

  it('technique defaults persist, and the planner uses them (window and minimum coverage reach the Target list)', async () => {
    const store = memoryStore();
    const fixed = fixedPlanRunner([playTimeFrames(8, 2, 27)]);
    mount(store, { planRunner: fixed.runner });
    goto('Settings');
    const s = panel('settings');
    // Minimum coverage 1 and the window 8 to 8: the planner is given exactly these.
    for (let i = 1; i < DEFAULT_TECHNIQUE.minCoverage; i++) fireEvent.click(s.getByLabelText('Decrease Minimum encounter coverage (of 8)'));
    type(s, 'Window from (min)', '8');
    type(s, 'Window to (min)', '8');
    expect(store.dump().technique).toMatchObject({ minCoverage: 1, windowMinutes: [8, 8] });
    goto('Run');
    const run = panel('run');
    for (const ch of Array.from('ＺＺＺＧＧ')) fireEvent.click(run.getByLabelText(ch));
    fireEvent.click(run.getByLabelText('Mudkip'));
    fireEvent.click(run.getByText('Continue to Start →'));
    fireEvent.click(run.getByRole('button', { name: 'Start' }));
    type(run, 'TID (read from the game)', '17070');
    type(run, 'SID (optional)', '2128');
    fireEvent.click(run.getByText(/^Use frame 4500/));
    await waitFor(() => expect(document.querySelectorAll('[data-testid=targets] tbody tr').length).toBeGreaterThan(0), { timeout: 20_000 });
    const rows = [...document.querySelectorAll('[data-testid=targets] tbody tr')].map((tr) => tr.children[0]!.textContent!);
    expect(rows).toContain('08m 02s 27F');
    expect(rows.every((r) => r.startsWith('08m'))).toBe(true);
    expect(screen.getByTestId('path-banner').textContent).toContain('Window 8–8min');
    expect(fixed.jobs.at(-1)).toMatchObject({ lo: 8 * 3600, hi: 8 * 3600 + 3599 });
    expect(fixed.jobs.at(-1)).not.toHaveProperty('technique');
  });

  it('edits made back to back, before the page redraws, all stay', () => {
    const store = memoryStore();
    mount(store);
    goto('Settings');
    const s = panel('settings');
    // Raw clicks, no redraw in between (a script, autofill or very fast input can do this).
    (s.getByLabelText('Decrease Minimum encounter coverage (of 8)') as HTMLButtonElement).click();
    const from = s.getByLabelText('Window from (min)') as HTMLInputElement;
    from.value = '3';
    from.dispatchEvent(new Event('input', { bubbles: true }));
    const to = s.getByLabelText('Window to (min)') as HTMLInputElement;
    to.value = '20';
    to.dispatchEvent(new Event('input', { bubbles: true }));
    return Promise.resolve().then(() => new Promise((r) => setTimeout(r, 50))).then(() => {
      expect(store.dump().technique).toMatchObject({ minCoverage: DEFAULT_TECHNIQUE.minCoverage - 1, windowMinutes: [3, 20] });
    });
  });

  it('the window keeps from at or below to', () => {
    const store = memoryStore();
    mount(store);
    goto('Settings');
    const s = panel('settings');
    type(s, 'Window from (min)', '30');
    expect(store.dump().technique).toMatchObject({ windowMinutes: [30, 30] });
    type(s, 'Window to (min)', '12');
    expect(store.dump().technique).toMatchObject({ windowMinutes: [12, 12] });
  });

  it('a fast Run interval warns, and keeps the Run on the sweep bar until you agree', () => {
    const store = memoryStore();
    mount(store);
    goto('Settings');
    const s = panel('settings');
    expect(s.queryByText(/I understand/)).toBeNull();
    type(s, 'Run interval (ms)', '250');
    expect(store.dump().runCues).toMatchObject({ interval: 250, beeps: 5, fastOk: false });
    expect(s.getByRole('alert').textContent).toContain('more than three times a second');
    fireEvent.click(s.getByLabelText(/I understand/));
    expect(store.dump().runCues).toMatchObject({ fastOk: true });
    type(s, 'Run interval (ms)', '200'); // a new interval needs a new yes
    expect(store.dump().runCues).toMatchObject({ interval: 200, fastOk: false });
  });

  it('Reset asks first, then restores the constants, technique and Run cues but not the cue appearance', () => {
    const store = memoryStore();
    mount(store);
    goto('Settings');
    const s = panel('settings');
    type(s, 'Extra delay (ms)', '1000');
    type(s, 'Run beeps', '3');
    type(s, 'Cue flash length (ms)', '300');
    fireEvent.click(s.getByLabelText('Decrease Minimum encounter coverage (of 8)'));
    fireEvent.click(s.getByRole('button', { name: /Reset to defaults/ }));
    expect((store.dump().constants as { extraDelayMs: number }).extraDelayMs).toBe(1000); // not yet
    fireEvent.click(s.getByRole('button', { name: 'Yes, reset them' }));
    expect(store.dump().constants).toMatchObject({ extraDelayMs: 9726 });
    expect(store.dump().runCues).toMatchObject({ beeps: 5 });
    expect(store.dump().technique).toMatchObject({ minCoverage: DEFAULT_TECHNIQUE.minCoverage });
    expect(store.dump().cues).toMatchObject({ flashMs: 300 });
  });

  it('unreadable saved settings fall back to the defaults and the page still loads', () => {
    const store = memoryStore();
    store.setItem(STORAGE_KEY, JSON.stringify({ constants: { fps: -1, extraDelayMs: 'x' }, technique: 7, runCues: { interval: 'fast' } }));
    mount(store);
    goto('Settings');
    const s = panel('settings');
    expect((s.getByLabelText('FPS') as HTMLInputElement).value).toBe(String(DEFAULT_PLAN.fps));
    expect((s.getByLabelText('Run interval (ms)') as HTMLInputElement).value).toBe('500');
  });
});

describe('Settings reach the Run', () => {
  let clock = 1000;
  beforeEach(() => { clock = 1000; vi.spyOn(performance, 'now').mockImplementation(() => clock); });

  it('the constants and the Run cue group drive Arm and the armed view', async () => {
    let frameCb: ((t: number) => void) | null = null;
    vi.stubGlobal('requestAnimationFrame', (f: (t: number) => void) => { frameCb = f; return 1; });
    vi.stubGlobal('cancelAnimationFrame', () => { frameCb = null; });
    const store = memoryStore();
    mount(store, { planRunner: fixedPlanRunner([playTimeFrames(8, 2, 27)]).runner });
    goto('Settings');
    const s = panel('settings');
    // 8 minutes (so 08m 02s 27F is listed), ID frame adjustment -86, 6 beeps 2s apart (a 10s span).
    for (let i = 1; i < DEFAULT_TECHNIQUE.minCoverage; i++) fireEvent.click(s.getByLabelText('Decrease Minimum encounter coverage (of 8)'));
    type(s, 'Window from (min)', '8');
    type(s, 'Window to (min)', '8');
    type(s, 'ID frame adjustment', '-86');
    type(s, 'Run interval (ms)', '2000');
    type(s, 'Run beeps', '6');
    goto('Run');
    const run = panel('run');
    for (const ch of Array.from('ＺＺＺＧＧ')) fireEvent.click(run.getByLabelText(ch));
    fireEvent.click(run.getByLabelText('Mudkip'));
    fireEvent.click(run.getByText('Continue to Start →'));
    fireEvent.click(run.getByRole('button', { name: 'Start' }));
    type(run, 'TID (read from the game)', '17070');
    type(run, 'SID (optional)', '2128');
    fireEvent.click(run.getByText(/^Use frame 4500/));
    await waitFor(() => expect(document.querySelectorAll('[data-testid=targets] tbody tr').length).toBeGreaterThan(0), { timeout: 20_000 });
    fireEvent.click([...document.querySelectorAll('[data-testid=targets] tbody tr')].find((tr) => tr.children[0]!.textContent === '08m 02s 27F')!);
    fireEvent.click(within(document.querySelector('[data-testid=targets] tr.sel') as HTMLElement).getByText('Use'));
    expect(run.getByLabelText('Frame').textContent).toBe('4414'); // 4500 - 86

    const T = targetForPlay(playTimeFrames(8, 2, 27), 4500, { ...DEFAULT_PLAN, idFrameAdjustment: -86 });
    const arm = () => run.getByRole('button', { name: 'Arm' }) as HTMLButtonElement;
    clock = 1000 + T - 11_000; // 11s ahead: enough for the default 5 beeps, not for a 10s span plus 3s
    await waitFor(() => expect(arm().disabled).toBe(true), { timeout: 5000 });
    expect(run.getByText(/Too close to arm/).textContent).toMatch(/2\.0s short of the 13/);
    clock = 1000 + T - 15_000;
    await waitFor(() => expect(arm().disabled).toBe(false), { timeout: 5000 });
    fireEvent.click(arm());
    expect(document.querySelector('[data-testid=armed]')).toBeTruthy();
    expect(document.querySelector('[data-testid=nudge-panel]')).toBeTruthy(); // 15s left, outside the span plus 1s
    clock = 1000 + T - 8000; // inside the 10s span plus 1s, so the panel shrinks to one line
    act(() => { const f = frameCb; frameCb = null; f?.(clock); });
    await waitFor(() => expect(screen.getByTestId('nudge-line')).toBeTruthy());
    expect(document.querySelector('[data-testid=nudge-panel]')).toBeNull();
    expect(run.queryByRole('button', { name: 'Undo' })).toBeNull(); // nothing to change once the span is near
  });
});
