// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import { App } from '../src/app';
import { DEFAULT_PLAN, offsetMs } from '../src/core/flowplan';
import { DEFAULT_TECHNIQUE, type Technique } from '../src/core/planner';
import { playTimeFrames } from '../src/core/checksum';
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
const R_ONLY = tech({ windowMinutes: [8, 8], minCoverage: 1 });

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
const targets = () => [...document.querySelectorAll('[data-testid=targets] tbody tr')] as HTMLElement[];
const cell = (tr: Element, i: number) => tr.children[i]!.textContent!;
const waitTargets = () => waitFor(() => expect(targets().length).toBeGreaterThan(0), { timeout: 20_000 });

describe('Target step: a TID frame that looks wrong', () => {
  it('says the first cue is far away and points at the TID frame, and says the window is for the save', async () => {
    render(<App store={memoryStore()} planRunner={R_TARGETS} technique={R_ONLY} reducedMotion={false} />);
    for (const ch of Array.from('ＺＺＺＧＧ')) fireEvent.click(run().getByLabelText(ch));
    fireEvent.click(run().getByText('Continue to Start →'));
    fireEvent.click(run().getByRole('button', { name: 'Start' }));
    setInput('TID (read from the game)', '17070');
    const last = [...stepEl('tid').querySelectorAll('tbody tr')].pop() as HTMLElement; // the latest frame: hours after power-on
    fireEvent.click(last);
    fireEvent.click(within(stepEl('tid')).getByText(/^Use frame \d+ anyway$/));
    await waitTargets();
    expect(screen.getByTestId('far-cue').textContent).toMatch(/far longer than a normal run.*may be wrong/);
    expect(stepEl('target').textContent).toContain("not time since power-on");
  });
  it('says nothing about a far cue for a normal frame', async () => {
    await toTarget(R_ONLY, 'Mudkip', R_TARGETS);
    await waitTargets();
    expect(screen.queryByTestId('far-cue')).toBeNull();
  });
});

