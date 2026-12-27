// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/preact';
import { App } from '../src/app';
import { searchGen3 } from '../src/core/gen3';
import type { KeyValueStore } from '../src/state/persist';
import { formatStopwatch } from '../src/ui/stopwatch';

let clock = 0;
beforeEach(() => {
  clock = 1000;
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  vi.spyOn(performance, 'now').mockImplementation(() => clock);
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); });

function memoryStore(initial?: unknown): KeyValueStore & { raw: () => string | null } {
  let v: string | null = initial === undefined ? null : JSON.stringify(initial);
  return { getItem: () => v, setItem: (_k, s) => { v = s; }, raw: () => v };
}
const stepEl = (name: string) => document.querySelector(`[data-step="${name}"]`) as HTMLElement;
const mode = (name: string) => stepEl(name).className.replace('step ', '');
// Every tab panel is in the page (the inactive ones hidden), so queries are scoped to one panel.
const run = () => within(document.getElementById('panel-run')!);
const calc = () => within(document.getElementById('panel-calculator')!);
const key = (ch: string, scope = run()) => fireEvent.click(scope.getByLabelText(ch));
const typeName = (s: string, scope = run()) => { for (const ch of Array.from(s)) key(ch, scope); };
const setInput = (label: string, v: string) => fireEvent.input(run().getByLabelText(label), { target: { value: v } });
const TID_LABEL = 'TID (read from the game)';

function toStart(store = memoryStore()) {
  const r = render(<App store={store} />);
  typeName('ＺＺＺ');
  fireEvent.click(run().getByText('Continue to Start →'));
  return { ...r, store };
}
function toTid() {
  const r = toStart();
  fireEvent.click(run().getByRole('button', { name: 'Start' }));
  return r;
}

describe('Plan step', () => {
  it('is the first tab and holds only name, gender, starter, clock and desired natures', () => {
    render(<App store={memoryStore()} />);
    expect(screen.getByRole('tab', { name: 'Run', selected: true })).toBeTruthy();
    const plan = stepEl('plan');
    expect(within(plan).getByLabelText('Name characters', { selector: '[role=group]' })).toBeTruthy();
    expect(within(plan).getAllByRole('radio').map((r) => (r as HTMLInputElement).value)).toEqual(
      ['Boy', 'Girl', 'XX:00', 'XX:01-59', '00:00', 'Treecko', 'Torchic', 'Mudkip']);
    // The only checkboxes are the nine desired natures (no encounters or options here).
    expect(plan.querySelectorAll('input[type=checkbox]').length).toBe(9);
    expect(plan.querySelectorAll('[data-testid=desired-natures] input[type=checkbox]').length).toBe(9);
    expect(plan.textContent).not.toMatch(/Frame type|Text speed/);
  });

  it('shows no Start over button on a fresh attempt', () => {
    render(<App store={memoryStore()} />);
    expect(run().queryByText('Start over')).toBeNull();
  });

  it('labels the clocks XX:00, XX:01-59, 00:00 in that order, with no notes in brackets', () => {
    render(<App store={memoryStore()} />);
    const labels = [...stepEl('plan').querySelectorAll('.seg')].find((e) => e.textContent?.includes('XX:00'))!.textContent;
    expect(labels).toBe('XX:00XX:01-5900:00');
  });

  it('leaves the Target title blank while a target is being picked, with no timer and no rival', () => {
    toTid();
    setInput(TID_LABEL, '17070');
    setInput('SID (optional)', '2128');
    fireEvent.click(run().getByText(/^Use frame 4500/));
    const title = stepEl('target').querySelector('.sum')!.textContent;
    expect(title).toBe('');
    expect(stepEl('target').textContent).not.toContain('rival takes');
    expect(stepEl('target').textContent).not.toMatch(/elapsed/i); // the Start title carries the one timer
  });

  it('cannot continue without a name; later steps stay locked', () => {
    render(<App store={memoryStore()} />);
    expect((run().getByText('Continue to Start →') as HTMLButtonElement).disabled).toBe(true);
    expect(mode('plan')).toBe('active');
    expect(['start', 'tid', 'target', 'arm'].map(mode)).toEqual(['locked', 'locked', 'locked', 'locked']);
    expect(stepEl('start').querySelector('button')).toBeNull();
  });

  it('collapses to a summary row that stays visible, with starter and clock editable later', () => {
    toStart();
    expect(mode('plan')).toBe('done');
    expect(stepEl('plan').textContent).toContain('ＺＺＺ · boy · Torchic · XX:00');
    expect(mode('start')).toBe('active');
    fireEvent.click(within(stepEl('plan')).getByText('edit'));
    expect(mode('plan')).toBe('active');
    fireEvent.click(run().getByLabelText('Mudkip'));
    fireEvent.click(run().getByText('Done'));
    expect(stepEl('plan').textContent).toContain('Mudkip');
    expect(mode('start')).toBe('active'); // the current step did not move
  });

  it('saves the plan and loads it again', () => {
    const { store, unmount } = toStart();
    fireEvent.click(within(stepEl('plan')).getByText('edit'));
    fireEvent.click(run().getByLabelText('Mudkip'));
    unmount();
    render(<App store={store} />);
    expect(stepEl('plan').textContent).toContain('ＺＺＺ');
    expect(run().getByLabelText('Mudkip')).toBeTruthy();
    expect((run().getByLabelText('Mudkip') as HTMLInputElement).checked).toBe(true);
    expect(mode('start')).toBe('locked'); // a reload begins a new attempt
  });
});

