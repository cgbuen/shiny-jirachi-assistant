// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import type { Character } from '../src/core/checksum';
import { SHINY_SEEDS } from '../src/core/shiny';
import { NATURES, spreadOf } from '../src/core/jirachi';
import { DEFAULT_CALCULATOR, parseCalculator } from '../src/state/calculator';
import type { KeyValueStore } from '../src/state/persist';
import { Calculator } from '../src/ui/calculator';
import { chunkedRunner } from '../src/worker/chunked-runner';
import type { Runner } from '../src/worker/protocol';

afterEach(cleanup);

const R: Character = {
  name: '\uFF3A\uFF3A\uFF3A\uFF27\uFF27', gender: 'Boy', tid: 17070, sid: 2128, clock: 'XX:00', starter: 'Mudkip',
  seenZigzagoon: true, seenWurmple: false, seenWingull: false,
  textSpeed: 'Fast', battleScene: 'Off', battleStyle: 'Set', sound: 'Stereo', buttonMode: 'L=A', frameType: 2,
};
function memoryStore(initial: unknown): KeyValueStore {
  let v: string | null = JSON.stringify(initial);
  return { getItem: () => v, setItem: (_k, s) => { v = s; } };
}
const seeded = (finder = { fromMinutes: 0, toMinutes: 15, tune: false }) =>
  memoryStore({ calculator: { character: R, minutes: 8, seconds: 2, frames: 27, range: 5, finder } });