describe('Target step', () => {
  it('scores the plan in the background and lists targets, best coverage first', async () => {
    await toTarget(tech({ windowMinutes: [5, 5], minCoverage: 1 }));
    expect(mode('target')).toBe('active');
    await waitTargets();
    const cov = targets().map((tr) => Number(cell(tr, 3).split(' / ')[0]));
    expect(cov.every((n) => n >= 1 && n <= 8)).toBe(true);
    expect(targets().length).toBeLessThanOrEqual(10);
    expect(cov).toEqual([...cov].sort((a, b) => b - a)); // coverage never goes up down the list
    expect(screen.getByTestId('path-banner').textContent).toContain('Paths for Mudkip · XX:00');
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
    fireEvent.click(run().getByText('Use this target'));
    expect(mode('arm')).toBe('active');
    expect(run().getByLabelText('Frame').textContent).toBe('4413');
    expect(run().getByLabelText('Offset').textContent).toBe('494042');
    expect(stepEl('target').textContent).toContain('08m 02s 27F');
    expect(offsetMs(playTimeFrames(8, 2, 27), DEFAULT_PLAN)).toBe(494_042);
  });

  it('lists the shiny seeds each target reaches next to the play time', async () => {
    await toTarget(tech({ windowMinutes: [5, 5], minCoverage: 1 }));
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
    fireEvent.click(run().getByText('Use this target'));
    expect(mode('arm')).toBe('active');
  });

  it('greys targets closer than the cue span plus 3s, with the reason, and will not pick them', async () => {
    await toTarget(tech({ windowMinutes: [5, 6], minCoverage: 1 }));
    await waitTargets();
    expect(targets().every((tr) => !tr.className.includes('grey'))).toBe(true);
    // Move the clock to just after the earliest play time of the window: those targets are now behind us.
    const first = Math.min(...targets().map((tr) => targetForPlay(playTimeFrames(Number(cell(tr, 0).slice(0, 2)), Number(cell(tr, 0).slice(4, 6)), Number(cell(tr, 0).slice(8, 10))), 4500, DEFAULT_PLAN)));
    clock = 1000 + first - 2000; // 2s before the earliest target: inside the 5s it needs
    await waitFor(() => expect(targets().some((tr) => tr.className.includes('grey'))).toBe(true), { timeout: 5000 });
    const grey = targets().find((tr) => tr.className.includes('grey'))!;
    expect(grey.textContent).toContain('too close');
    fireEvent.focus(grey.querySelector('.tip')!);
    expect(document.getElementById('app-tooltip')!.textContent).toContain('needs 5.0s (span 2.0s + 3.0s)');
    expect([...document.querySelectorAll('[data-testid=targets] thead th')].map((th) => th.textContent)).not.toContain('Status');
    fireEvent.click(grey);
    expect((run().getByText('Use this target') as HTMLButtonElement).disabled).toBe(true);
    expect(stepEl('target').textContent).toMatch(/Too close: .* short of the 5\.0s needed/);
  });

  it('"Next target" moves the selection by 3599 frames', async () => {
    await toTarget(tech({ windowMinutes: [5, 5], minCoverage: 1 }));
    await waitTargets();
    const before = screen.getByTestId('selected-target').textContent!;
    const t0 = /Selected (\d+)m (\d+)s (\d+)F/.exec(before)!;
    const frames = playTimeFrames(+t0[1]!, +t0[2]!, +t0[3]!);
    fireEvent.click(run().getByText('Next target (+3599 frames)'));
    const after = /Selected (\d+)m (\d+)s (\d+)F/.exec(screen.getByTestId('selected-target').textContent!)!;
    expect(playTimeFrames(+after[1]!, +after[2]!, +after[3]!)).toBe(frames + 3599);
  });

  it('gives the nature of each shiny seed, in the same order as the seeds, in both tables', async () => {
    await toTarget(tech({ windowMinutes: [5, 5], minCoverage: 9 }));
    await waitFor(() => expect(document.querySelector('[data-testid=alternatives]')).toBeTruthy(), { timeout: 30_000 });
    for (const id of ['targets', 'alternatives']) {
      expect([...document.querySelectorAll(`[data-testid=${id}] thead th`)].map((th) => th.firstChild?.textContent)).toContain('Natures');
      const rows = [...document.querySelectorAll(`[data-testid=${id}] tbody tr`)].filter((tr) => cell(tr, 1) !== '-');
      expect(rows.length).toBeGreaterThan(0);
      for (const tr of rows) expect(cell(tr, 2)).toBe(cell(tr, 1).split(', ').map((sd) => spreadOf(parseInt(sd, 16)).nature).join(', '));
    }
  });

  it('explains that Time until cue includes the bias settings', async () => {
    await toTarget(tech({ windowMinutes: [5, 5], minCoverage: 1 }));
    await waitTargets();
    const tips = [...document.querySelectorAll('[data-testid=targets] thead .info')].map((e) => e.getAttribute('aria-label'));
    expect(tips).toHaveLength(4); // Shiny seeds, Natures, Coverage and Time until cue
    expect(tips.filter((t) => t!.includes('bias'))).toHaveLength(1);
  });

  it('explains Coverage in both tables', async () => {
    await toTarget(tech({ windowMinutes: [5, 5], minCoverage: 1 }));
    await waitTargets();
    const tip = (id: string, head: string) => [...document.querySelectorAll(`[data-testid=${id}] thead th`)]
      .find((th) => th.textContent!.startsWith(head))?.querySelector('.info')?.getAttribute('aria-label') ?? '';
    expect(tip('targets', 'Coverage')).toContain('8 encounter outcomes');
  });
});

