// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import { App } from '../src/app';
import { formatPlayTime, hex4, type Character, type Clock } from '../src/core/checksum';
import { NO_EVS, findCandidates, loggedResult, playTimesFor, statsAt } from '../src/core/identify';
import { spreadOf } from '../src/core/jirachi';
import { natureIndex } from '../src/core/natures';
import { NOTHING_SEEN } from '../src/core/nudge';
import { OUTCOMES, START_OPTIONS, bestNudgeAt, DEFAULT_TECHNIQUE, type Technique } from '../src/core/planner';
import { playTimeFrames } from '../src/core/checksum';
import { Identify } from '../src/ui/identify';
import type { DerivedOutcome, Identification } from '../src/core/attemptlog';
import type { KeyValueStore } from '../src/state/persist';
import { fixedPlanRunner } from './support/fixed-plan';
import { fakeLayout } from './fake-layout';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const memoryStore = (): KeyValueStore => { let v: string | null = null; return { getItem: () => v, setItem: (_k, s) => { v = s; } }; };
const R: Character = {
  name: '\uFF3A\uFF3A\uFF3A\uFF27\uFF27', gender: 'Boy', tid: 17070, sid: 2128, clock: 'XX:00', starter: 'Mudkip',
  seenZigzagoon: false, seenWurmple: false, seenWingull: false,
  textSpeed: 'Fast', battleScene: 'Off', battleStyle: 'Set', sound: 'Stereo', buttonMode: 'L=A', frameType: 2,
};
const P_TYPED = playTimeFrames(8, 3, 0) + 62;
const obs = (n: number) => within(screen.getByRole('group', { name: `Observation ${n}` }));
const type = (el: HTMLElement, v: string) => fireEvent.input(el, { target: { value: v } });
function fillFive(n = 1) {
  const o = obs(n);
  type(o.getByLabelText('Level'), '5');
  fireEvent.change(o.getByLabelText('Nature'), { target: { value: 'Mild' } });
  ['HP', 'Atk', 'Def', 'SpA', 'SpD', 'Spe'].forEach((s, i) => type(o.getByLabelText(s), String([26, 15, 13, 17, 15, 15][i])));
}
const rows = () => [...document.querySelectorAll('[data-testid=candidates] tbody tr')] as HTMLElement[];
const mount = (extra: Partial<Parameters<typeof Identify>[0]> = {}, store = memoryStore()) =>
  render(<Identify store={store} character={R} hasIds={true} lastAim={null} {...extra} />);

/** Clicks the candidate row with this seed, as the player does to pick it. */
/** The row chosen for Log candidate: the one nearest the aim until another is clicked. */
const tinted = () => rows().filter((x) => x.classList.contains('sel'));
const pick = (hex: string) => fireEvent.click(rows().find((x) => x.children[0]!.textContent === hex)!);