describe('Start step', () => {
  it('shows no stopwatch until Start is clicked, and nothing starts by itself', () => {
    toStart();
    act(() => { clock += 5000; vi.advanceTimersByTime(5000); });
    expect(run().queryByTestId('stopwatch')).toBeNull();
    expect(mode('start')).toBe('active');
    expect(mode('tid')).toBe('locked');
  });

  it('Start runs a stopwatch from the click and moves on to TID', () => {
    toStart();
    fireEvent.click(run().getByRole('button', { name: 'Start' }));
    expect(mode('start')).toBe('done');
    expect(mode('tid')).toBe('active');
    expect(run().getByTestId('stopwatch').textContent).toBe('0:00.0');
    act(() => { clock += 65_300; vi.advanceTimersByTime(100); });
    expect(run().getByTestId('stopwatch').textContent).toBe('1:05.3');
  });

  it('formats readings as m:ss.t', () => {
    expect(formatStopwatch(0)).toBe('0:00.0');
    expect(formatStopwatch(99)).toBe('0:00.0');
    expect(formatStopwatch(100)).toBe('0:00.1');
    expect(formatStopwatch(59_999)).toBe('0:59.9');
    expect(formatStopwatch(600_000)).toBe('10:00.0');
    expect(formatStopwatch(-5)).toBe('0:00.0');
    expect(formatStopwatch(567_927.55, true)).toBe('9:27.927');
    expect(formatStopwatch(61_005, true)).toBe('1:01.005');
  });
});

