// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { cuesFor } from '../src/core/scheduler';
import { DEFAULT_CUES } from '../src/cues/gating';
import { CueRunner } from '../src/cues/render';
import type { KeyValueStore } from '../src/state/persist';
import { Settings } from '../src/ui/settings';
import { useCueSettings } from '../src/ui/use-cue-settings';
import { useSettings } from '../src/ui/use-settings';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

function memoryStore(initial?: unknown): KeyValueStore & { raw: () => string | null } {
  let v: string | null = initial === undefined ? null : JSON.stringify(initial);
  return { getItem: () => v, setItem: (_k, s) => { v = s; }, raw: () => v };
}
const type = (label: RegExp | string, value: string) => fireEvent.input(screen.getByLabelText(label), { target: { value } });

/** The Settings tab, where the cue controls and the cue test now live. */
function CueTestHarness(props: { store: KeyValueStore; reducedMotion: boolean }) {
  const settings = useSettings(props.store);
  const cue = useCueSettings(props.store);
  return <Settings settings={settings} cue={cue} reducedMotion={props.reducedMotion} />;
}

describe('Cue test in Settings', () => {
  it('starts without a warning at 500ms', () => {
    render(<CueTestHarness store={memoryStore()} reducedMotion={false} />);
    expect(screen.queryByRole('alert')).toBeNull();
    expect((screen.getByText('Start cue test') as HTMLButtonElement).disabled).toBe(false);
  });

  it('tests the Run\'s interval and beeps, and says so', () => {
    render(<CueTestHarness store={memoryStore()} reducedMotion={false} />);
    const text = () => screen.getByTestId('cue-test').textContent!;
    expect(text()).toContain('Runs one group of 8 cues 500ms apart');
    type('Run interval (ms)', '250');
    type('Run beeps', '3');
    expect(text()).toContain('Runs one group of 3 cues 250ms apart');
    expect(screen.queryByLabelText('Test interval (ms)')).toBeNull(); // no separate test fields
    expect(screen.queryByLabelText('Test beeps')).toBeNull();
  });

  it('warns below 334ms and keeps Start disabled until confirmed', () => {
    render(<CueTestHarness store={memoryStore()} reducedMotion={false} />);
    type('Run interval (ms)', '333');
    expect(screen.getByRole('alert').textContent).toContain('334');
    expect((screen.getByText('Start cue test') as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByTestId('cue-test').textContent).toContain('Tick "I understand, flash anyway" above');
    fireEvent.click(screen.getByLabelText('I understand, flash anyway'));
    expect((screen.getByText('Start cue test') as HTMLButtonElement).disabled).toBe(false);
    type('Run interval (ms)', '334');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('needs no confirmation when "Never flash" is ticked', () => {
    render(<CueTestHarness store={memoryStore()} reducedMotion={false} />);
    type('Run interval (ms)', '100');
    expect(screen.getByRole('alert')).toBeTruthy();
    fireEvent.click(screen.getByLabelText(/Never flash/));
    expect(screen.queryByRole('alert')).toBeNull();
    expect((screen.getByText('Start cue test') as HTMLButtonElement).disabled).toBe(false);
  });

  it('defaults to no flashing under reduced motion, and says why', () => {
    render(<CueTestHarness store={memoryStore()} reducedMotion />);
    expect((screen.getByLabelText(/Never flash/) as HTMLInputElement).checked).toBe(true);
    expect(screen.getByText(/reduce motion/)).toBeTruthy();
    type('Run interval (ms)', '100');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('turning flashing back on under reduced motion is allowed and remembered', () => {
    const store = memoryStore();
    render(<CueTestHarness store={store} reducedMotion />);
    fireEvent.click(screen.getByLabelText(/Never flash/));
    expect((screen.getByLabelText(/Never flash/) as HTMLInputElement).checked).toBe(false);
    expect(JSON.parse(store.raw()!).cues.noFlash).toBe(false);
  });

  it('saves flash length and display delay, and loads them next time', () => {
    const store = memoryStore();
    const first = render(<CueTestHarness store={store} reducedMotion={false} />);
    type('Cue flash length (ms)', '200');
    type('Cue display delay (ms)', '-35');
    expect(JSON.parse(store.raw()!).cues).toMatchObject({ flashMs: 200, latencyMs: -35 });
    first.unmount();
    render(<CueTestHarness store={store} reducedMotion={false} />);
    expect((screen.getByLabelText('Cue flash length (ms)') as HTMLInputElement).value).toBe('200');
    expect((screen.getByLabelText('Cue display delay (ms)') as HTMLInputElement).value).toBe('-35');
  });

  it('ignores damaged saved settings', () => {
    render(<CueTestHarness store={memoryStore({ cues: { flashMs: 'x', latencyMs: 1e9 } })} reducedMotion={false} />);
    expect((screen.getByLabelText('Cue flash length (ms)') as HTMLInputElement).value).toBe(String(DEFAULT_CUES.flashMs));
    expect((screen.getByLabelText('Cue display delay (ms)') as HTMLInputElement).value).toBe('1000');
  });
});

describe('CueRunner panel', () => {
  function fakeRaf() {
    let cb: ((t: number) => void) | null = null;
    vi.stubGlobal('requestAnimationFrame', (f: (t: number) => void) => { cb = f; return 1; });
    vi.stubGlobal('cancelAnimationFrame', () => { cb = null; });
    return (t: number) => act(() => { const f = cb; cb = null; f?.(t); });
  }
  const run = { startedAt: 0, cues: cuesFor(1000, 500, 3), span: 1000 };

  it('shows the sweep bar only while a run is going', () => {
    fakeRaf();
    const { container, rerender } = render(<CueRunner run={null} settings={DEFAULT_CUES} reducedMotion={false} />);
    expect((container.querySelector('.cue-panel') as HTMLElement).hidden).toBe(true);
    rerender(<CueRunner run={run} settings={DEFAULT_CUES} reducedMotion={false} />);
    expect((container.querySelector('.cue-panel') as HTMLElement).hidden).toBe(false);
    expect(container.querySelector('.sweep')).toBeTruthy();
  });

  it('flashes on a cue frame, uses another color for the final cue, and clears after the flash length', () => {
    const frame = fakeRaf();
    const { container } = render(<CueRunner run={run} settings={{ ...DEFAULT_CUES, flashMs: 100 }} reducedMotion={false} />);
    const flash = () => { const p = container.querySelector('.cue-panel')!; return p.classList.contains('cue') || p.classList.contains('final') ? p : null; };
    frame(0);   // cue at 0 (first)
    expect(flash()?.className).toBe('cue-panel cue');
    frame(50);
    expect(flash()?.className).toBe('cue-panel cue');
    frame(100);
    expect(flash()).toBeNull();
    frame(500);
    expect(flash()?.className).toBe('cue-panel cue');
    frame(1000);
    expect(flash()?.className).toBe('cue-panel final');
    frame(1100);
    expect(flash()).toBeNull();
  });

  it('draws a tick per beep, with the last one marked final', () => {
    const frame = fakeRaf();
    const { container } = render(<CueRunner run={run} settings={DEFAULT_CUES} reducedMotion={false} />);
    frame(0);
    const ticks = container.querySelectorAll('.sweep-tick');
    expect(ticks).toHaveLength(3);
    expect(ticks[2]!.className).toContain('final');
  });

  it('never flashes with "No flashing", but still shows the bar', () => {
    const frame = fakeRaf();
    const { container } = render(<CueRunner run={run} settings={{ ...DEFAULT_CUES, noFlash: true }} reducedMotion={false} />);
    frame(0); frame(500); frame(1000);
    expect(container.querySelector('.cue-panel.cue, .cue-panel.final')).toBeNull();
    expect(container.querySelectorAll('.sweep-tick')).toHaveLength(3);
  });

  it('does not flash under reduced motion by default', () => {
    const frame = fakeRaf();
    const { container } = render(<CueRunner run={run} settings={DEFAULT_CUES} reducedMotion />);
    frame(0); frame(500);
    expect(container.querySelector('.cue-panel.cue, .cue-panel.final')).toBeNull();
  });

  it('keeps its children inside the flashing panel and flashes nothing outside it', () => {
    const frame = fakeRaf();
    const { container } = render(<div id="page"><p id="outside">outside</p><CueRunner run={run} settings={DEFAULT_CUES} reducedMotion={false}><p id="inside">countdown</p></CueRunner></div>);
    frame(0);
    const panel = container.querySelector('.cue-panel')!;
    expect(panel.classList.contains('cue')).toBe(true);
    expect(panel.querySelector('#inside')).toBeTruthy();
    expect(container.querySelector('#page')!.className).toBe('');
    expect(document.body.className).toBe('');
    expect(container.querySelector('.flash')).toBeNull();
  });

  it('reports each fired cue and the display period when the run ends', () => {
    const frame = fakeRaf();
    const fired: number[] = [];
    const ends: number[] = [];
    const { rerender } = render(<CueRunner run={run} settings={DEFAULT_CUES} reducedMotion={false} onFire={(f) => fired.push(f.index)} onEnd={(p) => ends.push(p)} />);
    for (let t = 0; t <= 1000; t += 100) frame(t);
    expect(fired).toEqual([0, 1, 2]);
    rerender(<CueRunner run={null} settings={DEFAULT_CUES} reducedMotion={false} onEnd={(p) => ends.push(p)} />);
    expect(ends).toHaveLength(1);
    expect(ends[0]).toBeCloseTo(100, 6);
  });
});

describe('cue type controls', () => {
  it('Visual shows no sound controls, Audio and Both do, and Audio hides the flash controls', () => {
    render(<CueTestHarness store={memoryStore()} reducedMotion={false} />);
    fireEvent.click(screen.getByLabelText('Visual'));
    expect(screen.queryByLabelText('Sound')).toBeNull();
    expect(screen.getByLabelText('Cue flash length (ms)')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Both'));
    expect((screen.getByLabelText('Sound') as HTMLSelectElement).value).toBe('ping1');
    expect(screen.getByLabelText('Volume (0 to 100)')).toBeTruthy();
    expect(screen.getByLabelText('Audio delay (ms)')).toBeTruthy();
    expect(screen.getByLabelText('Cue flash length (ms)')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Audio'));
    expect(screen.queryByLabelText('Cue flash length (ms)')).toBeNull();
    expect(screen.queryByLabelText('Cue display delay (ms)')).toBeNull();
    expect(screen.getByLabelText('Audio delay (ms)')).toBeTruthy();
  });
  it('offers the four sounds and saves the choices', () => {
    const store = memoryStore();
    render(<CueTestHarness store={store} reducedMotion={false} />);
    fireEvent.click(screen.getByLabelText('Audio'));
    expect([...(screen.getByLabelText('Sound') as HTMLSelectElement).options].map((o) => o.value)).toEqual(['ping1', 'ping2', 'click1', 'clack']);
    fireEvent.change(screen.getByLabelText('Sound'), { target: { value: 'clack' } });
    type('Volume (0 to 100)', '40');
    type('Audio delay (ms)', '80');
    expect(JSON.parse(store.raw()!).cues).toMatchObject({ mode: 'audio', sound: 'clack', volume: 40, audioLatencyMs: 80 });
  });
  it('the cue type has a tooltip that names the Both and Bluetooth risks', () => {
    render(<CueTestHarness store={memoryStore()} reducedMotion={false} />);
    // The tip sits in the legend, beside the "Cue type" label, so it lines up with the label and not with the whole control.
    const tip = screen.getByText('Cue type').closest('legend')!.querySelector('[role=note]')!;
    expect(tip.getAttribute('aria-label') ?? tip.textContent).toMatch(/Both/);
    expect(document.body.innerHTML).toMatch(/Bluetooth/);
  });
  it('puts the interval, beeps and cue type on one row', () => {
    render(<CueTestHarness store={memoryStore()} reducedMotion={false} />);
    const row = screen.getByLabelText('Run interval (ms)').closest('.row')!;
    expect(row.contains(screen.getByLabelText('Run beeps'))).toBe(true);
    expect(row.contains(screen.getByLabelText('Both'))).toBe(true);
  });
  it('puts the play buttons on the sound row, and the delay notes in tooltips', () => {
    render(<CueTestHarness store={memoryStore()} reducedMotion={false} />);
    fireEvent.click(screen.getByLabelText('Both'));
    const row = screen.getByLabelText('Sound').closest('.row')!;
    expect(row.contains(screen.getByRole('button', { name: 'Play sound' }))).toBe(true);
    expect(row.contains(screen.getByRole('button', { name: 'Play final cue' }))).toBe(true);
    expect(row.contains(screen.getByLabelText('Audio delay (ms)'))).toBe(true);
    expect(document.body.textContent).not.toMatch(/Display delay: how late/);
    expect(document.body.textContent).not.toMatch(/Audio delay: how late/);
    const tipOf = (label: string) => screen.getByText(label).closest('.label-row')!.querySelector('[role=note]')!;
    expect(tipOf('Audio delay (ms)').getAttribute('aria-label')).toMatch(/Bluetooth/);
    expect(tipOf('Cue display delay (ms)').getAttribute('aria-label')).toMatch(/capture card/);
  });
  it('hides the flash length and display delay while "Never flash" is ticked', () => {
    render(<CueTestHarness store={memoryStore()} reducedMotion={false} />);
    fireEvent.click(screen.getByLabelText(/Never flash/));
    expect(screen.queryByLabelText('Cue flash length (ms)')).toBeNull();
    expect(screen.queryByLabelText('Cue display delay (ms)')).toBeNull();
    fireEvent.click(screen.getByLabelText(/Never flash/));
    expect(screen.getByLabelText('Cue flash length (ms)')).toBeTruthy();
    expect(screen.getByLabelText('Cue display delay (ms)')).toBeTruthy();
  });
  it('the fast-interval flash warning does not apply to Audio mode', () => {
    render(<CueTestHarness store={memoryStore()} reducedMotion={false} />);
    type('Run interval (ms)', '200');
    expect(screen.getByRole('alert')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Audio'));
    expect(screen.queryByRole('alert')).toBeNull();
    expect((screen.getByText('Start cue test') as HTMLButtonElement).disabled).toBe(false);
  });
  it('says so when the browser has no sound, and still shows the run', () => {
    vi.useFakeTimers();
    render(<CueTestHarness store={memoryStore({ cues: { mode: 'audio' } })} reducedMotion={false} />);
    fireEvent.click(screen.getByText('Start cue test'));
    return vi.waitFor(() => expect(screen.getByTestId('sound-blocked').textContent).toContain('no sound')).finally(() => vi.useRealTimers());
  });
});

describe('hidden tab warning', () => {
  const run = { startedAt: 0, cues: cuesFor(1000, 500, 3), span: 1000 };
  let hidden = false;
  const setHidden = (h: boolean) => { hidden = h; act(() => { document.dispatchEvent(new Event('visibilitychange')); }); };
  beforeEach(() => {
    hidden = false;
    vi.stubGlobal('requestAnimationFrame', () => 1);
    vi.stubGlobal('cancelAnimationFrame', () => {});
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
  });
  afterEach(() => { delete (document as unknown as Record<string, unknown>).hidden; });
  const notice = () => screen.queryByTestId('tab-hidden');

  it('says nothing while the tab stays visible', () => {
    render(<CueRunner run={run} settings={DEFAULT_CUES} reducedMotion={false} />);
    expect(notice()).toBeNull();
  });
  it('warns once the tab was hidden during a run, and keeps the warning after the run ends', () => {
    const { rerender } = render(<CueRunner run={run} settings={DEFAULT_CUES} reducedMotion={false} />);
    setHidden(true);
    setHidden(false);
    expect(notice()!.textContent).toMatch(/hidden during the run/);
    expect(notice()!.textContent).toMatch(/late/);
    rerender(<CueRunner run={null} settings={DEFAULT_CUES} reducedMotion={false} />);
    expect(notice()).not.toBeNull(); // still there to read after coming back
  });
  it('warns when the run starts in a hidden tab, and a new run clears an old warning', () => {
    hidden = true;
    const { rerender } = render(<CueRunner run={run} settings={DEFAULT_CUES} reducedMotion={false} />);
    expect(notice()).not.toBeNull();
    hidden = false;
    rerender(<CueRunner run={null} settings={DEFAULT_CUES} reducedMotion={false} />);
    rerender(<CueRunner run={{ ...run, startedAt: 5 }} settings={DEFAULT_CUES} reducedMotion={false} />);
    expect(notice()).toBeNull();
  });
  it('ignores a tab hidden when no run is going', () => {
    render(<CueRunner run={null} settings={DEFAULT_CUES} reducedMotion={false} />);
    setHidden(true);
    expect(notice()).toBeNull();
  });
  it('with sound it says the sound was scheduled ahead and should be on time', () => {
    render(<CueRunner run={run} settings={{ ...DEFAULT_CUES, mode: 'both' }} reducedMotion={false} />);
    setHidden(true);
    expect(notice()!.textContent).toMatch(/sound was scheduled ahead/);
  });
});