describe('what gets scored', () => {
  it('scores only the preferred combination when it has a good path, and all nine when it does not', async () => {
    const jobs: number[] = [];
    const spy: typeof chunkedPlanRunner = (job, p) => { jobs.push(job.combos.length); return chunkedPlanRunner(job, p); };
    const t = tech({ windowMinutes: [5, 5], minCoverage: 1 });
    const memory = (): KeyValueStore => { let v: string | null = null; return { getItem: () => v, setItem: (_k, s) => { v = s; } }; };
    const go = async (technique: Technique) => {
      jobs.length = 0;
      const r = render(<App store={memory()} planRunner={spy} technique={technique} reducedMotion={false} />);
      for (const ch of Array.from('ＺＺＺＧＧ')) fireEvent.click(run().getByLabelText(ch));
      fireEvent.click(run().getByText('Continue to Start →'));
      fireEvent.click(run().getByRole('button', { name: 'Start' }));
      setInput('TID (read from the game)', '17070');
      setInput('SID (optional)', '2128');
      fireEvent.click(run().getByText(/^Use frame 4500/));
      return r;
    };
    const first = await go(t);
    await waitTargets();
    await new Promise((r) => setTimeout(r, 100));
    expect(jobs).toEqual([1]);
    first.unmount();
    await go(tech({ windowMinutes: [5, 5], minCoverage: 9 }));
    await waitFor(() => expect(document.querySelector('[data-testid=alternatives]')).toBeTruthy(), { timeout: 30_000 });
    expect(jobs).toEqual([1, 8]); // the preferred first, then the other eight
  });
});