describe('Identify tab', () => {
  it('keeps every field when several are edited before the page redraws', () => {
    mount();
    const o = obs(1);
    // Fire all six stat edits back to back, with no redraw between them (as a paste or autofill can).
    const inputs = ['HP', 'Atk', 'Def', 'SpA', 'SpD', 'Spe'].map((s) => o.getByLabelText(s));
    inputs.forEach((el, i) => { (el as HTMLInputElement).value = String([26, 15, 13, 17, 15, 15][i]); el.dispatchEvent(new Event('input', { bubbles: true })); });
    fireEvent.change(o.getByLabelText('Nature'), { target: { value: 'Mild' } });
    expect(rows()).toHaveLength(54);
  });

  it('starts empty and asks for the stats', () => {
    mount();
    expect(screen.getByTestId('identify-intro').textContent).toContain('Enter the stats of the Jirachi');
    expect(screen.queryByTestId('candidates')).toBeNull(); // no Candidates card until there are stats
  });

  it('keeps the EVs folded away until one is set', () => {
    mount();
    const evs = () => document.querySelector('details.evs') as HTMLDetailsElement;
    expect(evs().open).toBe(false);
    expect((within(evs()).getByLabelText('HP EV') as HTMLInputElement).value).toBe('0'); // still there for typing, unset
    type(screen.getByLabelText('HP EV'), '4');
    expect(evs().open).toBe(true);
  });

  it('reproduces 54 candidates, 31 with Salac, for level 5 Mild 26/15/13/17/15/15', () => {
    mount();
    fillFive();
    expect(rows()).toHaveLength(54);
    const seeds = rows().map((r) => r.children[0]!.textContent);
    expect(seeds).toContain('2354');
    expect(rows().find((r) => r.children[0]!.textContent === '2354')!.children[2]!.textContent).toBe('Ganlon');
  });

  it('the berry filter trims the list', () => {
    mount();
    fillFive();
    fireEvent.click(screen.getByLabelText('Salac'));
    expect(rows()).toHaveLength(31);
    expect(rows().every((r) => r.children[2]!.textContent === 'Salac')).toBe(true);
    fireEvent.click(screen.getByLabelText('Ganlon'));
    expect(rows()).toHaveLength(23);
    fireEvent.click(screen.getByLabelText('Any'));
    expect(rows()).toHaveLength(54);
  });

  it('a second observation keeps only the seeds that match both', () => {
    mount();
    fillFive();
    fireEvent.click(screen.getByRole('button', { name: /add a second observation/ }));
    const o = obs(2);
    expect((o.getByLabelText('Level') as HTMLInputElement).value).toBe('10'); // a different level from the first, to separate the seeds
    type(o.getByLabelText('Level'), '10');
    '42/26/23/30/25/26'.split('/').forEach((v, i) => type(o.getByLabelText(['HP', 'Atk', 'Def', 'SpA', 'SpD', 'Spe'][i]!), v));
    expect(rows().map((r) => r.children[0]!.textContent)).toEqual(['1720']);
    fireEvent.click(within(screen.getByRole('group', { name: 'Observation 2' })).getByRole('button', { name: 'remove' }));
    expect(rows()).toHaveLength(54);
  });

  it('settles on its play times with a berry filter set (no redraw loop)', async () => {
    mount();
    fillFive();
    fireEvent.click(screen.getByLabelText('Salac'));
    const pending = () => rows().filter((r) => r.children[5]!.textContent === '...').length;
    await waitFor(() => expect(pending()).toBe(0));
    const html = document.querySelector('[data-testid=candidates]')!.innerHTML;
    // A loop would blank the column again on every redraw, so sample it for a while.
    for (let i = 0; i < 10; i++) { await new Promise((r) => setTimeout(r, 10)); expect(pending()).toBe(0); }
    expect(document.querySelector('[data-testid=candidates]')!.innerHTML).toBe(html);
  });

  it('explains a bad entry and a result with no seed', () => {
    mount();
    type(obs(1).getByLabelText('HP'), '26');
    expect(screen.getByRole('alert').textContent).toMatch(/Observation 1: Every stat/); // the other five are still 0
    ['Atk', 'Def', 'SpA', 'SpD', 'Spe'].forEach((s) => type(obs(1).getByLabelText(s), '1'));
    expect(screen.getByRole('alert').textContent).toMatch(/Observation 1: Choose the nature/); // stats are fine, nature is required
    expect(screen.queryByTestId('none')).toBeNull();
    fireEvent.change(obs(1).getByLabelText('Nature'), { target: { value: 'Hardy' } });
    expect(screen.getByTestId('none').textContent).toMatch(/No seed gives these stats/);
  });

  it('prefills the second observation with the first one\'s nature', () => {
    mount();
    fireEvent.change(obs(1).getByLabelText('Nature'), { target: { value: 'Mild' } });
    fireEvent.click(screen.getByRole('button', { name: /add a second observation/ }));
    expect((obs(2).getByLabelText('Nature') as HTMLSelectElement).value).toBe('Mild');
  });

  describe('near-target check', () => {
    it('defaults to the last finished target, and a typed seed replaces it', () => {
      mount({ lastAim: { seed: 0xf500, frames: playTimeFrames(8, 2, 27), options: START_OPTIONS, seen: NOTHING_SEEN } });
      fillFive();
      expect(screen.getByTestId('aim-source').textContent).toContain('Using F500, the last finished target (08m 02s 27F)');
      type(screen.getByLabelText('Seed (hex)'), '2354');
      type(screen.getByLabelText('Seed (hex)'), 'F5');
      expect(screen.getByTestId('aim-source').textContent).toContain('Using F500, the last finished target'); // 2 digits is not a seed
      type(screen.getByLabelText('Seed (hex)'), '2354');
      expect(screen.getByTestId('aim-source').textContent).toBe('Using 2354 (typed).');
      expect(tinted().map((x) => x.children[0]!.textContent)).toEqual(['2354']);
    });

    it('has no Hit window, luck figure, support tag or status sentence: the nearest row is chosen', () => {
      mount({ lastAim: { seed: 0xf500, frames: 1, options: START_OPTIONS, seen: NOTHING_SEEN } });
      fillFive();
      type(screen.getByLabelText('Seed (hex)'), '2354');
      expect(screen.queryByTestId('near-status')).toBeNull();
      expect(screen.queryByLabelText('Hit window')).toBeNull();
      expect(screen.queryByTestId('luck')).toBeNull();
      expect(document.body.textContent).not.toContain('supported');
      expect(document.body.textContent).not.toContain('Nearest to');
      expect(tinted()).toHaveLength(1);
    });

    describe('by time, once the play times are known', () => {
      const P = playTimeFrames(8, 3, 0);
      const f500 = spreadOf(0xf500);
      const own = () => {
        fireEvent.change(obs(1).getByLabelText('Nature'), { target: { value: f500.nature } });
        type(obs(1).getByLabelText('Level'), '5');
        statsAt(f500.ivs, NO_EVS, natureIndex(f500.nature), 5).forEach((v, i) => type(obs(1).getByLabelText(['HP', 'Atk', 'Def', 'SpA', 'SpD', 'Spe'][i]!), String(v)));
      };
      const lastAim = { seed: 0xf500, frames: P, options: START_OPTIONS, seen: NOTHING_SEEN };
      // F500's best time is 62 frames after the aimed time; no other candidate has a play time.
      const runner = { done: Promise.resolve([{ seed: 0xf500, frames: P + 62, changes: [] }]), cancel: () => {} };
      it('tints the nearest row once the play times are in, with the shift in its play time column', async () => {
        mount({ lastAim, timesRunner: (() => runner) as never });
        own();
        await waitFor(() => expect(tinted().map((x) => x.children[0]!.textContent)).toEqual(['F500']));
        expect(tinted()[0]!.children[5]!.textContent).toContain('(+62)');
        expect(screen.queryByTestId('near-status')).toBeNull();
      });
      it('says it is checking while the play times are on their way, and uses seed steps if the search fails', async () => {
        mount({ lastAim, timesRunner: (() => ({ done: new Promise(() => {}), cancel: () => {} })) as never });
        own();
        expect(screen.getByTestId('near-status').textContent).toContain('Checking play times');
        cleanup();
        mount({ lastAim, timesRunner: (() => ({ done: Promise.reject(new Error('boom')), cancel: () => {} })) as never });
        own();
        await waitFor(() => expect(screen.queryByTestId('near-status')).toBeNull());
        expect(tinted()).toHaveLength(1); // measured in seed steps instead
      });
      it('chooses only the one row nearest the aimed time', async () => {
        const cs = findCandidates([{ level: 5, stats: [26, 15, 13, 17, 15, 15], evs: NO_EVS, nature: 'Mild' }]);
        const times = [{ seed: cs[0]!.seed, frames: P + 30, changes: [] }, { seed: cs[1]!.seed, frames: P - 5, changes: [] }, { seed: cs[2]!.seed, frames: P + 6, changes: [] }];
        mount({ lastAim, timesRunner: (() => ({ done: Promise.resolve(times), cancel: () => {} })) as never });
        fillFive();
        const hex = (n: number) => n.toString(16).toUpperCase().padStart(4, '0');
        await waitFor(() => expect(tinted()).toHaveLength(1));
        expect(tinted()[0]!.children[0]!.textContent).toBe(hex(cs[1]!.seed));
      });
      it('scrolls the candidates box to the nearest row when it is out of view, and leaves the view alone once a row is clicked', async () => {
        const restore = fakeLayout(40); // only the first row fits
        try {
          const cs = findCandidates([{ level: 5, stats: [26, 15, 13, 17, 15, 15], evs: NO_EVS, nature: 'Mild' }]);
          const times = [{ seed: cs[0]!.seed, frames: P + 30, changes: [] }, { seed: cs[1]!.seed, frames: P - 5, changes: [] }, { seed: cs[2]!.seed, frames: P + 6, changes: [] }];
          mount({ lastAim, timesRunner: (() => ({ done: Promise.resolve(times), cancel: () => {} })) as never });
          fillFive();
          const box = () => document.querySelector<HTMLElement>('[aria-label="Candidates"]')!;
          await waitFor(() => expect(tinted()).toHaveLength(1));
          await waitFor(() => expect(box().scrollTop).toBe(20)); // the second row ends at 60 and the box at 40: just enough to show it
        } finally { restore(); }
      });
      it('does not scroll for a row that was clicked', async () => {
        const restore = fakeLayout(40);
        try {
          const cs = findCandidates([{ level: 5, stats: [26, 15, 13, 17, 15, 15], evs: NO_EVS, nature: 'Mild' }]);
          const times = [{ seed: cs[0]!.seed, frames: P + 30, changes: [] }, { seed: cs[1]!.seed, frames: P - 5, changes: [] }, { seed: cs[2]!.seed, frames: P + 6, changes: [] }];
          mount({ lastAim, timesRunner: (() => ({ done: Promise.resolve(times), cancel: () => {} })) as never });
          fillFive();
          pick(cs[2]!.seed.toString(16).toUpperCase().padStart(4, '0')); // clicked before the times arrive
          await waitFor(() => expect(tinted()).toHaveLength(1));
          expect(tinted()[0]!.children[0]!.textContent).toBe(cs[2]!.seed.toString(16).toUpperCase().padStart(4, '0'));
          await act(async () => { await new Promise((r) => setTimeout(r, 50)); }); // let effects run
          expect(document.querySelector<HTMLElement>('[aria-label="Candidates"]')!.scrollTop).toBe(0);
        } finally { restore(); }
      });
    });

    describe('suggested Bias', () => {
      const P = playTimeFrames(8, 3, 0);
      const f500 = spreadOf(0xf500);
      const own = () => {
        fireEvent.change(obs(1).getByLabelText('Nature'), { target: { value: f500.nature } });
        type(obs(1).getByLabelText('Level'), '5');
        statsAt(f500.ivs, NO_EVS, natureIndex(f500.nature), 5).forEach((v, i) => type(obs(1).getByLabelText(['HP', 'Atk', 'Def', 'SpA', 'SpD', 'Spe'][i]!), String(v)));
      };
      const aim = (extra: object = {}) => ({ seed: 0xf500, frames: P, options: START_OPTIONS, seen: NOTHING_SEEN, bias: 4, mode: 'audio' as const, ...extra });
      const early = (by: number) => ({ done: Promise.resolve([{ seed: 0xf500, frames: P - by, changes: [] }]), cancel: () => {} });
      const bias = (byMode = { visual: 0, audio: 4, both: 0 }) => ({ byMode, apply: vi.fn() });
      /** Waits for the near check, then picks F500 the way the player does. */
      const ready = async () => { await waitFor(() => expect(tinted().length).toBe(1)); pick('F500'); };

      it('asks for a row first, then says how early the picked candidate was and offers the Bias that would have fixed it', async () => {
        const b = bias();
        mount({ lastAim: aim(), bias: b, timesRunner: (() => early(10)) as never });
        own();
        await waitFor(() => expect(tinted().length).toBe(1));
        expect(screen.queryByTestId('bias-hint')).toBeNull();
        expect(screen.getByTestId('bias-hint-ask').textContent).toBe('Click a row for a Bias suggestion.');
        pick('F500');
        expect(screen.queryByTestId('bias-hint-ask')).toBeNull();
        expect(screen.getByTestId('bias-hint').textContent).toContain('The candidate you picked was 10 frames early.');
        const link = screen.getByRole('button', { name: 'Set Audio Bias to +14' });
        expect(link.className).toBe('textlink');
        expect(link.getAttribute('title')).toBe('It was +4 for this attempt');
        expect(screen.getByTestId('bias-hint').textContent).not.toContain('Try');
        fireEvent.click(link);
        expect(b.apply).toHaveBeenCalledWith('audio', 14);
        pick('F500'); // a second click keeps the pick, and the line stays
        expect(screen.getByTestId('bias-hint')).toBeTruthy();
      });
      it('lowers the Bias for a late save, and says so instead of offering a button when it is already set', async () => {
        mount({ lastAim: aim({ bias: 0 }), bias: bias(), timesRunner: (() => early(-9)) as never });
        own();
        await ready();
        expect(screen.getByTestId('bias-hint').textContent).toContain('9 frames late');
        expect(screen.getByRole('button', { name: 'Set Audio Bias to -9' })).toBeTruthy();
        cleanup();
        mount({ lastAim: aim({ bias: 0 }), bias: bias({ visual: 0, audio: -9, both: 0 }), timesRunner: (() => early(-9)) as never });
        own();
        await ready();
        expect(screen.getByTestId('bias-hint').textContent).toContain('No Bias change needed: your Audio Bias is already -9.');
        expect(screen.getByTestId('bias-hint').classList.contains('mute')).toBe(true);
        expect(screen.queryByRole('button', { name: /Set Audio Bias/ })).toBeNull();
      });
      it('says nothing for a Run that did not remember its Bias', async () => {
        const { seed, frames, options, seen } = aim();
        const old = { seed, frames, options, seen };
        mount({ lastAim: old, bias: bias(), timesRunner: (() => early(10)) as never });
        own();
        await ready();
        expect(screen.queryByTestId('bias-hint')).toBeNull();
        expect(screen.queryByTestId('bias-hint-ask')).toBeNull();
      });
      it('suggests for a picked candidate however far from the aim', async () => {
        mount({ lastAim: aim(), bias: bias(), timesRunner: (() => early(62)) as never });
        own();
        await ready();
        expect(screen.getByTestId('bias-hint').textContent).toContain('62 frames early');
        expect(screen.getByRole('button', { name: 'Set Audio Bias to +66' })).toBeTruthy();
      });
      it('keeps the line, saying so, when the picked candidate was on the aimed time (the table does not move)', async () => {
        mount({ lastAim: aim(), bias: bias(), timesRunner: (() => early(0)) as never });
        own();
        await ready();
        expect(screen.queryByTestId('bias-hint')).toBeNull();
        expect(screen.getByTestId('bias-hint-ask').textContent).toContain('on the aimed time');
      });
    });

    it('says so when there is no aim', () => {
      mount();
      fillFive();
      expect(screen.getByTestId('aim-source').textContent).toContain('No aimed seed yet');
      expect(screen.queryByTestId('near-status')).toBeNull();
    });
  });

  describe('play times', () => {
    const f500 = spreadOf(0xf500);
    const own = () => {
      fireEvent.change(obs(1).getByLabelText('Nature'), { target: { value: f500.nature } });
      type(obs(1).getByLabelText('Level'), '5');
      statsAt(f500.ivs, NO_EVS, natureIndex(f500.nature), 5).forEach((v, i) => type(obs(1).getByLabelText(['HP', 'Atk', 'Def', 'SpA', 'SpD', 'Spe'][i]!), String(v)));
    };
    it('lists the play times of each candidate for the Run character', async () => {
      mount();
      own();
      const expected = playTimesFor(R, [0xf500], false, 50);
      const first = expected.slice(0, 3).map((t) => formatPlayTime(t.frames)).join(', ') + (expected.length > 3 ? ` +${expected.length - 3} more` : '');
      await waitFor(() => {
        const r = rows().find((x) => x.children[0]!.textContent === 'F500')!;
        expect(r.children[5]!.textContent).toBe(first);
      });
      expect(expected.length).toBeGreaterThan(0);
    });
    describe('around the aimed time', () => {
      const P = playTimeFrames(8, 3, 0);
      const stub = () => {
        const jobs: { near?: number | undefined }[] = [];
        const runner = (job: { seeds: number[]; near?: number | undefined }) => {
          jobs.push(job);
          return { done: Promise.resolve([{ seed: 0xf500, frames: P + 62, changes: [] }, { seed: 0xf500, frames: P + 62 + 3599, changes: ['Frame type → 5'] }]), cancel: () => {} };
        };
        return { jobs, runner: runner as never };
      };
      it('asks for the times nearest the last finished target and shows how far each is from it', async () => {
        const { jobs, runner } = stub();
        mount({ timesRunner: runner, lastAim: { seed: 0xf500, frames: P, options: START_OPTIONS, seen: NOTHING_SEEN } });
        own();
        await waitFor(() => expect(f500Cell()).toContain('(+62)'));
        expect(jobs[0]!.near).toBe(P);
        // The default range is 5s of the aim: the time a minute away is counted, not listed.
        expect(f500Cell()).toBe(`${formatPlayTime(P + 62)} (+62) · 1 outside 5s`);
        fireEvent.click(screen.getByLabelText('All'));
        expect(f500Cell()).toBe(`${formatPlayTime(P + 62)} (+62), ${formatPlayTime(P + 62 + 3599)} (+3661, Frame type → 5)`);
      });
      it('keeps every candidate with a play time, greys and moves down those out of range, and counts them', async () => {
        const { runner } = stub();
        mount({ timesRunner: runner, lastAim: { seed: 0xf500, frames: P - 400, options: START_OPTIONS, seen: NOTHING_SEEN } });
        own();
        await waitFor(() => expect(f500Cell()).toContain('(+462)'));
        expect(screen.getByTestId('candidate-count').textContent).toMatch(/^0 of 1 candidate\b/); // only F500 has times, and it is out of the default 5s
        fireEvent.click(screen.getByLabelText('5s'));
        const f500 = rows().find((x) => x.children[0]!.textContent === 'F500')!;
        expect(f500).toBeDefined(); // stays, greyed, so the table does not change height
        expect(f500.classList.contains('far')).toBe(true);
        expect(screen.queryByTestId('none-in-range')).toBeNull(); // the status line already says nothing is near
        expect(screen.getByTestId('candidate-count').textContent).toMatch(/^0 of 1 candidate\b/);
        fireEvent.click(screen.getByLabelText('1m'));
        expect(screen.getByTestId('candidate-count').textContent).toMatch(/^1 candidate\b/); // all in range: just the total
        expect(f500Cell()).toBe(`${formatPlayTime(P + 62)} (+462) · 1 outside 1m`);
      });
      it('says which play time the near check uses, only when it is measuring by time', async () => {
        const { runner } = stub();
        mount({ timesRunner: runner, lastAim: { seed: 0xf500, frames: P, options: START_OPTIONS, seen: NOTHING_SEEN } });
        own();
        await waitFor(() => expect(f500Cell()).toContain('(+62)'));
        const note = () => document.body.textContent!;
        expect(note()).toContain('The near check uses the time with the fewest option changes, because a plan that was followed needs none.');
        cleanup();
        mount({ timesRunner: runner as never, lastAim: null });
        own();
        await waitFor(() => expect(rows().length).toBeGreaterThan(0));
        expect(note()).not.toContain('The near check uses');
      });
      it('names the option changes of a play time', async () => {
        const { runner } = stub();
        mount({ timesRunner: runner, lastAim: { seed: 0xf500, frames: P, options: START_OPTIONS, seen: NOTHING_SEEN } });
        own();
        await waitFor(() => expect(f500Cell()).toContain('(+62)'));
        fireEvent.click(screen.getByLabelText('All'));
        await waitFor(() => expect(f500Cell()).toContain('Frame type → 5'));
        expect(f500Cell()).not.toContain('1 changes');
      });
      const f500Row = () => rows().find((x) => x.children[0]!.textContent === 'F500')!;
      const mountPicking = () => {
        const { runner } = stub();
        const onAddLog = vi.fn<(found: Identification, aim: unknown, derived: DerivedOutcome) => { attached: boolean }>(() => ({ attached: false }));
        mount({ timesRunner: runner, onAddLog, lastAim: { seed: 0xf500, frames: P, options: START_OPTIONS, seen: NOTHING_SEEN } });
        own();
        return onAddLog;
      };
      const logRow = () => { fireEvent.click(f500Row()); fireEvent.click(screen.getByTestId('log-candidate')); }; // click the candidate, then Log candidate under the table
      it('Log candidate logs the chosen candidate (the nearest until another is clicked) with its offset and changes, and Log without a candidate logs none', async () => {
        const onAddLog = mountPicking();
        await waitFor(() => expect(f500Cell()).toContain('(+62)'));
        expect((screen.getByTestId('log-candidate') as HTMLButtonElement).disabled).toBe(false); // the nearest candidate is chosen already
        expect(screen.getByTestId('log-candidate').textContent).toBe('Log candidate F500');
        expect(rows().every((r) => r.querySelector('button') === null)).toBe(true); // the rows hold no buttons
        logRow();
        expect(screen.getByTestId('log-candidate').textContent).toBe('Added ✓');
        expect(onAddLog.mock.calls[0]![0]).toMatchObject({ picked: { seed: 0xf500, frames: P + 62, shift: 62, changes: [] } });
        fireEvent.click(screen.getByRole('button', { name: 'Log without a candidate' }));
        expect(onAddLog.mock.calls[1]![0].picked).toBeUndefined();
        const held = screen.getAllByRole('button', { name: 'Added ✓' }) as HTMLButtonElement[];
        expect(held).toHaveLength(2);
        expect(held.every((b) => b.disabled)).toBe(true);
        const berry = f500Row().children[2]!.textContent!;
        fireEvent.click(screen.getByLabelText(berry)); // what would be logged changed, so it can be logged again
        await waitFor(() => expect((screen.getByTestId('log-candidate') as HTMLButtonElement).disabled).toBe(false));
      });
      it('shows Open the Log only after logging in this identification, and not again once a new Run starts', async () => {
        const { runner } = stub();
        const props = {
          store: memoryStore(), character: R, hasIds: true, timesRunner: runner, onOpenLog: vi.fn(),
          onAddLog: vi.fn(() => ({ attached: false })), lastAim: { seed: 0xf500, frames: P, options: START_OPTIONS, seen: NOTHING_SEEN },
        };
        const r = render(<Identify {...props} runKey={1} />);
        own();
        await waitFor(() => expect(f500Cell()).toContain('(+62)'));
        expect(screen.queryByTestId('open-log')).toBeNull();
        fireEvent.click(screen.getByRole('button', { name: 'Log without a candidate' }));
        expect(screen.getByTestId('open-log')).toBeTruthy();
        r.rerender(<Identify {...props} runKey={2} />); // the next Run, with the same aim
        expect(screen.queryByTestId('open-log')).toBeNull();
      });
      it('keeps what was logged held through a new Run and a new aim, so starting over cannot log it twice', async () => {
        const { runner } = stub();
        const aim = { seed: 0xf500, frames: P, options: START_OPTIONS, seen: NOTHING_SEEN };
        const props = { store: memoryStore(), character: R, hasIds: true, timesRunner: runner, onAddLog: vi.fn(() => ({ attached: false })) };
        const r = render(<Identify {...props} lastAim={aim} runKey={1} />);
        own();
        await waitFor(() => expect(f500Cell()).toContain('(+62)'));
        logRow();
        fireEvent.click(screen.getByRole('button', { name: 'Log without a candidate' }));
        r.rerender(<Identify {...props} lastAim={aim} runKey={null} />); // started over
        r.rerender(<Identify {...props} lastAim={{ ...aim, seed: 0x3d60 }} runKey={2} />); // committed to another target, then abandoned
        await waitFor(() => expect(screen.getByTestId('log-candidate').textContent).toBe('Added ✓'));
        expect(screen.getAllByRole('button', { name: 'Added ✓' })).toHaveLength(2);
      });
      it('still holds what was logged after a reload, until Clear', async () => {
        const { runner } = stub();
        const props = { character: R, hasIds: true, timesRunner: runner, lastAim: { seed: 0xf500, frames: P, options: START_OPTIONS, seen: NOTHING_SEEN }, onAddLog: vi.fn(() => ({ attached: false, id: 'x' })) };
        const store = memoryStore();
        const a = render(<Identify {...props} store={store} />);
        own();
        await waitFor(() => expect(f500Cell()).toContain('(+62)'));
        logRow();
        fireEvent.click(screen.getByRole('button', { name: 'Log without a candidate' }));
        a.unmount();
        render(<Identify {...props} store={store} />);
        await waitFor(() => expect(screen.getByTestId('log-candidate').textContent).toBe('Added ✓'));
        expect(screen.getAllByRole('button', { name: 'Added ✓' })).toHaveLength(2);
        fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
        own();
        await waitFor(() => expect(f500Cell()).toContain('(+62)'));
        expect(screen.queryByRole('button', { name: 'Added ✓' })).toBeNull();
      });
      it('works out play times with the character the aim was made with, unless another seed is typed', async () => {
        const jobs: Character[] = [];
        const who = { name: R.name, gender: R.gender, starter: R.starter, clock: R.clock, tid: R.tid, sid: R.sid, frame: 4500 };
        const later: Character = { ...R, tid: 1, sid: 2, starter: 'Torchic' };
        render(<Identify store={memoryStore()} character={later} hasIds={true}
          lastAim={{ seed: 0xf500, frames: P, options: START_OPTIONS, seen: NOTHING_SEEN, who }}
          timesRunner={(job) => { jobs.push(job.character); return { done: new Promise(() => {}), cancel: () => {} }; }} />);
        own();
        await waitFor(() => expect(jobs.at(-1)).toMatchObject({ tid: R.tid, sid: R.sid, starter: 'Mudkip' }));
        type(screen.getByLabelText('Seed (hex)'), '3D60');
        await waitFor(() => expect(jobs.at(-1)).toMatchObject({ tid: 1, sid: 2, starter: 'Torchic' }));
      });
      it('without a candidate, the log records the nearest candidate with its play time, and works out the result and notes', async () => {
        const onAddLog = mountPicking();
        await waitFor(() => expect(f500Cell()).toContain('(+62)'));
        fireEvent.click(screen.getByRole('button', { name: 'Log without a candidate' }));
        const [found, , derived] = onAddLog.mock.calls[0]!;
        expect(found.picked).toBeUndefined();
        expect(found.nearest).toMatchObject({ seed: 0xf500, berry: f500.berry, frames: P + 62, shift: 62, changes: [] });
        expect(found).toMatchObject({ nearestSeed: 0xf500, nearestDistance: 62, nearestUnit: 'frames' }); // frames, not seed steps
        const cands = findCandidates([{ level: 5, stats: statsAt(f500.ivs, NO_EVS, natureIndex(f500.nature), 5) as never, evs: NO_EVS, nature: f500.nature }]);
        expect(derived.shiny).toBe(loggedResult(cands, null));
        expect(derived.notes).toBe(`Lv 5, ${f500.nature}\n${statsAt(f500.ivs, NO_EVS, natureIndex(f500.nature), 5).join('/')}`); // the Identified column shows the berry
      });
      it('with a candidate, the result follows it and the notes leave the berry to the Identified column', async () => {
        const onAddLog = mountPicking();
        await waitFor(() => expect(f500Cell()).toContain('(+62)'));
        logRow();
        const [found, , derived] = onAddLog.mock.calls[0]!;
        expect(found.picked).toMatchObject({ seed: 0xf500, berry: f500.berry });
        expect(derived.shiny).toBe(true); // F500 is one of the nine shiny seeds
        expect(derived.notes).not.toContain(f500.berry);
      });
      it('records no nearest play time without the Run ids', () => {
        const onAddLog = vi.fn<(found: Identification, aim: unknown, derived: DerivedOutcome) => { attached: boolean }>(() => ({ attached: false }));
        mount({ hasIds: false, onAddLog, lastAim: { seed: 0xf500, frames: P, options: START_OPTIONS, seen: NOTHING_SEEN } });
        own();
        fireEvent.click(screen.getByRole('button', { name: 'Log without a candidate' }));
        expect(onAddLog.mock.calls[0]![0].nearest).toBeUndefined();
        expect(onAddLog.mock.calls[0]![0].nearestSeed).not.toBeNull();
      });
      it('typing the seed that was last armed logs the same aim as leaving the box empty', async () => {
        const { runner } = stub();
        const onAddLog = vi.fn<(found: Identification, aim: unknown, derived: DerivedOutcome) => { attached: boolean }>(() => ({ attached: false }));
        const lastAim = { seed: 0xf500, frames: P, options: START_OPTIONS, seen: NOTHING_SEEN };
        mount({ timesRunner: runner, onAddLog, lastAim });
        own();
        type(screen.getByLabelText('Seed (hex)'), 'F500');
        await waitFor(() => expect(f500Cell()).toContain('(+62)')); // measured against the Run's aimed time
        fireEvent.click(screen.getByRole('button', { name: 'Log without a candidate' }));
        const [found, aim] = onAddLog.mock.calls[0]!;
        expect(found.nearest).toMatchObject({ seed: 0xf500, shift: 62 });
        expect(aim).toEqual(lastAim); // so the entry has an aim to match its shift, and can attach to the attempt
      });
      it('a typed seed that was never armed has no aim to log', async () => {
        const { runner } = stub();
        const onAddLog = vi.fn<(found: Identification, aim: unknown, derived: DerivedOutcome) => { attached: boolean }>(() => ({ attached: false }));
        mount({ timesRunner: runner, onAddLog, lastAim: { seed: 0x1234, frames: P, options: START_OPTIONS, seen: NOTHING_SEEN } });
        own();
        type(screen.getByLabelText('Seed (hex)'), 'F500');
        await waitFor(() => expect(f500Cell()).toBe(`${formatPlayTime(P + 62)}, ${formatPlayTime(P + 62 + 3599)} (Frame type → 5)`));
        fireEvent.click(screen.getByRole('button', { name: 'Log without a candidate' }));
        expect(onAddLog.mock.calls[0]![1]).toBeNull();
        expect(onAddLog.mock.calls[0]![0].nearest?.shift).toBeNull();
      });
      it('shows plain times when the aimed seed is a typed one, as there is no aimed time for it', async () => {
        const { jobs, runner } = stub();
        mount({ timesRunner: runner, lastAim: { seed: 0x1234, frames: P, options: START_OPTIONS, seen: NOTHING_SEEN } });
        own();
        type(screen.getByLabelText('Seed (hex)'), 'F500');
        await waitFor(() => expect(f500Cell()).toBe(`${formatPlayTime(P + 62)}, ${formatPlayTime(P + 62 + 3599)} (Frame type → 5)`));
        expect(jobs.at(-1)!.near).toBeUndefined();
      });
    });
    const f500Cell = () => rows().find((x) => x.children[0]!.textContent === 'F500')!.children[5]!.textContent;
    describe('Add to log waits for fresh data', () => {
      const addButton = () => screen.getByRole('button', { name: 'Log without a candidate' }) as HTMLButtonElement;
      const spy = () => vi.fn<(found: Identification, aim: unknown, derived: DerivedOutcome) => { attached: boolean }>(() => ({ attached: false }));
      it('is off while the list is catching up with a number being typed', async () => {
        mount({ hasIds: false, onAddLog: spy() });
        fillFive();
        expect(addButton().disabled).toBe(false);
        type(obs(1).getByLabelText('HP'), '2'); // nothing matches yet, the old list stays up for a moment
        expect(addButton().disabled).toBe(true);
        await waitFor(() => expect(screen.queryByRole('button', { name: 'Log without a candidate' })).toBeNull());
      });
      it('is off while the play times are still coming in, even with a typed aim', async () => {
        let finish: (r: unknown) => void = () => {};
        const runner = () => ({ done: new Promise((res) => { finish = res; }), cancel: () => {} });
        const onAddLog = spy();
        mount({ timesRunner: runner as never, onAddLog, lastAim: null });
        own();
        type(screen.getByLabelText('Seed (hex)'), 'F500'); // no armed time, so the near check is not by time
        expect(addButton().disabled).toBe(true);
        expect(addButton().title).toMatch(/play times/);
        await act(async () => { finish([{ seed: 0xf500, frames: P_TYPED, changes: [] }]); });
        await waitFor(() => expect(addButton().disabled).toBe(false));
        fireEvent.click(addButton());
        expect(onAddLog.mock.calls[0]![0].picked).toBeUndefined();
        expect(onAddLog.mock.calls[0]![0].nearest?.frames).toBe(P_TYPED); // the time is there, not null
      });
      it('works at once when there are no ids to wait for', () => {
        mount({ hasIds: false, onAddLog: spy() });
        fillFive();
        expect(addButton().disabled).toBe(false);
      });
    });
    it('counts the candidates in range of the total, and just the total when all are in range', async () => {
      const have = new Set([0x2354, 0x02f9]);
      const runner = (job: { seeds: number[] }) => ({
        done: Promise.resolve(job.seeds.filter((x) => have.has(x)).map((seed) => ({ seed, frames: 1000 + seed, changes: [] }))),
        cancel: () => {},
      });
      mount({ timesRunner: runner as never, lastAim: { seed: 0x2354, frames: 1000 + 0x2354, options: START_OPTIONS, seen: NOTHING_SEEN } });
      fillFive();
      await waitFor(() => expect(screen.getByTestId('candidate-count').textContent).toMatch(/^1 of 2 candidates/)); // 02F9 is minutes away
      fireEvent.click(screen.getByLabelText('All'));
      expect(screen.getByTestId('candidate-count').textContent).toMatch(/^2 candidates/);
    });
    describe('with an approximate save time and no aimed time', () => {
      const NEAR = playTimeFrames(8, 2, 0);
      // 2354 has a time just after 8:02 and one 40 minutes later, 02F9 only has a time 30 minutes later.
      const timesFor = (seed: number) => seed === 0x2354 ? [NEAR + 600, NEAR + 3600 * 40] : seed === 0x02f9 ? [NEAR + 3600 * 30] : [];
      const mountApprox = (jobs: { near?: number }[] = []) => {
        const runner = (job: { seeds: number[]; near?: number }) => {
          jobs.push({ ...(job.near === undefined ? {} : { near: job.near }) });
          return { done: Promise.resolve(job.seeds.flatMap((seed) => timesFor(seed).map((frames) => ({ seed, frames, changes: [] as string[] })))), cancel: () => {} };
        };
        mount({ timesRunner: runner as never });
        fillFive();
      };
      it('offers the fields, and only while there is no aimed time', async () => {
        mountApprox();
        await waitFor(() => expect(rows()).toHaveLength(2));
        expect(screen.getByLabelText('Approximate save time')).toBeTruthy();
        expect((screen.getByLabelText('Range (minutes either side)') as HTMLInputElement).value).toBe('10');
        cleanup();
        mount({ lastAim: { seed: 0x2354, frames: NEAR, options: START_OPTIONS, seen: NOTHING_SEEN }, timesRunner: ((job: { seeds: number[] }) => ({ done: Promise.resolve(job.seeds.map((seed) => ({ seed, frames: NEAR, changes: [] as string[] }))), cancel: () => {} })) as never });
        fillFive();
        expect(screen.queryByLabelText('Approximate save time')).toBeNull();
      });
      it('asks the scan for the times nearest it, and with nothing typed asks for none', async () => {
        const jobs: { near?: number }[] = [];
        mountApprox(jobs);
        await waitFor(() => expect(rows()).toHaveLength(2));
        expect(jobs.at(-1)).toEqual({});
        type(screen.getByLabelText('Approximate save time'), '8:02');
        await waitFor(() => expect(jobs.at(-1)).toEqual({ near: NEAR }));
      });
      it('keeps the rows with a time inside the range first, greys the others, and counts what is outside', async () => {
        mountApprox();
        await waitFor(() => expect(rows()).toHaveLength(2));
        type(screen.getByLabelText('Approximate save time'), '8:02');
        await waitFor(() => expect(screen.getByTestId('candidate-count').textContent).toMatch(/^1 of 2 candidates/));
        expect(rows()[0]!.children[0]!.textContent).toBe('2354');
        expect(rows()[0]!.classList.contains('far')).toBe(false);
        expect(rows()[0]!.textContent).toContain('1 outside 10m');
        expect(rows()[1]!.classList.contains('far')).toBe(true);
        type(screen.getByLabelText('Range (minutes either side)'), '60');
        await waitFor(() => expect(screen.getByTestId('candidate-count').textContent).toMatch(/^2 candidates/)); // a 60 minute range takes in 02F9's time 30 minutes out
      });
      it('does not call a half typed time an error, but a wrong one is', async () => {
        mountApprox();
        const field = screen.getByLabelText('Approximate save time');
        type(field, '8:0');
        expect(screen.queryByText(/Use minutes or minutes:seconds/)).toBeNull();
        type(field, 'soon');
        expect(screen.getByText(/Use minutes or minutes:seconds/)).toBeTruthy();
      });
    });
    it('hides candidates with no play time once the scan is in, and a note says how many', async () => {
      // 54 candidates for level 5 Mild 26/15/13/17/15/15, and only 2354 and 02F9 have a play time.
      const have = new Set([0x2354, 0x02f9]);
      const runner = (job: { seeds: number[] }) => ({
        done: Promise.resolve(job.seeds.filter((x) => have.has(x)).map((seed) => ({ seed, frames: 1000 + seed, changes: [] }))),
        cancel: () => {},
      });
      mount({ timesRunner: runner as never });
      fillFive();
      await waitFor(() => expect(rows()).toHaveLength(2));
      expect(rows().map((r) => r.children[0]!.textContent).sort()).toEqual(['02F9', '2354']);
      expect(screen.getByTestId('candidate-count').textContent).toMatch(/^2 candidates/);
      expect(screen.getByTestId('hidden-tip')).toBeDefined(); // the tooltip counts the 52 left out
      expect(screen.queryByLabelText(/Show candidates with no play time/)).toBeNull(); // no box any more
    });

    it('highlights the clicked row so it can be matched with its Log button, one at a time, and a second click keeps it', () => {
      mount({ hasIds: false });
      fillFive();
      const picked = () => rows().filter((r) => r.classList.contains('sel')); // the solid fill is the row you chose, the tint is a match
      expect(picked()).toHaveLength(0);
      fireEvent.click(rows()[0]!);
      expect(picked()).toEqual([rows()[0]]);
      fireEvent.click(rows()[2]!);
      expect(picked()).toEqual([rows()[2]]);
      fireEvent.click(rows()[2]!);
      expect(picked()).toEqual([rows()[2]]);
    });

    it('hides nothing before the scan is in, without a TID, or when the search failed', async () => {
      mount({ hasIds: false });
      fillFive();
      expect(rows()).toHaveLength(54);
      expect(screen.queryByTestId('hidden-tip')).toBeNull(); // no TID, nothing to hide
      cleanup();
      mount({ timesRunner: () => ({ done: Promise.reject(new Error('boom')), cancel: () => {} }) });
      fillFive();
      await waitFor(() => expect(rows()[0]!.children[5]!.textContent).toBe('failed'));
      expect(rows()).toHaveLength(54);
      expect(screen.queryByTestId('hidden-tip')).toBeNull();
    });

    it('says so when the play time search fails', async () => {
      mount({ timesRunner: () => ({ done: Promise.reject(new Error('worker exploded')), cancel: () => {} }) });
      own();
      await waitFor(() => expect(f500Cell()).toBe('failed'));
      fireEvent.focus(rows().find((x) => x.children[0]!.textContent === 'F500')!.querySelector('.tip')!);
      expect(document.getElementById('app-tooltip')!.textContent).toBe('worker exploded');
    });
    it('shows progress while the option-change scan runs, and cancels a scan that is no longer wanted', async () => {
      let report: (p: { done: number; total: number }) => void = () => {};
      let cancels = 0;
      mount({ timesRunner: (_job, onProgress) => { report = onProgress; return { done: new Promise(() => {}), cancel: () => { cancels++; } }; } });
      own();
      fireEvent.click(screen.getByLabelText(/Play times with option changes/));
      report({ done: 360, total: 1440 });
      await waitFor(() => expect(f500Cell()).toBe('25%'));
      const before = cancels;
      fireEvent.click(screen.getByLabelText(/Play times with option changes/)); // a new scan replaces the old one
      expect(cancels).toBeGreaterThan(before);
    });
    it('keeps the old play times while a new list is scanned, and shows "..." only for seeds not scanned yet', async () => {
      let release: (v: ReturnType<typeof playTimesFor>) => void = () => {};
      const runner = vi.fn((job: { seeds: number[] }) => ({
        done: new Promise<ReturnType<typeof playTimesFor>>((res) => { release = res; }), cancel: () => {}, job,
      }));
      mount({ timesRunner: runner as never });
      own();
      release([{ seed: 0xF500, frames: 123, changes: [] }] as never);
      await waitFor(() => expect(f500Cell()).not.toBe('...'));
      const shown = f500Cell();
      fireEvent.click(screen.getByLabelText('Salac')); // a new list restarts the scan
      expect(f500Cell()).toBe(shown); // F500 is still listed, so its time stays until the scan answers
    });
    it('needs the TID: says so once, with no play time column or option changes box', () => {
      mount({ hasIds: false });
      own();
      expect(screen.getByTestId('needs-tid').textContent).toContain('need the TID');
      expect(rows().find((x) => x.children[0]!.textContent === 'F500')!.children).toHaveLength(5);
      expect(document.querySelectorAll('[data-testid=candidates] thead th')).toHaveLength(5);
      expect(screen.queryByLabelText(/Play times with option changes/)).toBeNull();
    });
  });

  it('starts the stat fields empty, so there is no 0 to delete, and an emptied one is not an error', () => {
    mount();
    const hp = screen.getByLabelText('HP') as HTMLInputElement;
    expect(hp.value).toBe('');
    type(hp, '26');
    expect(hp.value).toBe('26');
    type(hp, '');
    fireEvent.blur(hp);
    expect(hp.value).toBe('');
    expect(hp.getAttribute('aria-invalid')).toBeNull();
  });

  it('names bad stats in one line under the row, marks the fields, and clears when fixed', () => {
    mount();
    const o = obs(1);
    type(o.getByLabelText('Atk'), '14a');
    type(o.getByLabelText('Def'), '1000');
    const alert = o.getByRole('alert');
    expect(alert.textContent).toBe('Atk, Def: Enter a whole number from 0 to 999.');
    expect(o.getAllByRole('alert')).toHaveLength(1); // one line for the whole row, not one per field
    for (const label of ['Atk', 'Def']) {
      expect(o.getByLabelText(label).getAttribute('aria-invalid')).toBe('true');
      expect(o.getByLabelText(label).getAttribute('aria-describedby')).toBe(alert.id);
    }
    expect(o.getByLabelText('HP').getAttribute('aria-invalid')).toBeNull();
    type(o.getByLabelText('Atk'), '14');
    expect(o.getByRole('alert').textContent).toBe('Def: Enter a whole number from 0 to 999.');
    type(o.getByLabelText('Def'), '15');
    expect(o.queryByRole('alert')).toBeNull();
    type(o.getByLabelText('Spe EV'), '300');
    expect(o.getByRole('alert').textContent).toBe('Spe EV: Enter a whole number from 0 to 255.');
  });

  describe('typing without flicker', () => {
    const resolved = () => ({ done: Promise.resolve([]), cancel: () => {} });

    it('a keystroke that leaves the numbers as they were does not touch the table or restart the scan', async () => {
      const runner = vi.fn(resolved);
      mount({ timesRunner: runner });
      fillFive();
      await waitFor(() => expect(rows()).toHaveLength(54));
      const first = rows()[0]!;
      const calls = runner.mock.calls.length;
      const spe = obs(1).getByLabelText('Spe');
      type(spe, '15x');
      type(spe, '15');
      type(spe, '015');
      expect(runner.mock.calls.length).toBe(calls);
      expect(rows()[0]).toBe(first); // the same row element, not a rebuilt one
    });

    it('keeps the list on screen through a value that matches nothing, then drops it after a pause', async () => {
      mount();
      fillFive();
      expect(rows()).toHaveLength(54);
      type(obs(1).getByLabelText('Spe'), '1'); // on the way to 15: no seed gives 1
      expect(screen.queryByTestId('none')).toBeNull();
      expect(rows()).toHaveLength(54);
      type(obs(1).getByLabelText('Spe'), '15'); // the real value is back before the pause ends
      expect(rows()).toHaveLength(54);
      type(obs(1).getByLabelText('Spe'), '1');
      await waitFor(() => expect(screen.getByTestId('none').textContent).toBe('No seed gives these stats. Check each number, the level, and the EVs.'), { timeout: 1500 });
      expect(rows()).toHaveLength(0);
    });
  });

  it('keeps its inputs across a reload', () => {
    const store = memoryStore();
    const a = mount({}, store);
    fillFive();
    fireEvent.click(screen.getByLabelText('Salac'));
    a.unmount();
    mount({}, store);
    expect(rows()).toHaveLength(31);
    expect((obs(1).getByLabelText('Nature') as HTMLSelectElement).value).toBe('Mild');
  });
});

