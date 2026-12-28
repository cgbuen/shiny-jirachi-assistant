// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import { App } from '../src/app';
import { DEFAULT_PLAN, offsetMs } from '../src/core/flowplan';
import { DEFAULT_TECHNIQUE, type Technique } from '../src/core/planner';
import { formatPlayTime, playTimeFrames } from '../src/core/checksum';
import { spreadOf } from '../src/core/jirachi';
import { targetForPlay } from '../src/core/scheduler';
import type { KeyValueStore } from '../src/state/persist';
import type { PlanRunner } from '../src/worker/plan-job';
import { chunkedPlanRunner } from '../src/worker/plan-runner';
import { fixedPlanRunner } from './support/fixed-plan';

let clock = 0;
beforeEach(() => { clock = 1000; vi.spyOn(performance, 'now').mockImplementation(() => clock); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const memoryStore = (): KeyValueStore => { let v: string | null = null; return { getItem: () => v, setItem: (_k, s) => { v = s; } }; };
const run = () => within(document.getElementById('panel-run')!);
const stepEl = (n: string) => document.querySelector(`[data-step="${n}"]`) as HTMLElement;
const mode = (n: string) => stepEl(n).className.replace('step ', '');
const setInput = (label: string, v: string) => fireEvent.input(run().getByLabelText(label), { target: { value: v } });
const tech = (over: Partial<Technique>): Technique => ({ ...DEFAULT_TECHNIQUE, ...over });
/** The window on minute 8 so 08m 02s 27F is inside it. */
const R_ONLY = tech({ windowMinutes: [8, 8], maxRisk: 'high' });

/** R's play time 08m 02s 27F and one a few seconds later, as a fixed target list (the planner is not involved). */
const R_PLAY = playTimeFrames(8, 2, 27);
const R_TARGETS = fixedPlanRunner([R_PLAY, R_PLAY + 600]).runner;

/** R: name ＺＺＺＧＧ, boy, Mudkip, XX:00, then Start and TID 17070 / SID 2128 (frame 4500). */
async function toTarget(technique: Technique, starter = 'Mudkip', runner: PlanRunner = chunkedPlanRunner) {
  const r = render(<App store={memoryStore()} planRunner={runner} technique={technique} reducedMotion={false} />);
  for (const ch of Array.from('ＺＺＺＧＧ')) fireEvent.click(run().getByLabelText(ch));
  fireEvent.click(run().getByLabelText(starter));
  fireEvent.click(run().getByText('Continue to Start →'));
  fireEvent.click(run().getByRole('button', { name: 'Start' }));
  setInput('TID (read from the game)', '17070');
  setInput('SID (optional)', '2128');
  fireEvent.click(run().getByText(/^Use frame 4500/));
  return r;
}
/** Targets that reach 3 of the 8 outcomes: about 89, Good but not Great, so the other starters and clocks are offered. Frames must lie in the 5min window. */
const POOR_START = playTimeFrames(5, 0, 0);
const poorTargets = (n = 4) => Array.from({ length: n }, (_, i) => ({ frames: POOR_START + i * 600, seeds: [0xf500], coverage: 3 }));
const POOR = () => fixedPlanRunner(poorTargets());
const targets = () => [...document.querySelectorAll('[data-testid=targets] tbody tr')] as HTMLElement[];
const cell = (tr: Element, i: number) => tr.children[i]!.textContent!;
const waitTargets = () => waitFor(() => expect(targets().length).toBeGreaterThan(0), { timeout: 20_000 });

describe('Target step: a TID frame that looks wrong', () => {
  it('says the TID frame is far later than the timer and points at it, and says the window is for the save', async () => {
    render(<App store={memoryStore()} planRunner={R_TARGETS} technique={R_ONLY} reducedMotion={false} />);
    for (const ch of Array.from('ＺＺＺＧＧ')) fireEvent.click(run().getByLabelText(ch));
    fireEvent.click(run().getByLabelText('Mudkip')); // a Low faint risk, so the list opens first
    fireEvent.click(run().getByText('Continue to Start →'));
    fireEvent.click(run().getByRole('button', { name: 'Start' }));
    setInput('TID (read from the game)', '17070');
    const last = [...stepEl('tid').querySelectorAll('tbody tr')].pop() as HTMLElement; // the latest frame: hours after power-on
    fireEvent.click(last);
    fireEvent.click(within(stepEl('tid')).getByText(/^Use frame \d+ anyway$/));
    await waitTargets();
    expect(screen.getByTestId('far-cue').textContent).toMatch(/may be wrong.*far later than the timer reads/);
    expect(stepEl('target').textContent).toContain("not time since power-on");
  });
  it('says nothing about the TID frame when it is normal', async () => {
    await toTarget(R_ONLY, 'Mudkip', R_TARGETS);
    await waitTargets();
    expect(screen.queryByTestId('far-cue')).toBeNull();
  });
  it('does not blame the TID frame when only the targets are late in the save (a first cue over 30 minutes away with a good TID)', async () => {
    const late = playTimeFrames(40, 0, 0); // the cue is the frame's time plus the play time, so about 41 minutes from now
    await toTarget(tech({ windowMinutes: [40, 40], maxRisk: 'high' }), 'Mudkip', fixedPlanRunner([late]).runner);
    await waitTargets();
    expect(screen.queryByTestId('far-cue')).toBeNull();
    expect(Number.parseFloat(cell(targets()[0]!, 5))).toBeGreaterThan(30 * 60); // the Time until cue column: really over 30 minutes
  });
});

describe('Target step: the window has passed', () => {
  it('replaces the lists with a notice and a Start over button once every play time in the window is behind the stopwatch', async () => {
    await toTarget(R_ONLY, 'Mudkip', R_TARGETS);
    await waitTargets();
    expect(screen.queryByTestId('window-passed')).toBeNull();
    clock = 1000 + targetForPlay(8 * 3600 + 3599, 4500, DEFAULT_PLAN) + 120_000; // two minutes past the last cue time of the window
    await waitFor(() => expect(screen.getByTestId('window-passed')).toBeTruthy(), { timeout: 5000 });
    const text = screen.getByTestId('window-passed').textContent!;
    expect(text).toContain('window (8–8min) has passed');
    expect(text).toMatch(/went by 2:0\d\.\d ago/);
    expect(text).toContain('widen the window in Settings once you have started over');
    expect(document.querySelector('[data-testid=targets]')).toBeNull();
    expect(document.querySelector('[data-testid=alternatives]')).toBeNull();
    expect(screen.queryByTestId('path-banner')).toBeNull();
    expect(screen.queryByTestId('target-actions')).toBeNull();
    fireEvent.click(screen.getByTestId('window-start-over'));
    expect(mode('plan')).toBe('active'); // back at the start, the stopwatch and TID discarded
    expect(screen.queryByTestId('window-passed')).toBeNull();
  });
});

describe('Target step', () => {
  it('scores the plan in the background and lists every target, the best row of each 30s first and the rest dimmed below', async () => {
    await toTarget(tech({ windowMinutes: [5, 5], maxRisk: 'high' }));
    expect(mode('target')).toBe('active');
    await waitTargets();
    expect(targets().every((tr) => ['Low', 'Medium', 'High'].includes(cell(tr, 3)))).toBe(true); // the Path risk column
    const dim = targets().map((tr) => tr.classList.contains('dim'));
    const spaced = dim.filter((d) => !d).length;
    expect(spaced).toBeLessThanOrEqual(10); // a 5 minute window holds ten 30s buckets
    expect(dim.indexOf(true)).toBe(spaced); // the dimmed rows all come after the spaced ones
    expect(targets().length).toBeGreaterThan(spaced); // nothing is dropped
    expect(screen.getByTestId('path-banner').textContent).toContain('Mudkip · XX:00');
    expect(document.querySelector('[data-testid=alternatives]')).toBeNull();
    expect(document.querySelector('[data-testid=detail]')).toBeNull(); // no separate Selected box
    expect(screen.getByTestId('selected-target').textContent).toMatch(/^Selected \d+m \d+s \d+F$/); // the first reachable row
  });

  it('R at 8m02s27f with idFrame 4500: Frame 4413 and Offset 494042 are shown at Arm', async () => {
    await toTarget(R_ONLY, 'Mudkip', R_TARGETS);
    await waitTargets();
    const row = targets().find((tr) => cell(tr, 0) === '08m 02s 27F');
    expect(row).toBeTruthy();
    fireEvent.click(row!);
    fireEvent.click(screen.getByTestId('use-target'));
    expect(mode('arm')).toBe('active');
    expect(run().getByLabelText('Frame').textContent).toBe('4413');
    expect(run().getByLabelText('Offset').textContent).toBe('494042');
    expect(stepEl('target').textContent).toContain('08m 02s 27F');
    expect(offsetMs(playTimeFrames(8, 2, 27), DEFAULT_PLAN)).toBe(494_042);
  });

  it('lists the shiny seeds each target reaches next to the play time', async () => {
    await toTarget(tech({ windowMinutes: [5, 5], maxRisk: 'high' }));
    await waitTargets();
    expect(document.querySelector('[data-testid=targets] thead')!.textContent).toContain('Shiny seeds');
    for (const tr of targets()) expect(cell(tr, 1)).toMatch(/^[0-9A-F]{4}(, [0-9A-F]{4})*$/);
    const shiny = ['353D', '3D60', '7236', '7360', '9359', 'A030', 'CF37', 'ECDD', 'F500'];
    for (const tr of targets()) for (const sd of cell(tr, 1).split(', ')) expect(shiny).toContain(sd);
  });

  it('a target can be picked with the keyboard: rows are focusable and Enter or Space selects', async () => {
    await toTarget(R_ONLY, 'Mudkip', R_TARGETS);
    await waitTargets();
    const rows = targets();
    expect(rows.every((tr) => tr.tabIndex === 0)).toBe(true);
    const first = cell(rows[0]!, 0), second = cell(rows[1]!, 0);
    expect(rows[0]!.getAttribute('aria-selected')).toBe('true'); // the first reachable row starts selected
    fireEvent.keyDown(rows[1]!, { key: 'Tab' });
    expect(targets().find((tr) => cell(tr, 0) === second)!.getAttribute('aria-selected')).not.toBe('true');
    fireEvent.keyDown(rows[1]!, { key: 'Enter' });
    expect(targets().find((tr) => cell(tr, 0) === second)!.getAttribute('aria-selected')).toBe('true');
    fireEvent.keyDown(rows[0]!, { key: ' ' });
    expect(targets().find((tr) => cell(tr, 0) === first)!.getAttribute('aria-selected')).toBe('true');
    fireEvent.click(screen.getByTestId('use-target'));
    expect(mode('arm')).toBe('active');
  });

  it('spaces the list out (best row per 30s by default, the others dimmed below) and the caption says how many are best', async () => {
    await toTarget(R_ONLY, 'Mudkip', R_TARGETS);
    await waitTargets();
    // R_PLAY and R_PLAY + 600 frames fall in the same 30s of play time: the better one is first, the other is dimmed, and both stay.
    expect(targets()).toHaveLength(2);
    expect(targets().map((tr) => tr.classList.contains('dim'))).toEqual([false, true]);
    expect(run().getByTestId('target-count').textContent).toBe('1 best of 2 targets');
    const legend = document.getElementById('target-spacing-label')!;
    expect(legend.textContent).toContain('Best target per');
    expect(legend.querySelector('.info')?.getAttribute('aria-label')).toContain('dimmed below it'); // the explanation is on the label
    fireEvent.click(run().getByLabelText('20s'));
    expect(targets()).toHaveLength(2); // 28947 and 29547 frames are both in the 28800 to 29999 bucket
    expect(targets().filter((tr) => tr.classList.contains('dim'))).toHaveLength(1);
    fireEvent.click(run().getByLabelText('Off'));
    expect(targets()).toHaveLength(2);
    expect(targets().some((tr) => tr.classList.contains('dim'))).toBe(false);
    expect(run().getByTestId('target-count').textContent).toBe('2 targets');
  });

  it('greys targets closer than the cue span plus 3s, with the reason, and will not pick them', async () => {
    await toTarget(tech({ windowMinutes: [5, 6], maxRisk: 'high' }));
    await waitTargets();
    expect(targets().every((tr) => !tr.className.includes('grey'))).toBe(true);
    // Move the clock to just after the earliest play time of the window: those targets are now behind us.
    const first = Math.min(...targets().map((tr) => targetForPlay(playTimeFrames(Number(cell(tr, 0).slice(0, 2)), Number(cell(tr, 0).slice(4, 6)), Number(cell(tr, 0).slice(8, 10))), 4500, DEFAULT_PLAN)));
    clock = 1000 + first - 2000; // 2s before the earliest target: inside the 6.5s it needs
    await waitFor(() => expect(targets().some((tr) => tr.className.includes('grey'))).toBe(true), { timeout: 5000 });
    const grey = targets().find((tr) => tr.className.includes('grey'))!;
    expect(grey.textContent).toContain('too close');
    fireEvent.focus(grey.querySelector('.tip')!);
    expect(document.getElementById('app-tooltip')!.textContent).toContain('needs 6.5s (span 3.5s + 3.0s)');
    expect([...document.querySelectorAll('[data-testid=targets] thead th')].map((th) => th.textContent)).not.toContain('Status');
    fireEvent.click(grey);
    expect((screen.getByTestId('use-target') as HTMLButtonElement).disabled).toBe(true); // a too close row can be selected but not used
    expect(stepEl('target').textContent).toMatch(/Too close: .* short of the 6\.5s needed/);
  });

  it('keeps the rows where they are while the timer runs, calls a passed cue "too late", and Update list makes the list again', async () => {
    await toTarget(tech({ windowMinutes: [5, 6], maxRisk: 'high' }));
    await waitTargets();
    const order = () => targets().map((tr) => cell(tr, 0));
    const before = order();
    expect(screen.queryByTestId('update-list')).toBeNull(); // nothing until a row goes stale
    const frames = (tr: HTMLElement) => playTimeFrames(Number(cell(tr, 0).slice(0, 2)), Number(cell(tr, 0).slice(4, 6)), Number(cell(tr, 0).slice(8, 10)));
    const cue = (tr: HTMLElement) => targetForPlay(frames(tr), 4500, DEFAULT_PLAN);
    const mid = [...targets()].map(cue).sort((x, y) => x - y)[Math.floor(targets().length / 2)]!;
    clock = 1000 + mid + 1000; // past the cue of about half the rows
    await waitFor(() => expect(targets().some((tr) => tr.textContent!.includes('too late'))).toBe(true), { timeout: 5000 });
    expect(order()).toEqual(before); // nothing moved, swapped or dropped: rows only changed where they stand
    expect(screen.getByTestId('update-list')).toBeDefined();
    fireEvent.click(screen.getByTestId('update-list'));
    expect(order()).not.toEqual(before);
    expect(screen.queryByTestId('update-list')).toBeNull();
  });

  it('draws only the first 50 rows of a long list until "Show all", and the caption says so', async () => {
    const many = fixedPlanRunner(Array.from({ length: 300 }, (_, i) => playTimeFrames(8, 0, 0) + i * 6)).runner;
    await toTarget(R_ONLY, 'Mudkip', many);
    await waitTargets();
    expect(targets()).toHaveLength(50);
    expect(screen.getByTestId('target-count').textContent).toBe('1 best of 300 targets'); // all 300 fall in one 30s
    expect(screen.getByTestId('show-all-targets').textContent).toBe('Show all 300 targets');
    fireEvent.click(run().getByLabelText('Off'));
    expect(screen.getByTestId('target-count').textContent).toBe('Showing 50 of 300 targets'); // Off: every row counts, so only the cap applies
    fireEvent.click(screen.getByTestId('show-all-targets'));
    expect(targets()).toHaveLength(300);
    expect(screen.getByTestId('target-count').textContent).toBe('300 targets');
    expect(screen.queryByTestId('show-all-targets')).toBeNull();
  });

  it('never hides a best row behind the cap: with more spaced rows than 50 they are all drawn', async () => {
    const wide = fixedPlanRunner(Array.from({ length: 80 }, (_, i) => playTimeFrames(0, 0, 0) + i * 1800)).runner; // one per 30s for 40 minutes
    await toTarget(tech({ windowMinutes: [0, 40], maxRisk: 'high' }), 'Mudkip', wide);
    await waitTargets();
    expect(targets()).toHaveLength(80);
    expect(screen.queryByTestId('show-all-targets')).toBeNull();
    expect(screen.getByTestId('target-count').textContent).toBe('80 targets');
  });

  it('makes a list for ten seconds ahead: the default pick has that lead to spare, and a row inside it is still usable', async () => {
    const start = playTimeFrames(8, 0, 0);
    const fixed = fixedPlanRunner(Array.from({ length: 6 }, (_, i) => start + i * 600)).runner; // targets 10s apart
    await toTarget(tech({ windowMinutes: [8, 8], maxRisk: 'high' }), 'Mudkip', fixed);
    await waitTargets();
    const cue0 = targetForPlay(start, 4500, DEFAULT_PLAN);
    const shown = () => screen.getByTestId('stopwatch').textContent;
    const was = shown();
    clock = 1000 + cue0 - 7000; // the first target is 7s away: usable (6.5s needed) but inside the 10s lead
    await waitFor(() => expect(shown()).not.toBe(was), { timeout: 5000 });
    fireEvent.click(run().getByLabelText('20s')); // makes the list again at this time
    const first = targets().find((tr) => cell(tr, 0) === formatPlayTime(start))!;
    expect(first).toBeDefined();
    expect(first.classList.contains('grey')).toBe(false); // still usable by hand
    expect(screen.getByTestId('selected-target').textContent).toContain(formatPlayTime(start + 600)); // but the default is the next, with 17s to spare
  });

  describe('nature filter', () => {
    const start = playTimeFrames(8, 0, 0);
    const F500 = 0xf500, ECDD = 0xecdd; // Careful and Docile
    const mixed = fixedPlanRunner([
      { frames: start, seeds: [F500] },
      { frames: start + 3600, seeds: [ECDD] },
      { frames: start + 7200, seeds: [F500] },
      { frames: start + 10800, seeds: [F500, ECDD], coverage: 8, perSeed: { [F500]: 5, [ECDD]: 3 } }, // all 8 together, 5 and 3 alone
    ]).runner;
    const natureSelect = () => document.getElementById('target-nature') as HTMLSelectElement | null;
    const eightMin = tech({ windowMinutes: [8, 11], maxRisk: 'high' });

    it('is offered when two natures each score Good alone, and lists only the rows that reach that nature directly', async () => {
      await toTarget(eightMin, 'Mudkip', mixed);
      await waitTargets();
      expect(natureSelect()).not.toBeNull();
      expect([...natureSelect()!.options].map((o) => o.textContent)).toEqual(['Any', 'Careful', 'Docile']);
      fireEvent.change(natureSelect()!, { target: { value: String(ECDD) } });
      expect(targets().map((tr) => cell(tr, 1))).toEqual(['ECDD', 'ECDD']); // the Docile play time and the row that reaches both
      expect(targets().map((tr) => cell(tr, 2))).toEqual(['Docile', 'Docile']);
      fireEvent.change(natureSelect()!, { target: { value: String(F500) } });
      expect(targets()).toHaveLength(3);
      fireEvent.change(natureSelect()!, { target: { value: '' } });
      expect(targets()).toHaveLength(4); // Any: every row
    });
    it('is not offered when only one nature scores Good, or when the path is not Great', async () => {
      await toTarget(R_ONLY, 'Mudkip', R_TARGETS);
      await waitTargets();
      expect(natureSelect()).toBeNull();
    });
    it('the picked nature goes into the Run, so its nudge aims at that nature', async () => {
      await toTarget(eightMin, 'Mudkip', mixed);
      await waitTargets();
      fireEvent.change(natureSelect()!, { target: { value: String(ECDD) } });
      fireEvent.click(screen.getByTestId('use-target'));
      expect(mode('arm')).toBe('active');
      // Arm step shows the target: the Docile play time
      expect(stepEl('arm').textContent).toContain(formatPlayTime(start + 3600));
    });
  });

  it('the rows hold no buttons: click one to select it, and the Use button under the table names it and picks it', async () => {
    await toTarget(R_ONLY, 'Mudkip', R_TARGETS);
    await waitTargets();
    fireEvent.click(run().getByLabelText('Off'));
    expect(targets().every((tr) => tr.querySelector('button') === null)).toBe(true);
    expect(screen.getByTestId('use-target').textContent).toBe(`Use ${formatPlayTime(R_PLAY)}`); // the first usable row is selected by default
    fireEvent.click(targets()[1]!); // the second row
    expect(screen.getByTestId('use-target').textContent).toBe(`Use ${formatPlayTime(R_PLAY + 600)}`);
    fireEvent.click(screen.getByTestId('use-target'));
    expect(mode('arm')).toBe('active');
    expect(stepEl('arm').textContent).toContain(formatPlayTime(R_PLAY + 600));
  });

  it('gives the nature of each shiny seed, in the same order as the seeds, in both tables', async () => {
    await toTarget(tech({ windowMinutes: [5, 5], maxRisk: 'high' }), 'Mudkip', POOR().runner);
    await waitFor(() => expect(document.querySelector('[data-testid=alternatives]')).toBeTruthy(), { timeout: 30_000 });
    for (const id of ['alternatives', 'targets']) {
      if (id === 'targets') fireEvent.click(screen.getByTestId('use-option')); // Keep (the current row is selected): the list is its own view
      expect([...document.querySelectorAll(`[data-testid=${id}] thead th`)].map((th) => th.firstChild?.textContent)).toContain('Natures');
      const [seedCol, natureCol] = id === 'alternatives' ? [4, 5] : [1, 2];
      const rows = [...document.querySelectorAll(`[data-testid=${id}] tbody tr`)].filter((tr) => cell(tr, seedCol) !== '-');
      expect(rows.length).toBeGreaterThan(0);
      for (const tr of rows) expect(cell(tr, natureCol)).toBe(cell(tr, seedCol).split(', ').map((sd) => spreadOf(parseInt(sd, 16)).nature).join(', '));
    }
  });

  it('explains that Time until cue includes the bias settings', async () => {
    await toTarget(tech({ windowMinutes: [5, 5], maxRisk: 'high' }));
    await waitTargets();
    const tips = [...document.querySelectorAll('[data-testid=targets] thead .info')].map((e) => e.getAttribute('aria-label'));
    expect(tips).toHaveLength(3); // Natures, Time shifts and Time until cue (the risk tip is on the banner)
    expect(tips.filter((t) => t!.includes('bias'))).toHaveLength(1);
  });

  it('says None needed in the Time shifts column when a play time reaches every likely outcome, and words a shift with its distance', async () => {
    await toTarget(R_ONLY, 'Mudkip', R_TARGETS);
    await waitTargets();
    expect(targets().map((tr) => cell(tr, 4))).toEqual(['None needed', 'None needed']); // fixed targets reach all 8 outcomes
  });

  it('colors the risk tag by level and keeps the banner outline neutral', async () => {
    await toTarget(R_ONLY, 'Mudkip', R_TARGETS);
    await waitTargets();
    const banner = screen.getByTestId('path-banner');
    expect(banner.classList.contains('good') || banner.classList.contains('bad')).toBe(false);
    expect(banner.querySelector('.tag')!.classList.contains('ok')).toBe(true); // Low: green
  });

  it('explains the risk on the banner and Time shifts in the table, and points at the How it works tab', async () => {
    await toTarget(tech({ windowMinutes: [5, 5], maxRisk: 'high' }));
    await waitTargets();
    const tip = (id: string, head: string) => [...document.querySelectorAll(`[data-testid=${id}] thead th`)]
      .find((th) => th.textContent!.startsWith(head))?.querySelector('.info')?.getAttribute('aria-label') ?? '';
    expect(screen.getByTestId('path-banner').querySelector('.info')!.getAttribute('aria-label')).toContain('Low is under 15%');
    expect(tip('targets', 'Time shifts')).toContain('How it works');
  });
});

describe('what gets scored', () => {
  it('scores only the preferred combination when its overall risk is Low, and all nine when it is not', async () => {
    const jobs: number[] = [];
    const spyOver = (inner: PlanRunner): PlanRunner => (job, ...rest) => { jobs.push(job.combos.length); return inner(job, ...rest); };
    const t = tech({ windowMinutes: [5, 5], maxRisk: 'high' });
    const memory = (): KeyValueStore => { let v: string | null = null; return { getItem: () => v, setItem: (_k, s) => { v = s; } }; };
    const go = async (technique: Technique, inner: PlanRunner) => {
      jobs.length = 0;
      const r = render(<App store={memory()} planRunner={spyOver(inner)} technique={technique} reducedMotion={false} />);
      for (const ch of Array.from('ＺＺＺＧＧ')) fireEvent.click(run().getByLabelText(ch));
      fireEvent.click(run().getByLabelText('Mudkip'));
      fireEvent.click(run().getByText('Continue to Start →'));
      fireEvent.click(run().getByRole('button', { name: 'Start' }));
      setInput('TID (read from the game)', '17070');
      setInput('SID (optional)', '2128');
      fireEvent.click(run().getByText(/^Use frame 4500/));
      return r;
    };
    const first = await go(t, chunkedPlanRunner);
    await waitTargets();
    await new Promise((r) => setTimeout(r, 100));
    expect(jobs).toEqual([1]);
    first.unmount();
    await go(tech({ windowMinutes: [5, 5], maxRisk: 'high' }), POOR().runner);
    await waitFor(() => expect(document.querySelector('[data-testid=alternatives]')).toBeTruthy(), { timeout: 30_000 });
    expect(jobs).toEqual([1, 8]); // the preferred first, then the other eight
  });
});

describe('a starter that is risky to faint with', () => {
  it('opens the other starters and clocks even when the path is fine, with the safest first, and shows the link back from the list', async () => {
    await toTarget(R_ONLY, 'Treecko', R_TARGETS); // a boy meets May's Torchic: Medium faint risk, but every outcome is reached
    await waitFor(() => expect(document.querySelector('[data-testid=alternatives]')).toBeTruthy(), { timeout: 30_000 });
    const banner = screen.getByTestId('path-banner').textContent!;
    expect(banner).toContain('Medium risk');
    expect(banner).toContain("Path risk Low. Faint risk Medium (against May's Torchic).");
    expect(banner).not.toContain('Window');
    const alts = [...document.querySelectorAll('[data-testid=alternatives] tbody tr')];
    expect(cell(alts[0]!, 0)).toBe('Mudkip'); // the safest first
    expect(cell(alts[0]!, 2)).toBe('Low');
    expect(cell(alts.find((tr) => tr.getAttribute('aria-current') === 'true')!, 6)).toContain('path risk Low, faint risk Medium'); // the cause is in the Note
    fireEvent.click(alts[0]!); // the current choice is highlighted first, so pick the Mudkip row
    expect(screen.getByTestId('use-option').textContent).toBe('Use Mudkip · XX:00');
    fireEvent.click(screen.getByTestId('use-option'));
    await waitFor(() => expect(screen.getByTestId('path-banner').textContent).toContain('Low risk'), { timeout: 30_000 });
    expect(screen.queryByTestId('back-to-options')).not.toBeNull(); // Low overall risk now, but the table was scored so the link stays
  }, 40_000);
});

describe('a path that does not score Great', () => {
  it('shows the banner and the alternatives, and picking one updates the Plan and the list', async () => {
    await toTarget(tech({ windowMinutes: [5, 5], maxRisk: 'high' }), 'Mudkip', POOR().runner);
    await waitFor(() => expect(document.querySelector('[data-testid=alternatives]')).toBeTruthy(), { timeout: 30_000 });
    const banner = screen.getByTestId('path-banner').textContent!;
    expect(banner).toContain('Medium risk');
    expect(screen.getByTestId('path-banner').querySelector('.tag')!.classList.contains('warn')).toBe(true); // Medium: orange
    expect(banner).toContain("Path risk Medium. Faint risk Low (against May's Treecko).");
    const alts = [...document.querySelectorAll('[data-testid=alternatives] tbody tr')];
    expect(alts.length).toBeLessThanOrEqual(9); // starters and clocks only, never name or gender
    // a combination that reaches no shiny seed at all is not offered (the current choice always is)
    for (const tr of alts) if (tr.getAttribute('aria-current') !== 'true') expect(cell(tr, 4)).not.toBe('-');
    expect(cell(alts.find((tr) => cell(tr, 0) === 'Mudkip' && cell(tr, 1) === 'XX:00')!, 6)).toContain('faint risk Low'); // a boy's Mudkip rarely faints
    const current = alts.filter((tr) => tr.getAttribute('aria-current') === 'true');
    expect(current).toHaveLength(1); // the current choice is shown and highlighted, and the button under the table says Keep
    expect(`${cell(current[0]!, 0)}|${cell(current[0]!, 1)}`).toBe('Mudkip|XX:00');
    expect(current[0]!.classList.contains('sel')).toBe(true);
    expect(alts.every((tr) => tr.querySelector('button') === null)).toBe(true); // the rows hold no buttons
    expect(cell(current[0]!, 6)).toContain('current choice');
    expect(screen.getByTestId('use-option').textContent).toBe('Keep Mudkip · XX:00');
    expect(document.querySelector('[data-testid=targets]')).toBeNull(); // the options come first, the targets are a second view
    expect([...document.querySelectorAll('[data-testid=alternatives] thead th')].map((th) => th.firstChild?.textContent).slice(0, 7)).toEqual(['Starter', 'Clock', 'Overall risk', 'Best play time', 'Shiny seeds', 'Natures', 'Note']);
    expect([...document.querySelectorAll('.note-row h3')].map((h) => h.firstChild?.textContent)).toEqual(['Other starters and clocks']);
    for (const phrase of ['(no change)', '(nudge)', 'mash A', 'hard to set exactly']) expect(document.querySelector('[data-testid=alternatives]')!.textContent).not.toContain(phrase);
    const torchic = alts.find((tr) => cell(tr, 0) === 'Torchic' && cell(tr, 1) === 'XX:00')!;
    fireEvent.click(torchic);
    expect(torchic.classList.contains('sel')).toBe(true); // clicking highlights it, and the button names it
    expect(current[0]!.classList.contains('sel')).toBe(false);
    expect(screen.getByTestId('use-option').textContent).toBe('Use Torchic · XX:00');
    fireEvent.click(screen.getByTestId('use-option'));
    expect(stepEl('plan').textContent).toContain('Torchic · XX:00');
    await waitFor(() => expect(screen.getByTestId('path-banner').textContent).toContain('Torchic · XX:00'), { timeout: 30_000 });
    expect(document.querySelector('[data-testid=alternatives]')).toBeNull(); // Use moved to the targets view
    await waitFor(() => expect(document.querySelector('[data-testid=targets]')).toBeTruthy(), { timeout: 30_000 });
    fireEvent.click(screen.getByTestId('back-to-options'));
    expect(document.querySelector('[data-testid=alternatives]')).toBeTruthy();
    expect(document.querySelector('[data-testid=targets]')).toBeNull();
  });

  it('Keep shows the targets of the current choice without changing the Plan', async () => {
    await toTarget(tech({ windowMinutes: [5, 5], maxRisk: 'high' }), 'Mudkip', POOR().runner);
    await waitFor(() => expect(document.querySelector('[data-testid=alternatives]')).toBeTruthy(), { timeout: 30_000 });
    fireEvent.click(screen.getByTestId('use-option'));
    expect(stepEl('plan').textContent).toContain('Mudkip · XX:00');
    await waitFor(() => expect(document.querySelector('[data-testid=targets]')).toBeTruthy());
    expect(screen.getByTestId('target-count').textContent).not.toContain('minimum');
    expect(document.querySelector('[data-testid=alternatives]')).toBeNull();
  });

  it('coming back to the Target step after a target was picked opens on the targets, not the options again', async () => {
    await toTarget(tech({ windowMinutes: [5, 5], maxRisk: 'high' }), 'Mudkip', POOR().runner);
    await waitFor(() => expect(document.querySelector('[data-testid=alternatives]')).toBeTruthy(), { timeout: 30_000 });
    fireEvent.click(screen.getByTestId('use-option')); // Keep
    await waitFor(() => expect(screen.getByTestId('use-target')).toBeTruthy(), { timeout: 30_000 });
    fireEvent.click(screen.getByTestId('use-target'));
    expect(mode('arm')).toBe('active');
    fireEvent.click(run().getByRole('button', { name: 'Pick a different target' }));
    expect(mode('target')).toBe('active');
    await waitFor(() => expect(document.querySelector('[data-testid=targets]')).toBeTruthy(), { timeout: 30_000 });
    expect(document.querySelector('[data-testid=alternatives]')).toBeNull();
    await waitFor(() => expect(screen.getByTestId('back-to-options')).toBeTruthy()); // the other starters and clocks stay one click away
  });

  it('changing the starter in the Plan step after a target was picked opens on the options again when the new choice does not score Great', async () => {
    await toTarget(tech({ windowMinutes: [5, 5], maxRisk: 'high' }), 'Mudkip', POOR().runner);
    await waitFor(() => expect(document.querySelector('[data-testid=alternatives]')).toBeTruthy(), { timeout: 30_000 });
    fireEvent.click(screen.getByTestId('use-option')); // Keep
    await waitFor(() => expect(screen.getByTestId('use-target')).toBeTruthy(), { timeout: 30_000 });
    fireEvent.click(screen.getByTestId('use-target'));
    fireEvent.click(run().getByRole('button', { name: 'Pick a different target' }));
    await waitFor(() => expect(screen.getByTestId('back-to-options')).toBeTruthy(), { timeout: 30_000 });
    fireEvent.click(within(stepEl('plan')).getByText('edit'));
    fireEvent.click(within(stepEl('plan')).getByLabelText('Torchic'));
    await waitFor(() => expect(document.querySelector('[data-testid=alternatives]')).toBeTruthy(), { timeout: 30_000 });
    expect(screen.queryByTestId('back-to-options')).toBeNull();
  });

  it('always offers the link to the other starters and clocks, and scores them when it is clicked', async () => {
    await toTarget(R_ONLY, 'Mudkip', R_TARGETS); // Low overall risk: the targets come first
    await waitTargets();
    const link = screen.getByTestId('back-to-options');
    expect(document.querySelector('[data-testid=alternatives]')).toBeNull();
    fireEvent.click(link);
    await waitFor(() => expect(document.querySelector('[data-testid=alternatives]')).toBeTruthy(), { timeout: 30_000 });
  }, 40_000);

  it('keeps the options as they were while the timer runs, dims a row whose best target has passed, and Update list refreshes them', async () => {
    const start = playTimeFrames(8, 0, 0);
    const fixed = fixedPlanRunner(Array.from({ length: 20 }, (_, i) => ({ frames: start + i * 600, seeds: [0xf500], coverage: 3 }))).runner; // 3 outcomes, never Great
    await toTarget(tech({ windowMinutes: [8, 15], maxRisk: 'high' }), 'Mudkip', fixed);
    await waitFor(() => expect(document.querySelector('[data-testid=alternatives]')).toBeTruthy());
    const grid = () => [...document.querySelectorAll('[data-testid=alternatives] tbody tr')].map((tr) => [0, 1, 3].map((i) => cell(tr, i)).join('|'));
    const before = grid();
    expect(before.length).toBeGreaterThan(1);
    expect(screen.getByTestId('update-options').classList.contains('spacer')).toBe(true);
    clock = 1000 + targetForPlay(start, 4500, DEFAULT_PLAN) + 1000; // just past the cue of the earliest target
    await waitFor(() => expect(screen.getByTestId('update-options').classList.contains('spacer')).toBe(false), { timeout: 5000 });
    expect(grid()).toEqual(before); // nothing reordered and no best time changed
    const rowsNow = [...document.querySelectorAll('[data-testid=alternatives] tbody tr')];
    expect(rowsNow.every((tr) => tr.classList.contains('dim') || tr.classList.contains('sel'))).toBe(true);
    expect(rowsNow.some((tr) => tr.textContent!.includes('best target has passed'))).toBe(true);
    fireEvent.click(screen.getByTestId('update-options'));
    expect(grid()).not.toEqual(before);
    expect(screen.getByTestId('update-options').classList.contains('spacer')).toBe(true);
  });

  it('ranks the options by risk, then clock ease, with the current choice among them', async () => {
    await toTarget(tech({ windowMinutes: [5, 5], maxRisk: 'high' }), 'Mudkip', POOR().runner);
    await waitFor(() => expect(document.querySelector('[data-testid=alternatives]')).toBeTruthy(), { timeout: 30_000 });
    const alts = [...document.querySelectorAll('[data-testid=alternatives] tbody tr')];
    const order = ['Low', 'Medium', 'High'];
    const risk = alts.map((tr) => order.indexOf(cell(tr, 2)));
    expect(risk).toEqual([...risk].sort((a, b) => a - b)); // the run most likely to work first
    const shiny = ['353D', '3D60', '7236', '7360', '9359', 'A030', 'CF37', 'ECDD', 'F500'];
    for (const tr of alts) {
      const seeds = cell(tr, 4);
      if (seeds === '-') continue;
      for (const sd of seeds.split(', ')) expect(shiny).toContain(sd);
    }
    expect(document.querySelector('[data-testid=alternatives] thead')!.textContent).not.toContain('Worst');
  });
});

describe('Arm and the armed view', () => {
  async function toArm(target = '08m 02s 27F') {
    await toTarget(R_ONLY, 'Mudkip', R_TARGETS);
    await waitTargets();
    fireEvent.click(targets().find((tr) => cell(tr, 0) === target)!);
    fireEvent.click(screen.getByTestId('use-target'));
  }
  const T_MS = targetForPlay(playTimeFrames(8, 2, 27), 4500, DEFAULT_PLAN);

  it('keeps the Target title filled in when you go back with "change", and blank after Pick a different target', async () => {
    await toArm();
    const title = () => stepEl('target').querySelector('.sum')!.textContent!;
    expect(title()).toMatch(/^08m 02s 27F · [0-9A-F]{4} · [A-Za-z]+/);
    expect(stepEl('arm').textContent).not.toMatch(/elapsed/i); // the Commit title has no timer
    const picked = title();
    fireEvent.click(within(stepEl('target')).getByText('change'));
    expect(stepEl('target').className).toContain('active');
    expect(title()).toBe(picked); // still there while a new one is chosen
    await waitTargets();
    fireEvent.click(targets().find((tr) => cell(tr, 0) === '08m 02s 27F')!);
    fireEvent.click(screen.getByTestId('use-target'));
    fireEvent.click(run().getByRole('button', { name: 'Commit to target' }));
    fireEvent.click(run().getByRole('button', { name: 'Pick a different target' }));
    expect(stepEl('target').className).toContain('active');
    expect(title()).toBe(''); // the old target is gone
  });

  it('keeps the picked target selected when you go back, and says when a new starter cleared it', async () => {
    await toArm();
    fireEvent.click(within(stepEl('target')).getByText('change'));
    await waitTargets();
    fireEvent.click(targets().find((tr) => cell(tr, 0) !== '08m 02s 27F')!);
    fireEvent.click(screen.getByTestId('use-target'));
    const use = `Use ${formatPlayTime(R_PLAY + 600)}`;
    fireEvent.click(within(stepEl('arm')).getByRole('button', { name: 'Pick a different target' }));
    await waitTargets();
    expect(screen.getByTestId('use-target').textContent).toBe(use); // not the default first row
    fireEvent.click(screen.getByTestId('use-target'));
    expect(screen.queryByTestId('target-dropped')).toBeNull();
    fireEvent.click(within(stepEl('plan')).getByText('edit'));
    fireEvent.click(within(stepEl('plan')).getByLabelText('Torchic'));
    const said = (what: string) => `You changed the ${what}, so your picked target was cleared.`;
    expect(screen.getByTestId('target-dropped').textContent).toBe(said('starter'));
    expect(screen.getByTestId('announcer').textContent).toBe(said('starter'));
    fireEvent.click(within(stepEl('plan')).getByLabelText('00:00'));
    expect(screen.getByTestId('target-dropped').textContent).toBe(said('starter and clock'));
    expect(screen.getByTestId('announcer').textContent).toBe(said('starter and clock'));
  });

  it('says which window the play times use: the default one, or the one set in Settings', async () => {
    await toTarget(DEFAULT_TECHNIQUE, 'Mudkip', R_TARGETS);
    const [lo, hi] = DEFAULT_TECHNIQUE.windowMinutes;
    expect(stepEl('target').textContent).toContain(`for your game save's clock (using the default ${lo}–${hi}min window in Settings), not time since power-on.`);
    expect(stepEl('target').textContent).not.toContain('Targets closer than');
    expect(stepEl('target').textContent).not.toMatch(/Elapsed/);
    cleanup();
    await toTarget(tech({ windowMinutes: [8, 12], maxRisk: 'high' }), 'Mudkip', R_TARGETS);
    expect(stepEl('target').textContent).toContain('(using your 8–12min window in Settings)');
  });

  it('the Target row shows the shiny seeds and natures the chosen play time can reach once it is picked', async () => {
    await toTarget(R_ONLY, 'Mudkip', R_TARGETS);
    await waitTargets();
    const row = targets().find((tr) => cell(tr, 0) === '08m 02s 27F')!;
    const firstSeed = cell(row, 1).split(', ')[0]!;
    fireEvent.click(row);
    fireEvent.click(screen.getByTestId('use-target'));
    const summary = document.querySelector('[data-step=target] .sum')!.textContent!;
    expect(summary).toMatch(new RegExp(`^08m 02s 27F · .*${firstSeed} · [A-Za-z]+`));
  });

  it('nothing arms by itself, and Arm switches to the armed view with the tabs disabled', async () => {
    await toArm();
    expect(document.querySelector('[data-testid=armed]')).toBeNull();
    fireEvent.click(run().getByRole('button', { name: 'Commit to target' }));
    expect(document.querySelector('[data-testid=armed]')).toBeTruthy();
    expect(screen.getByTestId('remaining').textContent).toBe(((T_MS - (clock - 1000)) / 1000).toFixed(3));
    for (const name of ['Calculator', 'Identify', 'Log', 'Settings']) {
      expect((screen.getByRole('tab', { name }) as HTMLButtonElement).disabled).toBe(true);
    }
    expect((screen.getByRole('tab', { name: 'Run' }) as HTMLButtonElement).disabled).toBe(false);
    expect(screen.getByTestId('armed-character').textContent).toContain('ＺＺＺＧＧ · boy · Mudkip · XX:00');
    expect(document.querySelector('.sweep')).toBeTruthy();
  });

  it('keeps Frame and Offset in a collapsed Details section, with the Arm button and the target time outside it', async () => {
    await toArm();
    const details = document.querySelector('[data-testid=arm-details]') as HTMLDetailsElement;
    expect(details.tagName).toBe('DETAILS');
    expect(details.open).toBe(false); // collapsed until the owner wants to check the numbers
    expect(details.querySelector('summary')!.textContent).toBe('Details');
    expect(details.contains(run().getByLabelText('Frame'))).toBe(true);
    expect(details.contains(run().getByLabelText('Offset'))).toBe(true);
    expect(run().getByLabelText('Offset').textContent).toBe(String(offsetMs(R_PLAY, DEFAULT_PLAN)));
    expect(details.textContent).toContain('Frame (submitted)');
    expect(details.contains(run().getByRole('button', { name: 'Commit to target' }))).toBe(false);
    expect(details.contains(screen.getByTestId('from-now'))).toBe(false);
  });

  it('has no pre-arm frame adjustment, since Bias covers it', async () => {
    await toArm();
    expect(run().queryByLabelText('Plus one frame')).toBeNull();
    expect(run().queryByLabelText('Minus one frame')).toBeNull();
    expect(run().queryByLabelText('Frames adjusted')).toBeNull();
    expect(stepEl('arm').textContent).not.toContain('Adjust frame');
    expect(run().getByRole('button', { name: 'Commit to target' })).toBeTruthy();
  });

  it('Arm is disabled with the reason when the target is too close', async () => {
    await toArm();
    clock = 1000 + T_MS - 4000; // 4s before the target: needs 6.5s
    await waitFor(() => expect((run().getByRole('button', { name: 'Commit to target' }) as HTMLButtonElement).disabled).toBe(true), { timeout: 5000 });
    expect(stepEl('arm').textContent).toContain('Too close to commit: 2.5s short of the 6.5s needed');
  });

  it('says too late, not too close, once the cue time has passed', async () => {
    await toArm();
    clock = 1000 + T_MS + 60_000; // a minute past the cue time
    await waitFor(() => expect(stepEl('arm').textContent).toMatch(/Too late to commit: the cue time passed 1:0\d\.\d ago/), { timeout: 5000 });
    expect(stepEl('arm').textContent).not.toContain('Too close');
    expect((run().getByRole('button', { name: 'Commit to target' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('Pick a different target returns to the Target step with the stopwatch and TID kept, tabs still locked until Start over', async () => {
    await toArm();
    fireEvent.click(run().getByRole('button', { name: 'Commit to target' }));
    fireEvent.click(screen.getByText('Pick a different target'));
    expect(document.querySelector('[data-testid=armed]')).toBeNull();
    expect(mode('target')).toBe('active');
    expect(stepEl('tid').textContent).toContain('TID 17070 · SID 2128 · frame 4500');
    expect((screen.getByRole('tab', { name: 'Settings' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Start over' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yes, start over' }));
    expect((screen.getByRole('tab', { name: 'Settings' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('locks the other tabs as soon as the stopwatch starts, not only when armed', async () => {
    await toArm();
    expect(document.querySelector('[data-testid=armed]')).toBeNull();
    for (const name of ['Calculator', 'Identify', 'Log', 'Settings']) {
      expect((screen.getByRole('tab', { name }) as HTMLButtonElement).disabled).toBe(true);
    }
    expect((screen.getByRole('tab', { name: 'Run' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('keeps showing the Run for a tab hash while the stopwatch runs, and opens that tab after Start over', async () => {
    await toArm();
    window.location.hash = '#settings';
    fireEvent(window, new HashChangeEvent('hashchange'));
    expect(screen.getByRole('tab', { name: 'Run' }).getAttribute('aria-selected')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Start over' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yes, start over' }));
    expect(screen.getByRole('tab', { name: 'Settings' }).getAttribute('aria-selected')).toBe('true');
  });

  it('tells a screen reader about the step and the commit through one status region', async () => {
    const live = () => screen.getByTestId('announcer');
    await toArm();
    expect(live().getAttribute('role')).toBe('status');
    expect(live().textContent).toBe('Step 5 of 5: Commit.');
    fireEvent.click(run().getByRole('button', { name: 'Commit to target' }));
    expect(live().textContent).toBe('Committed. The timer is running.');
    // Nothing the stopwatch or the cues do is announced, only the step and the commit.
    expect(live().textContent).not.toMatch(/\d+:\d+/);
  });

  it('arrow keys skip the tabs the stopwatch has locked', async () => {
    await toArm();
    const run = screen.getByRole('tab', { name: 'Run' });
    fireEvent.keyDown(run, { key: 'ArrowRight' });
    fireEvent.keyDown(run, { key: 'End' });
    expect(run.getAttribute('aria-selected')).toBe('true');
    expect(screen.getAllByRole('tab').filter((t) => t.getAttribute('aria-selected') === 'true')).toHaveLength(1);
  });

  it('changing the starter after picking a target clears it, until armed', async () => {
    await toArm();
    fireEvent.click(within(stepEl('plan')).getByText('edit'));
    fireEvent.click(run().getByLabelText('Torchic'));
    expect(mode('target')).toBe('active');
    expect(mode('arm')).toBe('locked');
  });
});

describe('Target step: every target over the risk limit', () => {
  const openTargets = async (maxRisk: Technique['maxRisk']) => {
    await toTarget(tech({ windowMinutes: [5, 5], maxRisk }), 'Mudkip', POOR().runner); // Medium path risk, so the options open first
    await waitFor(() => expect(screen.getByTestId('use-option')).toBeTruthy());
    fireEvent.click(screen.getByTestId('use-option'));
    await waitTargets();
  };
  it('says that all are listed', async () => {
    await openTargets('low');
    expect(screen.getByTestId('over-risk').textContent).toBe('No target is within your Low risk limit, so all are listed.');
    expect(targets().length).toBe(4);
  });
  it('does not count a passed play time as within the limit', async () => {
    const later = poorTargets(3).map((x) => ({ ...x, frames: x.frames + 1800 }));
    const passed = { frames: POOR_START, seeds: [0xf500], coverage: 8 }; // Low risk, but gone by the time the list is made
    await toTarget(tech({ windowMinutes: [5, 5], maxRisk: 'low' }), 'Mudkip', fixedPlanRunner([passed, ...later]).runner);
    await waitTargets();
    expect(screen.queryByTestId('over-risk')).toBeNull();
    clock += 390_000;
    await waitFor(() => expect(screen.getByTestId('update-list')).toBeTruthy());
    fireEvent.click(screen.getByTestId('update-list'));
    expect(screen.getByTestId('over-risk').textContent).toBe('No target is within your Low risk limit, so all are listed.');
    for (const x of later) expect(targets().some((tr) => cell(tr, 0) === formatPlayTime(x.frames))).toBe(true);
  });
  it('says nothing when the limit hides none', async () => {
    await openTargets('high');
    expect(screen.queryByTestId('over-risk')).toBeNull();
  });
});
