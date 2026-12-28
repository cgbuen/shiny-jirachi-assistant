import { useState } from 'preact/hooks';
// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/preact';
import { CHARSET } from '../src/core/charset';
import { MAX_NAME_LENGTH, type Character } from '../src/core/checksum';
import { STORAGE_KEY, type KeyValueStore } from '../src/state/persist';
import { Calculator } from '../src/ui/calculator';
import { NameKeypad, KEYS } from '../src/ui/name-keypad';
import { NumberField } from '../src/ui/controls';
import { App } from '../src/app';

afterEach(cleanup);

const R: Character = {
  name: '\uFF3A\uFF3A\uFF3A\uFF27\uFF27', gender: 'Boy', tid: 17070, sid: 2128, clock: 'XX:00', starter: 'Mudkip',
  seenZigzagoon: true, seenWurmple: false, seenWingull: false,
  textSpeed: 'Fast', battleScene: 'Off', battleStyle: 'Set', sound: 'Stereo', buttonMode: 'L=A', frameType: 2,
};

function memoryStore(initial?: unknown): KeyValueStore & { raw(): string | null } {
  let v: string | null = initial === undefined ? null : JSON.stringify(initial);
  return { getItem: () => v, setItem: (_k, s) => { v = s; }, raw: () => v };
}
const seeded = (minutes: number, seconds: number, frames: number, range = 60) =>
  memoryStore({ calculator: { character: R, minutes, seconds, frames, range } });

describe('name keypad', () => {
  it('every key is in the game character table', () => {
    for (const k of KEYS) expect(CHARSET.has(k), k).toBe(true);
  });
  it('appends, deletes, clears, and stops at the limit', () => {
    let name = '';
    const { rerender } = render(<NameKeypad name={name} onChange={(n) => { name = n; }} />);
    for (let i = 0; i < MAX_NAME_LENGTH + 2; i++) {
      const before = name;
      const key = screen.queryAllByRole('button').find((b) => b.classList.contains('key') && !(b as HTMLButtonElement).disabled);
      if (key) fireEvent.click(key);
      rerender(<NameKeypad name={name} onChange={(n) => { name = n; }} />);
      if (i >= MAX_NAME_LENGTH) expect(name).toBe(before);
    }
    expect(Array.from(name)).toHaveLength(MAX_NAME_LENGTH);
    expect(screen.getAllByRole('button').filter((b) => b.classList.contains('key')).every((b) => (b as HTMLButtonElement).disabled)).toBe(true);
    fireEvent.click(screen.getByLabelText('Delete last character'));
    rerender(<NameKeypad name={name} onChange={(n) => { name = n; }} />);
    expect(Array.from(name)).toHaveLength(MAX_NAME_LENGTH - 1);
    fireEvent.click(screen.getByText('Clear'));
    expect(name).toBe('');
  });
});