describe('Identify in the app', () => {
  let clock = 1000;
  beforeEach(() => { clock = 1000; vi.spyOn(performance, 'now').mockImplementation(() => clock); });
  /** Runs the armed timer out. */
  const finishTimer = async () => {
    clock += 10 * 60_000;
    await waitFor(() => expect(screen.getByTestId('done')).toBeTruthy());
  };
  const TECH: Technique = { ...DEFAULT_TECHNIQUE, windowMinutes: [8, 8], maxRisk: 'high' };
  const panel = (id: string) => within(document.getElementById(`panel-${id}`)!);

  async function armR(store: KeyValueStore) {
    render(<App store={store} planRunner={fixedPlanRunner([playTimeFrames(8, 2, 27)]).runner} technique={TECH} reducedMotion={false} />);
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
    return run;
  }
  const P = playTimeFrames(8, 2, 27);
  const C = { ...R, starter: 'Mudkip' as const, clock: 'XX:00' as Clock };
  const nudgeSeed = (z: boolean, w: boolean, g: boolean, frames = P) =>
    bestNudgeAt(C, OUTCOMES.find((o) => o.zigzagoon === z && o.wurmple === w && o.wingull === g)!, frames)?.seed;
  const stored = (store: KeyValueStore) => JSON.parse(store.getItem('shiny-jirachi-assistant:v1')!).lastAim as { seed: number; frames: number; options: unknown; seen: unknown } | undefined;

  it('the aimed seed becomes the seed of the nudge once the timer finishes, and it is remembered', async () => {
    const store = memoryStore();
    await armR(store);
    const want = nudgeSeed(false, false, false);
    expect(want).toEqual(expect.any(Number)); // the seed of a nudge exists for this outcome
    expect(stored(store)).toBeUndefined(); // nothing is aimed until the save can have been made
    await finishTimer(); // the other tabs work again
    fireEvent.click(screen.getByRole('tab', { name: 'Identify' }));
    expect(panel('identify').getByTestId('aim-source').textContent).toContain(`Using ${hex4(want!)}, the last finished target`);
    expect(stored(store)).toMatchObject({ seed: want, frames: P });
    // The options the nudge asked for and the encounters ticked are kept with it, for Identify's play times.
    const n = bestNudgeAt(C, OUTCOMES[7]!, P)!;
    expect(stored(store)).toMatchObject({ options: n.variant, seen: { zigzagoon: false, wurmple: false, wingull: false } });
  });

  it('the Calculator\'s Load from Run brings the encounters, options and aimed time of the last finished target', async () => {
    const store = memoryStore();
    const run = await armR(store);
    fireEvent.click(run.getByLabelText('Zigzagoon'));
    await finishTimer();
    await waitFor(() => expect(stored(store)).toMatchObject({ seen: { zigzagoon: true, wurmple: false, wingull: false } }));
    fireEvent.click(screen.getByRole('tab', { name: 'Calculator' }));
    fireEvent.click(panel('calculator').getByText('Load from Run'));
    const aim = stored(store)!;
    const calc = JSON.parse(store.getItem('shiny-jirachi-assistant:v1')!).calculator as { character: Record<string, unknown>; minutes: number; seconds: number; frames: number };
    expect(calc.character).toMatchObject({ ...(aim.options as object), seenZigzagoon: true, seenWurmple: false, seenWingull: false });
    expect([calc.minutes, calc.seconds, calc.frames]).toEqual([Math.floor(aim.frames / 3600), Math.floor(aim.frames / 60) % 60, aim.frames % 60]);
    expect((panel('calculator').getByLabelText('Minutes') as HTMLInputElement).value).toBe(String(Math.floor(aim.frames / 3600)));
  });

  it('the aim follows the encounters ticked in the armed view', async () => {
    const store = memoryStore();
    const run = await armR(store);
    for (const name of ['Zigzagoon', 'Wurmple']) fireEvent.click(run.getByLabelText(name));
    const want = nudgeSeed(true, true, false);
    expect(want).toEqual(expect.any(Number));
    await finishTimer();
    await waitFor(() => expect(stored(store)).toMatchObject({ seed: want, frames: P, seen: { zigzagoon: true, wurmple: true, wingull: false } }));
  });

  it('play times need the TID: Identify says so before the TID and shows times after', async () => {
    const store = memoryStore();
    render(<App store={store} planRunner={fixedPlanRunner([playTimeFrames(8, 2, 27)]).runner} technique={TECH} reducedMotion={false} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Identify' }));
    const id = panel('identify');
    fireEvent.change(id.getByLabelText('Nature'), { target: { value: 'Mild' } });
    type(id.getByLabelText('Level'), '5');
    ['HP', 'Atk', 'Def', 'SpA', 'SpD', 'Spe'].forEach((s, i) => type(id.getByLabelText(s), String([26, 15, 13, 17, 15, 15][i])));
    expect(screen.getByTestId('needs-tid').textContent).toBe('Play times need the TID. Look it up in the Run tab first, and they appear here.');
    expect(document.querySelector('[data-testid=candidates] tbody tr')!.children).toHaveLength(5); // no play time column
  });
});