// Read-only reference file outside the project; the glob is empty when it is not there.
const spreadFiles = import.meta.glob('../../Jirachi_Spreads.txt', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

const search = async (container: Element) => {
  fireEvent.click(screen.getByText('Find targets'));
  await waitFor(() => expect(container.querySelector('.finder-status .tag.ok')).toBeTruthy(), { timeout: 20_000 });
};

describe('jirachi spread', () => {
  it('matches Jirachi_Spreads.txt for every seed (read-only reference)', () => {
    const text = Object.values(spreadFiles)[0];
    if (text === undefined) { console.warn('Jirachi_Spreads.txt not found, skipped'); return; }
    const lines = text.split(/\r?\n/).slice(1).filter((l: string) => l.trim() !== '');
    expect(lines).toHaveLength(65536);
    for (const line of lines) {
      const m = /^([0-9A-F]{4}) ([0-9A-F]{8}) \((\d+), (\d+), (\d+), (\d+), (\d+), (\d+)\) (\w+)/.exec(line);
      expect(m, line).not.toBeNull();
      const s = spreadOf(parseInt(m![1]!, 16));
      expect(s.pid.toString(16).toUpperCase().padStart(8, '0')).toBe(m![2]);
      expect([...s.ivs]).toEqual(m!.slice(3, 9).map(Number));
      expect(s.nature).toBe(m![9]);
    }
  });
  it('has 25 natures and the spec table for the nine seeds', () => {
    expect(NATURES).toHaveLength(25);
    const rows = SHINY_SEEDS.map((s) => { const p = spreadOf(s); return [s.toString(16).toUpperCase(), p.nature, p.ivs.join('/'), p.berry]; });
    expect(rows).toEqual([
      ['353D', 'Bashful', '24/3/30/12/16/11', 'Ganlon'], ['3D60', 'Timid', '15/28/29/3/0/7', 'Salac'],
      ['7236', 'Lonely', '31/23/26/29/18/5', 'Salac'], ['7360', 'Serious', '29/10/31/25/23/21', 'Ganlon'],
      ['9359', 'Hasty', '3/12/12/7/11/9', 'Ganlon'], ['A030', 'Naughty', '21/31/31/18/24/19', 'Ganlon'],
      ['CF37', 'Jolly', '11/8/6/14/5/20', 'Salac'], ['ECDD', 'Docile', '19/7/10/19/10/16', 'Ganlon'],
      ['F500', 'Careful', '10/0/10/10/26/12', 'Salac'],
    ]);
  });
});

describe('finder state', () => {
  it('parses saved inputs and falls back per field', () => {
    expect(parseCalculator({ finder: { fromMinutes: 5, toMinutes: 80, tune: 'yes' } }).finder).toEqual({ fromMinutes: 5, toMinutes: 59, tune: false });
    expect(parseCalculator(null).finder).toEqual(DEFAULT_CALCULATOR.finder);
  });
});

describe('target finder UI', () => {
  it('shows the nine seeds table and the shiny-seed tag at F500', () => {
    const { container } = render(<Calculator store={seeded()} runner={chunkedRunner} />);
    const table = screen.getByText('The nine shiny seeds').closest('section')!;
    expect(within(table).getAllByRole('row')).toHaveLength(10);
    expect(container.querySelector('.checksum .tag')?.textContent).toBe('shiny seed');
  });

  it('R, current options, 0 to 15 min: 16 matches, first 00m 02s 35F', async () => {
    const { container } = render(<Calculator store={seeded()} runner={chunkedRunner} />);
    await search(container);
    expect(container.querySelector('.finder-status')!.textContent).toMatch(/16 matches/);
    const rows = screen.getByLabelText('Matches').querySelectorAll('tbody tr');
    expect(rows).toHaveLength(16);
    expect(rows[0]!.textContent).toContain('00m 02s 35F');
    expect(rows[15]!.textContent).toContain('15m 02s 20F');
  });

  it('tuned 5 to 8 min: 1,572 matches, list capped at 500 with the native wording', async () => {
    const { container } = render(<Calculator store={seeded({ fromMinutes: 5, toMinutes: 8, tune: true })} runner={chunkedRunner} />);
    await search(container);
    expect(container.querySelector('.finder-status')!.textContent).toMatch(/1,572 matches, showing the first 500 \(fewest option changes, then earliest\)/);
    const rows = screen.getByLabelText('Matches').querySelectorAll('tbody tr');
    expect(rows).toHaveLength(500);
    expect(rows[4]!.textContent).toContain('05m 02s 06F');
    expect(rows[4]!.textContent).toContain('Frame type → 5');
  }, 30_000);

  it('Use this target copies the play time and options into the working copy', async () => {
    const { container } = render(<Calculator store={seeded({ fromMinutes: 5, toMinutes: 8, tune: true })} runner={chunkedRunner} />);
    await search(container);
    fireEvent.click(screen.getByLabelText('Matches').querySelectorAll('tbody tr')[4]!);
    fireEvent.click(screen.getByText(/Use this target/));
    expect((screen.getByLabelText('Minutes') as HTMLInputElement).value).toBe('5');
    expect((screen.getByLabelText('Seconds') as HTMLInputElement).value).toBe('2');
    expect((screen.getByLabelText('Frames') as HTMLInputElement).value).toBe('6');
    expect(screen.getByLabelText('Frame type', { selector: 'output' }).textContent).toBe('5');
    expect(screen.getByLabelText(/^Checksum F500/)).toBeTruthy();
  }, 30_000);

  it('a match can be picked with the keyboard', async () => {
    const { container } = render(<Calculator store={seeded({ fromMinutes: 5, toMinutes: 8, tune: true })} runner={chunkedRunner} />);
    await search(container);
    const row = screen.getByLabelText('Matches').querySelectorAll('tbody tr')[4]! as HTMLElement;
    expect(row.tabIndex).toBe(0);
    fireEvent.keyDown(row, { key: 'a' });
    expect(screen.queryByText(/Use this target/)).toBeNull();
    fireEvent.keyDown(row, { key: 'Enter' });
    fireEvent.click(screen.getByText(/Use this target/));
    expect((screen.getByLabelText('Seconds') as HTMLInputElement).value).toBe('2');
  }, 30_000);

  it('cancels a running search and returns to idle', async () => {
    const { container } = render(<Calculator store={seeded({ fromMinutes: 0, toMinutes: 59, tune: true })} runner={chunkedRunner} />);
    fireEvent.click(screen.getByText('Find targets'));
    expect(screen.getByRole('progressbar')).toBeTruthy();
    fireEvent.click(screen.getByText('Cancel'));
    await waitFor(() => expect(screen.queryByRole('progressbar')).toBeNull());
    expect(container.querySelector('.finder-status .tag.ok')).toBeNull();
    expect(screen.getByText('Find targets')).toBeTruthy();
  });

  it('refuses From greater than To', () => {
    render(<Calculator store={seeded({ fromMinutes: 9, toMinutes: 3, tune: false })} runner={chunkedRunner} />);
    expect((screen.getByText('Find targets') as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByRole('alert').textContent).toMatch(/From must not be greater/);
  });

  it('shows a failed search', async () => {
    const failing: Runner = () => ({ done: Promise.reject(new Error('boom')), cancel: () => {} });
    render(<Calculator store={seeded()} runner={failing} />);
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    fireEvent.click(screen.getByText('Find targets'));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/search failed: boom/));
    spy.mockRestore();
  });

  it('warns when the character changes after a search', async () => {
    const { container } = render(<Calculator store={seeded()} runner={chunkedRunner} />);
    await search(container);
    fireEvent.input(screen.getByLabelText('TID'), { target: { value: '5' } });
    expect(container.querySelector('.finder-status')!.textContent).toMatch(/character changed since this search/);
  });
});