describe('number field', () => {
  it('reports only whole numbers in range, lets the text be emptied, and says what is wrong', () => {
    const seen: number[] = [];
    const Host = () => {
      const [v, setV] = useState(5);
      return <NumberField label="Frames" value={v} min={0} max={59} onChange={(n) => { seen.push(n); setV(n); }} />;
    };
    render(<Host />);
    const input = screen.getByLabelText('Frames') as HTMLInputElement;
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.input(input, { target: { value: '42' } });
    expect(seen).toEqual([42]);
    expect(screen.queryByRole('alert')).toBeNull();
    for (const bad of ['99', '', '-4', 'abc', '4x', '1.5']) {
      fireEvent.input(input, { target: { value: bad } });
      expect(input.value).toBe(bad);
      expect(screen.getByRole('alert').textContent).toBe('Enter a whole number from 0 to 59.');
      expect(input.getAttribute('aria-invalid')).toBe('true');
      expect(input.getAttribute('aria-describedby')).toBe(screen.getByRole('alert').id);
    }
    expect(seen).toEqual([42]); // nothing bad was reported
    fireEvent.input(input, { target: { value: ' 7 ' } });
    expect(seen).toEqual([42, 7]);
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.input(input, { target: { value: 'abc' } });
    fireEvent.blur(input);
    expect(input.value).toBe('7');
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('stepper', () => {
  it('frame type steps by one and stops at 1 and 20', () => {
    const store = memoryStore({ calculator: { character: { ...R, frameType: 1 }, minutes: 0, seconds: 0, frames: 0, range: 5 } });
    render(<Calculator store={store} />);
    const out = () => screen.getByLabelText('Frame type', { selector: 'output' }).textContent;
    const minus = screen.getByLabelText('Decrease Frame type') as HTMLButtonElement;
    const plus = screen.getByLabelText('Increase Frame type') as HTMLButtonElement;
    expect(minus.disabled).toBe(true);
    for (let i = 0; i < 25; i++) if (!plus.disabled) fireEvent.click(plus);
    expect(out()).toBe('20');
    expect(plus.disabled).toBe(true);
    fireEvent.click(minus);
    expect(out()).toBe('19');
  });
});

describe('calculator', () => {
  it('shows F500 at 8m02s27f and F4FD at 8m02s24f for the reference character', () => {
    render(<Calculator store={seeded(8, 2, 27)} />);
    expect(screen.getByLabelText(/^Checksum F500/)).toBeTruthy();
    cleanup();
    render(<Calculator store={seeded(8, 2, 24)} />);
    expect(screen.getByLabelText(/^Checksum F4FD/)).toBeTruthy();
  });

  it('draws 2*range+1 rows with the shift-0 row highlighted', () => {
    const { container } = render(<Calculator store={seeded(8, 2, 27, 30)} />);
    const results = container.querySelector('[aria-label="Checksum results"]')!;
    expect(results.querySelectorAll('tbody tr')).toHaveLength(61);
    const center = container.querySelectorAll('tr.center');
    expect(center).toHaveLength(1);
    expect(center[0]!.textContent).toContain('F500');
  });

  it('finds a checksum forward and backward with wrap-around', () => {
    const { container } = render(<Calculator store={seeded(8, 2, 27, 3600)} />);
    const query = screen.getByLabelText('Value');
    fireEvent.input(query, { target: { value: 'f500' } });
    fireEvent.click(screen.getByText(/Next/));
    const sel1 = container.querySelectorAll('tr.sel');
    expect(sel1).toHaveLength(1);
    const first = sel1[0]!.id;
    fireEvent.click(screen.getByText(/Next/));
    const second = container.querySelector('tr.sel')!.id;
    expect(second).not.toBe(first);
    fireEvent.click(screen.getByText(/Prev/));
    expect(container.querySelector('tr.sel')!.id).toBe(first);
    fireEvent.input(query, { target: { value: 'ZZZZ' } });
    fireEvent.click(screen.getByText(/Next/));
    expect(container.querySelector('p[role=status]')!.textContent).toMatch(/No match/);
  });

  it('selects rows (click, shift range) and copies them as tab-separated text', async () => {
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const { container } = render(<Calculator store={seeded(8, 2, 27, 5)} />);
    const rows = container.querySelector('[aria-label="Checksum results"]')!.querySelectorAll('tbody tr');
    fireEvent.click(rows[4]!);
    fireEvent.click(rows[6]!, { shiftKey: true });
    expect(container.querySelectorAll('tr.sel')).toHaveLength(3);
    fireEvent.click(screen.getByText('Copy selected'));
    await vi.waitFor(() => expect(writeText).toHaveBeenCalled());
    const text = (writeText.mock.calls[0] as unknown as [string])[0];
    const lines = text.split('\n');
    expect(lines).toHaveLength(3);
    expect(lines[1]!.split('\t')).toEqual(['08m 02s 27F', '0', 'F500']);
  });

  it('saves changes and restores them after a reload, and Reset returns to defaults', () => {
    const store = seeded(8, 2, 27);
    render(<Calculator store={store} />);
    fireEvent.input(screen.getByLabelText('Seconds'), { target: { value: '3' } });
    cleanup();
    render(<Calculator store={store} />);
    expect((screen.getByLabelText('Seconds') as HTMLInputElement).value).toBe('3');
    fireEvent.click(screen.getByText('Reset to defaults'));
    expect((screen.getByLabelText('Seconds') as HTMLInputElement).value).toBe('0');
  });

  it('reports unreadable saved data and falls back to defaults', () => {
    const bad: KeyValueStore = { getItem: (k) => (k === STORAGE_KEY ? '{nope' : null), setItem: () => {} };
    render(<Calculator store={bad} />);
    expect(screen.getByRole('alert').textContent).toMatch(/unreadable/);
  });
});

describe('app shell', () => {
  it('has the seven tabs in use order, with How it works last, and switches panels', () => {
    render(<App />);
    const tabs = within(screen.getByRole('tablist')).getAllByRole('tab');
    expect(tabs.map((t) => t.textContent)).toEqual(['Run', 'Identify', 'Log', 'Calculator', 'Settings', 'About', 'How it works']);
    expect(tabs[0]!.getAttribute('aria-selected')).toBe('true'); // Run is still the first tab shown
    expect(screen.queryByText(/^Model:/)).toBeNull(); // no model badge in the title bar
    fireEvent.click(tabs[4]!);
    expect(tabs[4]!.getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('tabpanel', { name: 'Settings' })).toBeTruthy();
    fireEvent.click(tabs[5]!);
    expect(screen.getByRole('tabpanel', { name: 'About' })).toBeTruthy();
  });
});

describe('frame and offset box', () => {
  it('idFrame 4500 and R at 8m02s27f give Frame 4413 and Offset 494042; empty idFrame shows only the offset', () => {
    render(<Calculator store={seeded(8, 2, 27)} />);
    expect(screen.getByLabelText('Offset').textContent).toBe('494042');
    expect(screen.getByLabelText('Frame').textContent).toBe('-');
    expect((screen.getAllByText('Copy', { selector: 'button' })[0] as HTMLButtonElement).disabled).toBe(true);
    fireEvent.input(screen.getByLabelText(/idFrame/), { target: { value: '4500' } });
    expect(screen.getByLabelText('Frame').textContent).toBe('4413');
    fireEvent.input(screen.getByLabelText(/idFrame/), { target: { value: '45x' } });
    expect(screen.getByRole('alert').className).toBe('err');
    expect(screen.getByLabelText(/idFrame/).closest('.field')!.contains(screen.getByRole('alert'))).toBe(true); // under its own input
    expect(screen.getByRole('alert').textContent).toMatch(/whole number/);
    fireEvent.input(screen.getByLabelText(/idFrame/), { target: { value: '' } });
    expect(screen.getByLabelText('Frame').textContent).toBe('-');
  });
  it('copies the offset and persists idFrame', async () => {
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const store = seeded(8, 2, 27);
    render(<Calculator store={store} />);
    fireEvent.input(screen.getByLabelText(/idFrame/), { target: { value: '4500' } });
    fireEvent.click(screen.getAllByText('Copy', { selector: 'button' })[1]!);
    await vi.waitFor(() => expect(writeText).toHaveBeenCalledWith('494042'));
    cleanup();
    render(<Calculator store={store} />);
    expect((screen.getByLabelText(/idFrame/) as HTMLInputElement).value).toBe('4500');
  });
});

describe('Calculator note', () => {
  it('says the tab is advanced and not needed for a run', () => {
    render(<App store={memoryStore()} />);
    expect(screen.getByTestId('calculator-note').textContent).toBe("This is an English reproduction of rschecksum, a Japanese Windows application released by ginzaru in 2014 for working out WISHMKR Jirachi seeds. Using this is not necessary for anything on the Run or Identify tabs.");
  });
});
