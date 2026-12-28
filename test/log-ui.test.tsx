// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/app';
import { LOG_FORMAT, serializeLog, type Attempt } from '../src/core/attemptlog';
import { formatPlayTime, playTimeFrames, type Character } from '../src/core/checksum';
import { DEFAULT_PLAN, frameFor, offsetMs } from '../src/core/flowplan';
import { DEFAULT_TECHNIQUE, type Technique } from '../src/core/planner';
import { STORAGE_KEY, type KeyValueStore } from '../src/state/persist';
import { targetForPlay } from '../src/core/scheduler';
import { fixedPlanRunner } from './support/fixed-plan';

const R: Character = {
  name: '\uFF3A\uFF3A\uFF3A\uFF27\uFF27', gender: 'Boy', tid: 17070, sid: 2128, clock: 'XX:00', starter: 'Mudkip',
  seenZigzagoon: false, seenWurmple: false, seenWingull: false,
  textSpeed: 'Fast', battleScene: 'Off', battleStyle: 'Set', sound: 'Stereo', buttonMode: 'L=A', frameType: 2,
};
const P = playTimeFrames(8, 2, 27);
const entry = (over: Partial<Attempt> = {}): Attempt => ({
  id: 'e1', at: '2026-01-02T03:04:05.000Z', character: R, constants: DEFAULT_PLAN,
  cues: { interval: 500, beeps: 5, flashMs: 120, latencyMs: 0, noFlash: null }, idFrame: 4500,
  aim: { frames: P, seed: 0xf500 }, outcome: { shiny: null, notes: '' }, identification: null, ...over,
});

const memoryStore = (seed?: unknown): KeyValueStore & { dump(): Record<string, unknown> } => {
  let v: string | null = seed === undefined ? null : JSON.stringify(seed);
  return { getItem: () => v, setItem: (_k, s) => { v = s; }, dump: () => (v === null ? {} : JSON.parse(v)) };
};
const withLog = (attempts: unknown[]) => memoryStore({ log: attempts });
const panel = (id: string) => within(document.getElementById(`panel-${id}`)!);
const goto = (name: string) => fireEvent.click(screen.getByRole('tab', { name }));
const mount = (store: KeyValueStore, extra: object = {}) => render(<App store={store} reducedMotion={false} {...extra} />);
const rows = () => [...document.querySelectorAll('[data-testid=log-row]')] as HTMLElement[];

afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('Log tab', () => {
  it('starts empty with no entries and no model banner or badge', () => {
    mount(memoryStore());
    goto('Log');
    expect(screen.queryByTestId('model-banner')).toBeNull();
    expect(document.body.textContent).not.toContain('Model:');
    expect(screen.getByTestId('empty').textContent).toContain('No attempts yet');
    expect((panel('log').getByRole('button', { name: 'Export JSON' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('suggests the Bias on the newest entry only, from its picked candidate, and says what was set once clicked', () => {
    const picked = (shift: number) => ({ seed: 0x788c, frames: P + shift, shift, changes: [] as string[] });
    const id = (shift: number) => ({ candidates: 26, nearestSeed: 0x788c, nearestDistance: Math.abs(shift), nearestUnit: 'frames' as const, level: 5, picked: picked(shift) });
    const cues = { interval: 500, beeps: 5, flashMs: 120, latencyMs: 0, noFlash: null, mode: 'visual' as const };
    mount(withLog([
      entry({ id: 'new', at: '2026-02-01T00:00:00.000Z', cues, identification: id(-15) }),
      entry({ id: 'old', cues, identification: id(-15) }),
    ]));
    goto('Log');
    const line = panel('log').getAllByTestId('log-bias');
    expect(line).toHaveLength(1); // not on the older entry
    expect(rows()[0]!.contains(line[0]!)).toBe(true);
    fireEvent.click(panel('log').getByRole('button', { name: 'Set Visual Bias to +15' }));
    expect(panel('log').getByTestId('log-bias').textContent).toBe('Visual Bias set to +15');
    goto('Settings');
    fireEvent.click(panel('settings').getByLabelText('Visual')); // the Bias field shows the current cue type's
    const bias = panel('settings').getAllByLabelText(/^Bias/).find((x) => (x as HTMLInputElement).value === '15')!; // the Visual Bias
    fireEvent.input(bias, { target: { value: '3' } });
    goto('Log');
    expect(panel('log').getByRole('button', { name: 'Set Visual Bias to +15' })).toBeTruthy(); // changed again, so the link is back
  });

  it('names the Both cue type as Audio & Visual on the Bias button, drawn as a text link', () => {
    const cues = { interval: 500, beeps: 5, flashMs: 120, latencyMs: 0, noFlash: null, mode: 'both' as const };
    const picked = { seed: 0x7369, frames: P + 9, shift: 9, changes: [] as string[] };
    mount(withLog([entry({ cues, identification: { candidates: 167, nearestSeed: 0x7369, nearestDistance: 9, nearestUnit: 'frames', level: 5, picked } })]));
    goto('Log');
    const b = panel('log').getByRole('button', { name: 'Set Audio & Visual Bias to -9' });
    expect(b.className).toBe('textlink');
  });

  it('suggests no Bias for an entry with no picked candidate or no cue type', () => {
    const cues = { interval: 500, beeps: 5, flashMs: 120, latencyMs: 0, noFlash: null, mode: 'visual' as const };
    const picked = { seed: 0x788c, frames: P - 15, shift: -15, changes: [] as string[] };
    const base = { candidates: 26, nearestSeed: 0x788c, nearestDistance: 15, nearestUnit: 'frames' as const, level: 5 };
    for (const e of [
      entry({ cues, identification: { ...base, nearest: picked } }), // nearest, not picked
      entry({ identification: { ...base, picked } }), // an entry from before cue types
    ]) {
      cleanup();
      mount(withLog([e]));
      goto('Log');
      expect(panel('log').queryByTestId('log-bias')).toBeNull();
    }
  });

  it('lists saved entries newest first with the target, timing and result', () => {
    mount(withLog([entry(), entry({ id: 'e2', at: '2026-02-01T00:00:00.000Z', outcome: { shiny: false, notes: 'missed by 3' }, aim: null, identification: { candidates: 54, nearestSeed: 0x2354, nearestDistance: 9, level: 5 } })]));
    goto('Log');
    const r = rows();
    expect(r).toHaveLength(2);
    expect(r[0]!.textContent).toContain('Not shiny');
    expect(r[0]!.textContent).toContain('missed by 3');
    expect(r[0]!.textContent).toContain('54 candidates, 9 seed steps away'); // an older entry: no unit means seed steps
    expect(r[1]!.textContent).toContain('08m 02s 27FSeed F500');
    expect(r[1]!.textContent).toContain(`Frame ${frameFor(4500, DEFAULT_PLAN)}Offset ${offsetMs(P, DEFAULT_PLAN)}`);
    expect(r[1]!.textContent).toContain('pending');
  });

  it('names every column, the one with the edit and delete buttons too (an empty header fails the table once a row is open)', () => {
    mount(withLog([entry()]));
    goto('Log');
    const heads = panel('log').getAllByRole('columnheader').map((h) => h.textContent!);
    expect(heads).toHaveLength(8);
    expect(heads.every((t) => t.trim() !== '')).toBe(true);
    expect(heads[7]).toBe('Actions');
  });

  it('keeps each play time, pair and tag in one piece so a narrow window wraps between them, not inside them', () => {
    const picked = { seed: 0x3546, berry: 'Salac' as const, frames: P + 9, shift: 9, changes: [] };
    mount(withLog([entry({ identification: { candidates: 31, nearestSeed: 0x3546, nearestDistance: 9, nearestUnit: 'frames', level: 5, picked } })]));
    goto('Log');
    const whole = [...rows()[0]!.querySelectorAll('.nw')].map((e) => e.textContent);
    expect(whole).toContain('08m 02s 27F'); // the target time
    expect(whole).toContain(`Frame ${frameFor(4500, DEFAULT_PLAN)}`);
    expect(whole).toContain(`Offset ${offsetMs(P, DEFAULT_PLAN)}`);
    expect(whole).toContain('Seed F500');
    expect(whole).toContain('Mudkip');
    expect(whole).toContain('XX:00');
    expect(whole).toContain(formatPlayTime(P + 9)); // the picked play time
    expect(whole).toContain('(+9 frames, late)');
  });

  it('shows the picked candidate with how many frames off it was, and the option changes it needed', () => {
    const picked = { seed: 0x7338, frames: P + 62, shift: 62, changes: ['Sound → Stereo'] };
    mount(withLog([entry({ identification: { candidates: 34, nearestSeed: 0x73b6, nearestDistance: 384, level: 5, picked } })]));
    goto('Log');
    const text = rows()[0]!.textContent!;
    expect(text).toContain(`picked 7338 · ${formatPlayTime(P + 62)}(+62 frames, late)`);
    expect(text).toContain('Sound → Stereo');
    expect(text).toContain('34 candidates');
    expect(text).not.toContain('384 away');
  });
  it('shows a pick without an aimed time as just the seed, and a negative offset with a minus', () => {
    mount(withLog([
      entry({ id: 'p1', identification: { candidates: 3, nearestSeed: null, nearestDistance: null, level: 5, picked: { seed: 0x2354, frames: null, shift: null, changes: [] } } }),
      entry({ id: 'p2', at: '2026-02-01T00:00:00.000Z', identification: { candidates: 3, nearestSeed: null, nearestDistance: null, level: 5, picked: { seed: 0x2354, frames: P - 5, shift: -5, changes: [] } } }),
    ]));
    goto('Log');
    expect(rows()[0]!.textContent).toContain(`picked 2354 · ${formatPlayTime(P - 5)}(-5 frames, early)`);
    expect(rows()[1]!.textContent).toContain('picked 2354');
    expect(rows()[1]!.textContent).not.toContain('frames');
  });
  it('an entry measured in frames says frames, and a candidate with no play time shows its distance in seed steps', () => {
    mount(withLog([
      entry({ id: 'u1', identification: { candidates: 5, nearestSeed: 0x2354, nearestDistance: 20, nearestUnit: 'frames', level: 5 } }),
      entry({ id: 'u2', at: '2026-02-01T00:00:00.000Z', identification: { candidates: 3, nearestSeed: null, nearestDistance: null, level: 5, picked: { seed: 0xf4ff, frames: null, shift: null, changes: [] } } }),
    ]));
    goto('Log');
    expect(rows()[1]!.textContent).toContain('5 candidates, 20 frames away');
    expect(rows()[0]!.textContent).toContain('picked F4FF');
    expect(rows()[0]!.textContent).toContain('1 seed step away'); // F500 is 1 step from F4FF
  });
  it('says frame, candidate and seed step in the singular for a count of 1', () => {
    const one = (shift: number, candidates: number, distance: number) => entry({ id: `s${shift}`, at: `2026-02-0${Math.abs(shift) + 1}T00:00:00.000Z`, identification: { candidates, nearestSeed: 0x788c, nearestDistance: distance, nearestUnit: 'frames' as const, level: 5, picked: { seed: 0x788c, frames: P + shift, shift, changes: [] } } });
    mount(withLog([one(1, 1, 1), one(-1, 1, 1), one(2, 2, 2), entry({ id: 'n1', at: '2026-03-01T00:00:00.000Z', identification: { candidates: 1, nearestSeed: 0x2354, nearestDistance: 1, nearestUnit: 'frames', level: 5 } })]));
    goto('Log');
    const text = rows().map((r) => r.textContent!);
    expect(text.some((t) => t.includes('(+1 frame, late)') && t.includes('1 candidate') && !t.includes('1 candidates'))).toBe(true);
    expect(text.some((t) => t.includes('(-1 frame, early)'))).toBe(true);
    expect(text.some((t) => t.includes('(+2 frames, late)') && t.includes('2 candidates'))).toBe(true);
    expect(text.some((t) => t.includes('1 candidate, 1 frame away'))).toBe(true);
  });
  it('with no pick it shows the nearest candidate, its berry and how far it is, and says when it is the aimed seed', () => {
    const nearest = { seed: 0xf500, berry: 'Ganlon' as const, frames: P + 4, shift: 4, changes: [] };
    mount(withLog([
      entry({ id: 'n1', identification: { candidates: 32, nearestSeed: 0xf500, nearestDistance: 0, level: 5, nearest } }),
      entry({ id: 'n2', at: '2026-02-01T00:00:00.000Z', identification: { candidates: 32, nearestSeed: 0x7338, nearestDistance: 9, level: 5, nearest: { ...nearest, seed: 0x7338, changes: ['Frame type → 5'] } } }),
    ]));
    goto('Log');
    const hit = rows()[1]!.textContent!; // newest first
    expect(hit).toContain(`nearest F500 · ${formatPlayTime(P + 4)}(+4 frames, late)`);
    expect(hit).toContain('Ganlon');
    expect(hit).not.toContain('away'); // the offset in frames is shown, so no seed distance as well
    expect(hit).toContain('32 candidates');
    const miss = rows()[0]!.textContent!;
    expect(miss).toContain('nearest 7338');
    expect(miss).toContain('Frame type → 5');
  });

  it('puts the date, time, starter, clock, target and seed, and frame and offset each on their own line, and says nothing early or late for an exact hit', () => {
    const picked = { seed: 0xf500, frames: P, shift: 0, changes: [] };
    mount(withLog([entry({ outcome: { shiny: null, notes: 'Lv 5, Mild\n26/15/13/17/15/15' }, identification: { candidates: 1, nearestSeed: 0xf500, nearestDistance: 0, nearestUnit: 'frames', level: 5, picked } })]));
    goto('Log');
    const cells = [...rows()[0]!.children] as HTMLElement[];
    const lines = (c: HTMLElement) => [...c.querySelectorAll(':scope > div')].map((d) => d.textContent);
    expect(lines(cells[0]!)).toHaveLength(2);
    expect(lines(cells[1]!)).toEqual(['TID 17070', 'SID 2128']);
    expect(lines(cells[2]!)).toEqual(['Mudkip', 'XX:00']);
    expect(lines(cells[3]!)).toEqual(['08m 02s 27F', 'Seed F500']);
    expect(lines(cells[4]!)).toEqual([`Frame ${frameFor(4500, DEFAULT_PLAN)}`, `Offset ${offsetMs(P, DEFAULT_PLAN)}`, expect.stringMatching(/Bias -?\d+$/)]);
    expect(cells[5]!.querySelector('.notes')!.textContent).toBe('Lv 5, Mild\n26/15/13/17/15/15');
    expect(cells[6]!.textContent).toContain('(exact frame)');
    expect(cells[6]!.textContent).not.toMatch(/early|late/);
  });

  it('leaves out the TID and SID line only for an entry made with no TID known', () => {
    const none = { ...R, tid: 0, sid: 0 };
    mount(withLog([
      entry({ id: 'a', at: '2026-01-02T00:00:00.000Z', character: none, idFrame: null }),
      entry({ id: 'b', at: '2026-01-01T00:00:00.000Z', character: none }), // a real TID of 0 has its frame
    ]));
    goto('Log');
    expect(rows()[0]!.textContent).not.toMatch(/TID|SID/);
    expect(rows()[1]!.textContent).toContain('TID 0SID 0');
  });

  it('shows the Bias the entry was run with, with no cue type name', () => {
    const cues = { interval: 500, beeps: 5, flashMs: 100, latencyMs: 0, noFlash: false };
    mount(withLog([
      entry({ id: 'a', at: '2026-01-03T00:00:00.000Z', constants: { ...DEFAULT_PLAN, biasFrames: 3 }, cues: { ...cues, mode: 'audio', audioLatencyMs: 0 } }),
      entry({ id: 'b', at: '2026-01-02T00:00:00.000Z', constants: { ...DEFAULT_PLAN, biasFrames: -2 }, cues: { ...cues, mode: 'both', audioLatencyMs: 0 } }),
      entry({ id: 'c', at: '2026-01-01T00:00:00.000Z', constants: { ...DEFAULT_PLAN, biasFrames: 0 }, cues }),
    ]));
    goto('Log');
    const timing = rows().map((r) => (r.children[4] as HTMLElement).textContent ?? '');
    expect(timing[0]).toMatch(/Offset \d+Bias \+3$/);
    expect(timing[1]).toMatch(/Offset \d+Bias -2$/);
    expect(timing[2]).toMatch(/Offset \d+Bias 0$/);
  });

  it('counts the attempts at the top right of the card', () => {
    mount(withLog([entry({ id: 'a' })]));
    goto('Log');
    expect(document.querySelector('[data-testid="log-count"]')!.textContent).toBe('1 attempt');
    cleanup();
    mount(withLog([entry({ id: 'a' }), entry({ id: 'b', at: '2026-01-03T00:00:00.000Z' })]));
    goto('Log');
    expect(document.querySelector('[data-testid="log-count"]')!.textContent).toBe('2 attempts');
  });

  it('shows no timing when the idFrame was not known', () => {
    mount(withLog([entry({ idFrame: null })]));
    goto('Log');
    expect(rows()[0]!.children[4]!.textContent).toBe('-');
  });

  it('editing the result to Shiny and back saves each change', () => {
    const store = withLog([entry()]);
    mount(store);
    goto('Log');
    fireEvent.click(within(rows()[0]!).getByRole('button', { name: 'edit' }));
    fireEvent.click(screen.getByLabelText('Shiny'));
    fireEvent.input(screen.getByLabelText('Notes'), { target: { value: 'Salac!' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.queryByTestId('editor')).toBeNull();
    expect(rows()[0]!.textContent).toContain('Salac!');
    expect((store.dump().log as Attempt[])[0]!.outcome).toEqual({ shiny: true, notes: 'Salac!' });
    fireEvent.click(within(rows()[0]!).getByRole('button', { name: 'edit' }));
    fireEvent.click(screen.getByLabelText('Not shiny'));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  });

  it('Cancel leaves the entry alone', () => {
    mount(withLog([entry()]));
    goto('Log');
    fireEvent.click(within(rows()[0]!).getByRole('button', { name: 'edit' }));
    fireEvent.click(screen.getByLabelText('Shiny'));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(rows()[0]!.textContent).toContain('pending');
  });

  it('delete asks first, and keeping cancels it', () => {
    const store = withLog([entry(), entry({ id: 'e2' })]);
    mount(store);
    goto('Log');
    fireEvent.click(within(rows()[0]!).getByRole('button', { name: 'delete' }));
    fireEvent.click(within(rows()[0]!).getByRole('button', { name: 'keep' }));
    expect(rows()).toHaveLength(2);
    fireEvent.click(within(rows()[0]!).getByRole('button', { name: 'delete' }));
    fireEvent.click(within(rows()[0]!).getByRole('button', { name: 'confirm delete' }));
    expect(rows()).toHaveLength(1);
    expect((store.dump().log as Attempt[])).toHaveLength(1);
  });

  it('the confirm state keeps the same two slots: confirm first, keep where delete was, and no edit button', () => {
    mount(withLog([entry()]));
    goto('Log');
    const names = () => within(rows()[0]!).getAllByRole('button').map((b) => b.getAttribute('aria-label') ?? b.textContent);
    expect(names()).toEqual(['edit', 'delete']);
    fireEvent.click(within(rows()[0]!).getByRole('button', { name: 'delete' }));
    expect(names()).toEqual(['confirm delete', 'keep']); // a quick double click on delete lands on keep
    fireEvent.click(within(rows()[0]!).getByRole('button', { name: 'keep' }));
    expect(names()).toEqual(['edit', 'delete']);
  });

  describe('export and import', () => {
    const importFile = async (text: string) => {
      const input = screen.getByLabelText('Import file') as HTMLInputElement;
      const file = new File([text], 'log.json', { type: 'application/json' });
      Object.defineProperty(input, 'files', { value: [file], configurable: true });
      await act(async () => { fireEvent.change(input); await new Promise((r) => setTimeout(r, 20)); });
    };

    it('Export builds the file from the log and offers it as a download', () => {
      const blobs: Blob[] = [];
      vi.stubGlobal('URL', { createObjectURL: (b: Blob) => { blobs.push(b); return 'blob:x'; }, revokeObjectURL: () => {} });
      const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
      mount(withLog([entry()]));
      goto('Log');
      fireEvent.click(panel('log').getByRole('button', { name: 'Export JSON' }));
      expect(click).toHaveBeenCalledTimes(1);
      expect(blobs).toHaveLength(1);
      expect(screen.getByTestId('log-message').textContent).toBe('Exported 1 entry.');
      return blobs[0]!.text().then((t) => expect(JSON.parse(t)).toMatchObject({ format: LOG_FORMAT, version: 1, attempts: [{ id: 'e1' }] }));
    });

    it('Import merges a file, and importing it again adds nothing', async () => {
      const store = memoryStore();
      mount(store);
      goto('Log');
      const file = serializeLog([entry(), entry({ id: 'e2', at: '2026-03-01T00:00:00.000Z' })]);
      await importFile(file);
      expect(screen.getByTestId('log-message').textContent).toBe('Imported 2 new entries.');
      expect(rows()).toHaveLength(2);
      expect((store.dump().log as Attempt[]).map((a) => a.id)).toEqual(['e1', 'e2']);
      await importFile(file);
      expect(screen.getByTestId('log-message').textContent).toBe('Imported 0 new entries, 2 already in the log.');
      expect(rows()).toHaveLength(2);
    });

    it('a bad file is refused with a message and nothing changes', async () => {
      const store = withLog([entry()]);
      mount(store);
      goto('Log');
      const before = JSON.stringify(store.dump());
      for (const text of ['nonsense', JSON.stringify({ format: LOG_FORMAT, version: 1, attempts: [{ id: 'x' }] })]) {
        await importFile(text);
        expect(screen.getByTestId('log-message').textContent).toMatch(/Nothing was changed\.$/);
        expect(rows()).toHaveLength(1);
      }
      expect(JSON.stringify(store.dump())).toBe(before);
    });
  });

  describe('storage problems', () => {
    const junk = { id: 'old', what: 'is this' };
    it('entries that cannot be read are kept, shown, exported before anything else, and survive a save', () => {
      const store = withLog([entry(), junk]);
      mount(store);
      goto('Log');
      expect(screen.getByTestId('unusable').textContent).toContain('1 saved entry could not be read');
      expect(rows()).toHaveLength(1);
      // A change to the log writes the unreadable entry back too.
      fireEvent.click(within(rows()[0]!).getByRole('button', { name: 'edit' }));
      fireEvent.click(screen.getByLabelText('Not shiny'));
      fireEvent.click(screen.getByRole('button', { name: 'Save' }));
      expect(store.dump().log).toEqual([expect.objectContaining({ id: 'e1' }), junk]);
      // Discarding needs a second click.
      fireEvent.click(screen.getByRole('button', { name: 'Discard…' }));
      expect(store.dump().log).toHaveLength(2);
      fireEvent.click(screen.getByRole('button', { name: 'Yes, discard them' }));
      expect(screen.queryByTestId('unusable')).toBeNull();
      expect(store.dump().log).toEqual([expect.objectContaining({ id: 'e1' })]);
    });

    it('exports the unreadable entries as they are', async () => {
      const blobs: Blob[] = [];
      vi.stubGlobal('URL', { createObjectURL: (b: Blob) => { blobs.push(b); return 'blob:x'; }, revokeObjectURL: () => {} });
      vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
      mount(withLog([junk]));
      goto('Log');
      fireEvent.click(screen.getByRole('button', { name: 'Export unreadable entries' }));
      expect(JSON.parse(await blobs[0]!.text())).toEqual([junk]);
    });

    it('a save that fails says so, offers Export, and tags the title bar', async () => {
      const store: KeyValueStore = { getItem: () => null, setItem: () => { throw new Error('quota'); } };
      mount(store);
      goto('Log');
      expect(screen.queryByTestId('save-problem')).toBeNull();
      // Any change to the log tries to save.
      await act(async () => { fireEvent.change(screen.getByLabelText('Import file'), { target: { files: [new File([serializeLog([entry()])], 'a.json')] } }); await new Promise((r) => setTimeout(r, 20)); });
      await waitFor(() => expect(screen.getByTestId('save-problem').textContent).toContain('could not be saved'));
      expect(document.querySelector('.titlebar .tag.warn')!.textContent).toBe('log not saved');
      expect(rows()).toHaveLength(1); // still there in memory, to export
    });

    it('unreadable storage is reported at once and is never overwritten', () => {
      let v: string | null = '{not json';
      const store: KeyValueStore = { getItem: () => v, setItem: (_k, s) => { v = s; } };
      mount(store);
      goto('Log');
      expect(screen.getByTestId('save-problem').textContent).toContain('unreadable');
      expect(v).toBe('{not json'); // untouched by loading
    });
  });

  it('keeps the log across a reload', () => {
    const store = memoryStore();
    const a = mount(withLogStore(store));
    function withLogStore(s: KeyValueStore) { s.setItem(STORAGE_KEY, JSON.stringify({ log: [entry()] })); return s; }
    goto('Log');
    expect(rows()).toHaveLength(1);
    a.unmount();
    mount(store);
    goto('Log');
    expect(rows()).toHaveLength(1);
  });
});

describe('Log header help', () => {
  it('the Identified column has a tip about raising or lowering Bias', () => {
    mount(withLog([entry()]));
    goto('Log');
    const tip = within(document.getElementById('panel-log')!).getAllByRole('note').find((n) => /raise Bias in Settings/.test(n.getAttribute('aria-label') ?? ''));
    expect(tip).toBeDefined();
  });
});

describe('hooks from Run and Identify', () => {
  let clock = 1000;
  let frameCb: ((t: number) => void) | null = null;
  beforeEach(() => {
    clock = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => clock);
    vi.stubGlobal('requestAnimationFrame', (f: (t: number) => void) => { frameCb = f; return 1; });
    vi.stubGlobal('cancelAnimationFrame', () => { frameCb = null; });
  });
  const TECH: Technique = { ...DEFAULT_TECHNIQUE, windowMinutes: [8, 8], maxRisk: 'high' };
  const type = (el: HTMLElement, v: string) => fireEvent.input(el, { target: { value: v } });

  async function armAndFinish(store: KeyValueStore, targets: number[] = [P], technique: Technique = TECH) {
    render(<App store={store} planRunner={fixedPlanRunner(targets).runner} technique={technique} reducedMotion={false} />);
    const run = panel('run');
    for (const ch of Array.from('ＺＺＺＧＧ')) fireEvent.click(run.getByLabelText(ch));
    fireEvent.click(run.getByLabelText('Mudkip'));
    fireEvent.click(run.getByText('Continue to Start →'));
    fireEvent.click(run.getByRole('button', { name: 'Start' }));
    type(run.getByLabelText('TID (read from the game)'), '17070');
    type(run.getByLabelText('SID (optional)'), '2128');
    fireEvent.click(run.getByText(/^Use frame 4500/));
    await waitFor(() => expect(document.querySelectorAll('[data-testid=targets] tbody tr').length).toBeGreaterThan(0), { timeout: 20_000 });
    fireEvent.click([...document.querySelectorAll('[data-testid=targets] tbody tr')].find((tr) => tr.children[0]!.textContent === '08m 02s 27F')!);
    fireEvent.click(screen.getByTestId('use-target'));
    fireEvent.click(run.getByRole('button', { name: 'Commit to target' }));
    // Run the clock past the target so the armed view reaches its Done card.
    const T = targetForPlay(P, 4500, DEFAULT_PLAN);
    clock = 1000 + T + 2000;
    act(() => { const f = frameCb; frameCb = null; f?.(clock); });
    await waitFor(() => expect(screen.getByTestId('done').textContent).toContain('Done. Log this attempt'));
    return run;
  }

  describe('after the timer ends', () => {
    const tabDisabled = (name: string) => (screen.getByRole('tab', { name }) as HTMLButtonElement).disabled;
    it('opens the other tabs, shows DONE and offers no Pick a different target or Start over', async () => {
      const run = await armAndFinish(memoryStore());
      for (const name of ['Calculator', 'Identify', 'Log', 'Settings']) expect(tabDisabled(name)).toBe(false);
      expect(run.getByText('DONE').textContent).toBe('DONE');
      expect(run.queryByText('COMMITTED')).toBeNull();
      expect(run.queryByRole('button', { name: 'Pick a different target' })).toBeNull();
      expect(run.queryByRole('button', { name: /Start over/ })).toBeNull();
      expect(run.queryByRole('button', { name: 'Back to the Plan' })).toBeNull();
      expect((run.getByRole('button', { name: 'New attempt' }) as HTMLButtonElement).disabled).toBe(false);
    });
    it('names the aimed seed and its nature on the Done card', async () => {
      await armAndFinish(memoryStore());
      expect(screen.getByTestId('done-aim').textContent).toMatch(/^[0-9A-F]{4}$/);
      expect(screen.getByTestId('done').textContent).toMatch(/Target \d\dm \d\ds \d\dF · [0-9A-F]{4} · [A-Za-z]+\./);
    });
    it('keeps the Done card when you visit another tab and come back', async () => {
      const run = await armAndFinish(memoryStore());
      goto('Log');
      goto('Run');
      expect(screen.getByTestId('done').textContent).toContain('Done. Log this attempt');
      expect((run.getByRole('button', { name: 'Add to log' }) as HTMLButtonElement).disabled).toBe(false);
    });
    it('New attempt asks first while the attempt is not in the log, and Keep this attempt cancels', async () => {
      const run = await armAndFinish(memoryStore());
      fireEvent.click(run.getByRole('button', { name: 'New attempt' }));
      expect(run.getByText(/isn't in the log yet/).textContent).toBe("This attempt isn't in the log yet. Start a new one anyway?");
      fireEvent.click(run.getByRole('button', { name: 'Keep this attempt' }));
      expect(screen.getByTestId('done').textContent).toContain('Done. Log this attempt');
      expect(run.queryByText(/isn't in the log yet/)).toBeNull();
      fireEvent.click(run.getByRole('button', { name: 'New attempt' }));
      fireEvent.click(run.getByRole('button', { name: 'Yes, new attempt' }));
      expect(screen.queryByTestId('done')).toBeNull();
      expect(document.querySelector('[data-step=plan]')!.className).toContain('active'); // back at the Plan step
    });
    it('offers "Haven\'t saved yet? Pick a later target" until the attempt is logged, then hides it', async () => {
      const run = await armAndFinish(memoryStore());
      expect(screen.getByTestId('not-saved').textContent).toBe("Haven't saved yet? Pick a later target");
      fireEvent.click(run.getByRole('button', { name: 'Add to log' }));
      expect(screen.queryByTestId('not-saved')).toBeNull();
    });
    it('deleting the logged entry in the Log tab makes the Done card unlogged again', async () => {
      const run = await armAndFinish(memoryStore());
      fireEvent.click(run.getByRole('button', { name: 'Add to log' }));
      expect(screen.queryByTestId('not-saved')).toBeNull();
      goto('Log');
      fireEvent.click(within(rows()[0]!).getByRole('button', { name: 'delete' }));
      fireEvent.click(within(rows()[0]!).getByRole('button', { name: 'confirm delete' }));
      goto('Run');
      expect(screen.getByTestId('not-saved')).toBeTruthy();
      expect((run.getByRole('button', { name: 'Add to log' }) as HTMLButtonElement).disabled).toBe(false);
      expect(run.queryByTestId('to-identify')).toBeNull();
    });
    it('does not put a live region on the Done card, since the announcer says it once', async () => {
      await armAndFinish(memoryStore());
      expect(screen.getByTestId('done').getAttribute('role')).toBeNull();
      expect(screen.getByTestId('announcer').textContent).toBe('Done. Add this attempt to the log.');
    });
    it('the link goes back to the Target step with the stopwatch and TID kept, and locks the tabs', async () => {
      const run = await armAndFinish(memoryStore());
      fireEvent.click(screen.getByTestId('not-saved'));
      expect(screen.queryByTestId('done')).toBeNull();
      expect(document.querySelector('[data-testid=armed]')).toBeNull();
      expect(document.querySelector('[data-step=target]')!.className).toContain('active');
      expect(document.querySelector('[data-step=tid]')!.textContent).toContain('TID 17070');
      expect(tabDisabled('Settings')).toBe(true);
      expect(run.queryByRole('button', { name: 'Add to log' })).toBeNull();
    });
    it('a later target picked after "Haven\'t saved yet" becomes the aim Identify and the log entry use', async () => {
      const LATER = playTimeFrames(9, 2, 27);
      const store = memoryStore();
      const run = await armAndFinish(store, [P, LATER], { ...TECH, windowMinutes: [8, 10] });
      fireEvent.click(screen.getByTestId('not-saved'));
      await waitFor(() => expect(document.querySelectorAll('[data-testid=targets] tbody tr').length).toBeGreaterThan(1), { timeout: 20_000 });
      fireEvent.click([...document.querySelectorAll('[data-testid=targets] tbody tr')].find((tr) => tr.children[0]!.textContent === '09m 02s 27F')!);
      fireEvent.click(screen.getByTestId('use-target'));
      fireEvent.click(run.getByRole('button', { name: 'Commit to target' }));
      clock = 1000 + targetForPlay(LATER, 4500, DEFAULT_PLAN) + 2000;
      act(() => { const f = frameCb; frameCb = null; f?.(clock); });
      await waitFor(() => expect(screen.getByTestId('done').textContent).toContain('Done. Log this attempt'));
      fireEvent.click(run.getByRole('button', { name: 'Add to log' }));
      expect((store.dump().log as Attempt[])[0]!.aim).toMatchObject({ frames: LATER });
      goto('Identify');
      expect(panel('identify').getByTestId('aim-source').textContent).toContain('F500');
    }, 30_000);
    it('New attempt starts over at once when the attempt is logged', async () => {
      const store = memoryStore();
      const run = await armAndFinish(store);
      fireEvent.click(run.getByRole('button', { name: 'Add to log' }));
      fireEvent.click(run.getByRole('button', { name: 'New attempt' }));
      expect(run.queryByText(/isn't in the log yet/)).toBeNull();
      expect(screen.queryByTestId('done')).toBeNull();
      expect(store.dump().log).toHaveLength(1);
    });
  });

  it('Done offers Add to log, once, and the entry appears in the Log tab with the aim', async () => {
    const store = memoryStore();
    const run = await armAndFinish(store);
    const add = run.getByRole('button', { name: 'Add to log' }) as HTMLButtonElement;
    fireEvent.click(add);
    expect(add.disabled).toBe(true);
    expect(add.textContent).toBe('Added to the log');
    goto('Log');
    expect(rows()).toHaveLength(1);
    expect(rows()[0]!.textContent).toContain('ＺＺＺＧＧ');
    expect(rows()[0]!.textContent).toContain('08m 02s 27F');
    expect(rows()[0]!.textContent).toContain('pending');
    expect(rows()[0]!.textContent).toContain(`Frame ${frameFor(4500, DEFAULT_PLAN)}Offset ${offsetMs(P, DEFAULT_PLAN)}`);
    const saved = (store.dump().log as Attempt[])[0]!;
    expect(saved).toMatchObject({ idFrame: 4500, character: { tid: 17070, sid: 2128 }, cues: { interval: 500, beeps: 8 } });
  });

  it('offers the Identify tab on the Done card only once the attempt is logged, and the Log tab once the identification is', async () => {
    const store = memoryStore();
    const run = await armAndFinish(store);
    expect(run.queryByTestId('to-identify')).toBeNull();
    fireEvent.click(run.getByRole('button', { name: 'Add to log' }));
    fireEvent.click(run.getByRole('button', { name: 'Identify the Jirachi →' }));
    expect(screen.getByRole('tab', { name: 'Identify' }).getAttribute('aria-selected')).toBe('true');
    const id = panel('identify');
    expect(id.queryByTestId('open-log')).toBeNull();
    fireEvent.change(screen.getByLabelText('Nature'), { target: { value: 'Mild' } });
    type(id.getByLabelText('Level'), '5');
    ['HP', 'Atk', 'Def', 'SpA', 'SpD', 'Spe'].forEach((x, i) => type(id.getByLabelText(x), String([26, 15, 13, 17, 15, 15][i])));
    await waitFor(() => expect((id.getByRole('button', { name: 'Log without a candidate' }) as HTMLButtonElement).disabled).toBe(false), { timeout: 20_000 });
    fireEvent.click(id.getByRole('button', { name: 'Log without a candidate' }));
    const added = id.getByRole('button', { name: 'Added ✓' }) as HTMLButtonElement;
    expect(added.disabled).toBe(true);
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    const entries = (store.dump().log as Attempt[]).length;
    await act(async () => { added.click(); }); // a native click, which a disabled button ignores
    expect(store.dump().log).toHaveLength(entries); // no duplicate
    fireEvent.click(id.getByRole('button', { name: 'Open the Log →' }));
    expect(screen.getByRole('tab', { name: 'Log' }).getAttribute('aria-selected')).toBe('true');
    fireEvent.click(rows()[0]!.querySelector('.row-actions button:last-child')!); // delete
    fireEvent.click(panel('log').getByRole('button', { name: 'confirm delete' }));
    goto('Identify');
    expect((id.getByRole('button', { name: 'Log without a candidate' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('an identification with the same aim attaches to that attempt, and a near result is noted on it', async () => {
    const store = memoryStore();
    const run = await armAndFinish(store);
    fireEvent.click(run.getByRole('button', { name: 'Add to log' }));
    const aim = (store.dump().log as Attempt[])[0]!.aim!;
    // Enter the stats of the aimed seed itself so a candidate is at distance 0.
    const { spreadOf } = await import('../src/core/jirachi');
    const { statsAt, NO_EVS } = await import('../src/core/identify');
    const { natureIndex } = await import('../src/core/natures');
    const s = spreadOf(aim.seed);
    goto('Identify'); // the tabs are open again once the Run is done
    const id = panel('identify');
    fireEvent.change(screen.getByLabelText('Nature'), { target: { value: s.nature } });
    type(id.getByLabelText('Level'), '50');
    statsAt(s.ivs, NO_EVS, natureIndex(s.nature), 50).forEach((v, i) => type(id.getByLabelText(['HP', 'Atk', 'Def', 'SpA', 'SpD', 'Spe'][i]!), String(v)));
    // Add to log waits for the play times, which say how near each candidate is in time.
    await waitFor(() => expect((id.getByRole('button', { name: 'Log without a candidate' }) as HTMLButtonElement).disabled).toBe(false), { timeout: 20_000 });
    fireEvent.click(id.getByRole('button', { name: 'Log without a candidate' }));
    expect(id.getByText(/Added to the attempt with this aim/).textContent).toBe('Added to the attempt with this aim.');
    const log = store.dump().log as Attempt[];
    expect(log).toHaveLength(1); // attached, not a second entry
    expect(log[0]!.identification).toMatchObject({ nearestSeed: aim.seed, nearestDistance: 0, nearestUnit: 'frames', level: 50 });
    goto('Log');
    expect(rows()[0]!.textContent).toContain('nearest F500');
    expect(rows()[0]!.textContent).toContain('(exact frame)');
    // The identified Jirachi is the aimed shiny seed, so the result is filled in and the notes say what was entered.
    expect(log[0]!.outcome.shiny).toBe(true);
    expect(log[0]!.outcome.notes).toMatch(/^Lv 50, /);
    expect(rows()[0]!.textContent).toContain('Shiny');
  });

  it('an identification made after New attempt keeps the remembered TID, SID and Frame', async () => {
    const store = memoryStore();
    const run = await armAndFinish(store); // not logged, so New attempt asks first
    fireEvent.click(run.getByRole('button', { name: 'New attempt' }));
    fireEvent.click(run.getByRole('button', { name: 'Yes, new attempt' }));
    const { spreadOf } = await import('../src/core/jirachi');
    const { statsAt, NO_EVS } = await import('../src/core/identify');
    const { natureIndex } = await import('../src/core/natures');
    const s = spreadOf(0xf500);
    goto('Identify');
    const id = panel('identify');
    fireEvent.change(screen.getByLabelText('Nature'), { target: { value: s.nature } });
    type(id.getByLabelText('Level'), '50');
    statsAt(s.ivs, NO_EVS, natureIndex(s.nature), 50).forEach((v, i) => type(id.getByLabelText(['HP', 'Atk', 'Def', 'SpA', 'SpD', 'Spe'][i]!), String(v)));
    await waitFor(() => expect((id.getByRole('button', { name: 'Log without a candidate' }) as HTMLButtonElement).disabled).toBe(false), { timeout: 20_000 });
    fireEvent.click(id.getByRole('button', { name: 'Log without a candidate' }));
    const log = store.dump().log as Attempt[];
    expect(log).toHaveLength(1);
    expect(log[0]).toMatchObject({ idFrame: 4500, character: { tid: 17070, sid: 2128 } }); // not 0, 0 and null
    goto('Log');
    expect(rows()[0]!.textContent).toContain(`Frame ${frameFor(4500, DEFAULT_PLAN)}Offset ${offsetMs(P, DEFAULT_PLAN)}`);
  });

  it('an identification with no matching attempt becomes a new entry', async () => {
    const store = memoryStore();
    store.setItem(STORAGE_KEY, JSON.stringify({ lastIds: { frame: 4500, tid: 17070, sid: 2128 } })); // a Run read the TID, and aimed nothing
    mount(store);
    goto('Identify');
    const id = panel('identify');
    fireEvent.change(screen.getByLabelText('Nature'), { target: { value: 'Mild' } });
    type(id.getByLabelText('Level'), '5');
    ['HP', 'Atk', 'Def', 'SpA', 'SpD', 'Spe'].forEach((s, i) => type(id.getByLabelText(s), String([26, 15, 13, 17, 15, 15][i])));
    await waitFor(() => expect((id.getByRole('button', { name: 'Log without a candidate' }) as HTMLButtonElement).disabled).toBe(false), { timeout: 20_000 });
    fireEvent.click(id.getByRole('button', { name: 'Log without a candidate' }));
    expect(id.getByText(/Added to the log as a new entry/).textContent).toBe('Added to the log as a new entry.');
    const log = store.dump().log as Attempt[];
    expect(log).toHaveLength(1);
    expect(log[0]).toMatchObject({ aim: null, identification: { candidates: 54, level: 5 } });
    // None of the 54 candidates is shiny, so the result is known without being typed in.
    expect(log[0]!.outcome).toEqual({ shiny: false, notes: 'Lv 5, Mild\n26/15/13/17/15/15' });
    goto('Log');
  });
});