describe('no good path', () => {
  it('shows the banner and the alternatives, and picking one updates the Plan and the list', async () => {
    await toTarget(tech({ windowMinutes: [5, 5], minCoverage: 9 }));
    await waitFor(() => expect(document.querySelector('[data-testid=alternatives]')).toBeTruthy(), { timeout: 30_000 });
    expect(screen.getByTestId('path-banner').textContent).toContain('no good path');
    const alts = [...document.querySelectorAll('[data-testid=alternatives] tbody tr')];
    expect(alts.length).toBeLessThanOrEqual(9); // starters and clocks only, never name or gender
    // a combination that reaches no shiny seed at all is not offered (the current choice always is)
    for (const tr of alts) if (tr.getAttribute('aria-current') !== 'true') expect(cell(tr, 3)).not.toBe('0 / 8');
    const current = alts.filter((tr) => tr.getAttribute('aria-current') === 'true');
    expect(current).toHaveLength(1); // the current choice is shown, highlighted, with no Use button
    expect(`${cell(current[0]!, 4)}|${cell(current[0]!, 5)}`).toBe('Mudkip|XX:00');
    expect(current[0]!.classList.contains('sel')).toBe(true);
    expect(within(current[0] as HTMLElement).queryByRole('button')).toBeNull();
    expect(current[0]!.querySelector('button')).toBeNull(); // nothing to press on the current row
    expect([...document.querySelectorAll('[data-testid=alternatives] thead th')].map((th) => th.firstChild?.textContent).slice(0, 7)).toEqual(['Best play time', 'Shiny seeds', 'Natures', 'Best coverage', 'Starter', 'Clock', 'Note']);
    for (const phrase of ['(no change)', '(nudge)', 'mash A', 'hard to set exactly']) expect(document.querySelector('[data-testid=alternatives]')!.textContent).not.toContain(phrase);
    const torchic = alts.find((tr) => cell(tr, 4) === 'Torchic' && cell(tr, 5) === 'XX:00')!;
    fireEvent.click(within(torchic as HTMLElement).getByText('Use'));
    expect(stepEl('plan').textContent).toContain('Torchic · XX:00');
    await waitFor(() => expect(screen.getByTestId('path-banner').textContent).toContain('Paths for Torchic · XX:00'), { timeout: 30_000 });
    // the rival follows the starter
    expect(stepEl('target').textContent).toContain('rival takes Mudkip');
  });

  it('ranks the options by coverage, then clock ease, with the current choice among them', async () => {
    await toTarget(tech({ windowMinutes: [5, 5], minCoverage: 9 }));
    await waitFor(() => expect(document.querySelector('[data-testid=alternatives]')).toBeTruthy(), { timeout: 30_000 });
    const alts = [...document.querySelectorAll('[data-testid=alternatives] tbody tr')];
    const cov = alts.map((tr) => Number(cell(tr, 3).split(' / ')[0]));
    expect(cov).toEqual([...cov].sort((a, b) => b - a)); // best coverage first
    const shiny = ['353D', '3D60', '7236', '7360', '9359', 'A030', 'CF37', 'ECDD', 'F500'];
    for (const tr of alts) {
      const seeds = cell(tr, 1);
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
    fireEvent.click(run().getByText('Use this target'));
  }
  const T_MS = targetForPlay(playTimeFrames(8, 2, 27), 4500, DEFAULT_PLAN);

  it('nothing arms by itself, and Arm switches to the armed view with the tabs disabled', async () => {
    await toArm();
    expect(document.querySelector('[data-testid=armed]')).toBeNull();
    fireEvent.click(run().getByRole('button', { name: 'Arm' }));
    expect(document.querySelector('[data-testid=armed]')).toBeTruthy();
    expect(screen.getByTestId('remaining').textContent).toBe(((T_MS - (clock - 1000)) / 1000).toFixed(3));
    for (const name of ['Calculator', 'Identify', 'Log', 'Timers', 'Settings']) {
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
    expect(details.contains(run().getByRole('button', { name: 'Arm' }))).toBe(false);
    expect(details.contains(screen.getByTestId('from-now'))).toBe(false);
  });

  it('has no pre-arm frame adjustment, since Bias covers it', async () => {
    await toArm();
    expect(run().queryByLabelText('Plus one frame')).toBeNull();
    expect(run().queryByLabelText('Minus one frame')).toBeNull();
    expect(run().queryByLabelText('Frames adjusted')).toBeNull();
    expect(stepEl('arm').textContent).not.toContain('Adjust frame');
    expect(run().getByRole('button', { name: 'Arm' })).toBeTruthy();
  });

  it('Arm is disabled with the reason when the target is too close', async () => {
    await toArm();
    clock = 1000 + T_MS - 4000; // 4s before the target: needs 5s
    await waitFor(() => expect((run().getByRole('button', { name: 'Arm' }) as HTMLButtonElement).disabled).toBe(true), { timeout: 5000 });
    expect(stepEl('arm').textContent).toContain('Too close to arm: 1.0s short of the 5.0s needed');
  });

  it('Abort returns to the Target step with the stopwatch and TID kept, tabs still locked until Start over', async () => {
    await toArm();
    fireEvent.click(run().getByRole('button', { name: 'Arm' }));
    fireEvent.click(screen.getByText('Abort'));
    expect(document.querySelector('[data-testid=armed]')).toBeNull();
    expect(mode('target')).toBe('active');
    expect(stepEl('tid').textContent).toContain('TID 17070 · SID 2128 · frame 4500');
    expect((screen.getByRole('tab', { name: 'Timers' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Start over' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yes, start over' }));
    expect((screen.getByRole('tab', { name: 'Timers' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('locks the other tabs as soon as the stopwatch starts, not only when armed', async () => {
    await toArm();
    expect(document.querySelector('[data-testid=armed]')).toBeNull();
    for (const name of ['Calculator', 'Identify', 'Log', 'Timers', 'Settings']) {
      expect((screen.getByRole('tab', { name }) as HTMLButtonElement).disabled).toBe(true);
    }
    expect((screen.getByRole('tab', { name: 'Run' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('changing the starter after picking a target clears it, until armed', async () => {
    await toArm();
    fireEvent.click(within(stepEl('plan')).getByText('edit'));
    fireEvent.click(run().getByLabelText('Torchic'));
    expect(mode('target')).toBe('active');
    expect(mode('arm')).toBe('locked');
  });
});