describe('TID step', () => {
  it('TID 17070 lists frame 4500 with SID 2128, and every other match', () => {
    toTid();
    setInput(TID_LABEL, '17070');
    const rows = [...stepEl('tid').querySelectorAll('tbody tr')];
    expect(rows).toHaveLength(224); // several frames make this TID, and all are listed
    const r4500 = rows.find((r) => r.children[1]!.textContent === '4500')!;
    expect(r4500.children[3]!.textContent).toBe('2128');
    expect(stepEl('tid').textContent).toContain('224 matches');
    expect(rows.every((r) => r.children[2]!.textContent === '17070')).toBe(true);
  });

  it('flags frames later than the timer, puts the ones it could have reached first, and still lets a late one be used', () => {
    toTid();
    // About 0s on the timer: every frame is later than it.
    setInput(TID_LABEL, '17070');
    const rows = () => [...stepEl('tid').querySelectorAll('tbody tr')] as HTMLElement[];
    expect(rows().every((r) => r.children[4]!.textContent === 'later than the timer')).toBe(true);
    expect(within(stepEl('tid')).getByTestId('late-frame').textContent).toContain('later than the timer reads (0:00)');
    expect(within(stepEl('tid')).getByText(/^Use frame 4500 anyway/)).toBeTruthy();
    cleanup();
    // 80s on the timer: the 75s frame (4500) could have been reached, so it comes first and is not flagged.
    toTid();
    act(() => { clock += 80_000; vi.advanceTimersByTime(100); });
    setInput(TID_LABEL, '17070');
    expect(rows()[0]!.children[1]!.textContent).toBe('4500');
    expect(rows()[0]!.children[4]!.textContent).toBe('closest to the timer');
    expect(rows()[1]!.children[4]!.textContent).toBe('later than the timer');
    expect(within(stepEl('tid')).queryByTestId('late-frame')).toBeNull();
    expect(within(stepEl('tid')).getByText(/^Use frame 4500$/)).toBeTruthy();
  });

  it('an approximate frame sorts the closest first', () => {
    toTid();
    setInput(TID_LABEL, '17070');
    setInput('Approx. frame (optional, sorts by closeness)', '4400');
    const first = stepEl('tid').querySelector('tbody tr')!;
    expect(first.children[1]!.textContent).toBe('4500');
    expect(first.children[4]!.textContent).toBe('closest to 4400');
  });

  it('an approximate frame in the middle of the list puts that match first', () => {
    toTid();
    setInput(TID_LABEL, '17070');
    const rows = searchGen3({ tid: 17070, maxFrame: 16_776_959 }).rows;
    const target = rows[100]!.frame;
    setInput('Approx. frame (optional, sorts by closeness)', String(target + 3));
    const first = stepEl('tid').querySelector('tbody tr')!;
    expect(first.children[1]!.textContent).toBe(String(target));
  });

  it('Start stays disabled if the name is cleared while the Plan is reopened', () => {
    toStart();
    fireEvent.click(within(stepEl('plan')).getByText('edit'));
    fireEvent.click(run().getByText('Clear'));
    expect((run().getByRole('button', { name: 'Start' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('a SID narrows it to one match', () => {
    toTid();
    setInput(TID_LABEL, '17070');
    setInput('SID (optional)', '2128');
    const rows = stepEl('tid').querySelectorAll('tbody tr');
    expect(rows).toHaveLength(1);
    expect(rows[0]!.children[1]!.textContent).toBe('4500');
    expect(stepEl('tid').textContent).toContain('1 match.');
  });

  it('reports a TID no frame makes, and bad input', () => {
    toTid();
    setInput(TID_LABEL, '17070');
    setInput('SID (optional)', '1'); // 17070 with SID 1 does not exist in the search range
    expect(stepEl('tid').textContent).toContain('No frame produces this TID and SID');
    expect(stepEl('tid').querySelector('tbody')).toBeNull();
    setInput(TID_LABEL, '70000');
    expect(stepEl('tid').textContent).toContain('whole number from 0 to 65535');
    expect(stepEl('tid').querySelector('tbody')).toBeNull();
    setInput(TID_LABEL, '');
    expect(stepEl('tid').textContent).toContain('Enter the TID');
  });

  it('lists matching frames with their play time, picks a row by clicking it, and has no pick column', () => {
    toTid();
    setInput(TID_LABEL, '17070');
    setInput('SID (optional)', '2128');
    const table = within(stepEl('tid')).getByRole('region', { name: 'Matching frames' });
    expect([...table.querySelectorAll('th')].map((th) => th.textContent)).toEqual(['Time since power-on', 'Frame', 'TID', 'SID', 'Note']);
    const row = [...table.querySelectorAll('tbody tr')].find((tr) => tr.children[1]!.textContent === '4500') as HTMLElement;
    expect(row.children[0]!.textContent).toBe('01m 15s 00F'); // 4,500 frames
    expect(table.querySelector('input[type=radio]')).toBeNull();
    expect(row.tabIndex).toBe(0);
    fireEvent.click(row);
    expect(row.getAttribute('aria-selected')).toBe('true');
    expect(within(stepEl('tid')).getByText(/^Use frame 4500/)).toBeTruthy();
  });

  it('picking a row sets the frame and SID, moves to Target and locks name and gender', () => {
    toTid();
    setInput(TID_LABEL, '17070');
    setInput('SID (optional)', '2128');
    setInput('Approx. frame (optional, sorts by closeness)', '4400');
    fireEvent.click(run().getByText(/^Use frame 4500/));
    expect(mode('tid')).toBe('done');
    expect(stepEl('tid').textContent).toContain('TID 17070 · SID 2128 · frame 4500');
    expect(mode('target')).toBe('active');
    // Plan: name and gender locked, starter and clock still open
    fireEvent.click(within(stepEl('plan')).getByText('edit'));
    const plan = stepEl('plan');
    expect(plan.querySelector('.keypad')).toBeNull();
    expect(plan.textContent).toContain('🔒');
    expect(within(plan).queryByLabelText('Girl')).toBeNull();
    expect(within(plan).getByLabelText('Mudkip')).toBeTruthy();
    expect(within(plan).getByLabelText('00:00')).toBeTruthy();
    fireEvent.click(within(plan).getByLabelText('Mudkip'));
    expect((within(plan).getByLabelText('Mudkip') as HTMLInputElement).checked).toBe(true);
  });

  it('"change" goes back to the TID step with the TID, SID and frame still filled in', () => {
    toTid();
    setInput(TID_LABEL, '17070');
    setInput('SID (optional)', '2128');
    fireEvent.click(run().getByText(/Use frame/));
    fireEvent.click(within(stepEl('tid')).getByText('change'));
    expect(mode('tid')).toBe('active');
    expect((run().getByLabelText(TID_LABEL) as HTMLInputElement).value).toBe('17070');
    expect((run().getByLabelText('SID (optional)') as HTMLInputElement).value).toBe('2128');
    fireEvent.click(run().getByText(/^Use frame 4500/));
    expect(mode('target')).toBe('active');
  });

  it('Start over unlocks the name and clears the attempt', () => {
    toTid();
    setInput(TID_LABEL, '17070');
    fireEvent.click(run().getByText(/Use frame/));
    fireEvent.click(run().getByText('Start over'));
    expect(mode('tid')).not.toBe('locked'); // asks first: nothing is discarded yet
    expect(run().getByText('Discard the stopwatch and TID?')).toBeTruthy();
    fireEvent.click(run().getByText('Keep going'));
    expect(run().queryByText('Discard the stopwatch and TID?')).toBeNull();
    fireEvent.click(run().getByText('Start over'));
    fireEvent.click(run().getByText('Yes, start over'));
    expect(mode('plan')).toBe('active');
    expect(stepEl('plan').querySelector('.keypad')).toBeTruthy();
    expect(['start', 'tid', 'target'].map(mode)).toEqual(['locked', 'locked', 'locked']);
  });
});

describe('Calculator link', () => {
  const openCalc = () => fireEvent.click(screen.getByRole('tab', { name: 'Calculator' }));

  it('Load from Run copies the plan, and the ids once a frame is picked', () => {
    toTid();
    setInput(TID_LABEL, '17070');
    setInput('SID (optional)', '2128');
    fireEvent.click(run().getByText(/Use frame/));
    openCalc();
    fireEvent.click(calc().getByText('Load from Run'));
    expect((calc().getByLabelText('TID') as HTMLInputElement).value).toBe('17070');
    expect((calc().getByLabelText('SID') as HTMLInputElement).value).toBe('2128');
    expect(calc().getByLabelText('Name: ＺＺＺ')).toBeTruthy();
    expect((document.getElementById('id-frame') as HTMLInputElement).value).toBe('4500');
  });

  it('Load from Run keeps the calculator TID while the Run has none', () => {
    const store = memoryStore({ calculator: { character: { tid: 555, sid: 666 } } });
    render(<App store={store} />);
    openCalc();
    fireEvent.click(calc().getByText('Load from Run'));
    expect((calc().getByLabelText('TID') as HTMLInputElement).value).toBe('555');
  });

  it('Load from Run keeps the calculator name while the Run has none, and says what was kept until an edit', () => {
    render(<App store={memoryStore()} />);
    openCalc();
    typeName('ＡＢ', calc());
    fireEvent.click(calc().getByText('Load from Run'));
    expect(calc().getByLabelText('Name: ＡＢ')).toBeTruthy();
    const note = 'Loaded from the Run. No name, TID, SID or play time there yet, so yours were kept.';
    expect(calc().getByText(note)).toBeTruthy();
    fireEvent.click(calc().getByLabelText('Treecko'));
    expect(calc().queryByText(note)).toBeNull();
  });

  it('Use in Run copies name, gender, starter and clock into the plan', () => {
    render(<App store={memoryStore()} />);
    openCalc();
    typeName('ＡＢ', calc());
    fireEvent.click(calc().getByLabelText('Mudkip'));
    expect(calc().queryByText('Copied to the Run plan.')).toBeNull();
    fireEvent.click(calc().getByText('Use in Run'));
    expect(calc().getByText('Copied to the Run plan.')).toBeTruthy();
    fireEvent.click(calc().getByLabelText('Torchic'));
    expect(calc().queryByText('Copied to the Run plan.')).toBeNull(); // the working copy moved on
    fireEvent.click(screen.getByRole('tab', { name: 'Run' }));
    expect(stepEl('plan').textContent).toContain('Mudkip');
    expect(run().getByLabelText('Name: ＡＢ')).toBeTruthy();
  });

  it('Use in Run is unavailable once the TID exists, and says why', () => {
    toTid();
    setInput(TID_LABEL, '17070');
    fireEvent.click(run().getByText(/Use frame/));
    openCalc();
    expect((calc().getByText('Use in Run') as HTMLButtonElement).disabled).toBe(true);
    expect(calc().getByText(/locked in the Run/)).toBeTruthy();
  });
});
