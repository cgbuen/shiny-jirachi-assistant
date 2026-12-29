// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import { App } from '../src/app';
import { playTimeFrames } from '../src/core/checksum';
import { DEFAULT_TECHNIQUE, bestNudgeAt, nearestNudgeTime, OUTCOMES, type Technique } from '../src/core/planner';
import { nudgeRows } from '../src/core/nudge';
import { spreadOf } from '../src/core/jirachi';
import { SHINY_SEEDS } from '../src/core/shiny';
import type { OptionVariant } from '../src/core/shiny';
import { runCharacter, initialRun, DEFAULT_RUN_PLAN } from '../src/state/run';
import type { KeyValueStore } from '../src/state/persist';
import { fixedPlanRunner } from './support/fixed-plan';

let clock = 0;
beforeEach(() => { clock = 1000; vi.spyOn(performance, 'now').mockImplementation(() => clock); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const memoryStore = (): KeyValueStore => { let v: string | null = null; return { getItem: () => v, setItem: (_k, s) => { v = s; } }; };
const run = () => within(document.getElementById('panel-run')!);
const setInput = (label: string, v: string) => fireEvent.input(run().getByLabelText(label), { target: { value: v } });
// Some outcomes have a nudge at 8m02s27f and some do not.
const TECH: Technique = { ...DEFAULT_TECHNIQUE, windowMinutes: [8, 8], maxRisk: 'high' };
const P = playTimeFrames(8, 2, 27);
const R = (() => { const s = initialRun({ name: 'ＺＺＺＧＧ', gender: 'Boy', starter: 'Mudkip', clock: 'XX:00', natures: DEFAULT_RUN_PLAN.natures }); return runCharacter({ ...s, id: { frame: 4500, tid: 17070, sid: 2128 } }); })();
const outcomeIndex = OUTCOMES.map((_, i) => i);
const withNudge = outcomeIndex.filter((i) => bestNudgeAt(R, OUTCOMES[i]!, P) !== null);
const withoutNudge = outcomeIndex.filter((i) => bestNudgeAt(R, OUTCOMES[i]!, P) === null);

async function armed(opts: { runner?: ReturnType<typeof fixedPlanRunner>['runner']; technique?: Technique; nature?: number } = {}) {
  render(<App store={memoryStore()} planRunner={opts.runner ?? fixedPlanRunner([P]).runner} technique={opts.technique ?? TECH} reducedMotion={false} />);
  for (const ch of Array.from('ＺＺＺＧＧ')) fireEvent.click(run().getByLabelText(ch));
  fireEvent.click(run().getByLabelText('Mudkip'));
  fireEvent.click(run().getByText('Continue to Start →'));
  fireEvent.click(run().getByRole('button', { name: 'Start' }));
  setInput('TID (read from the game)', '17070');
  setInput('SID (optional)', '2128');
  fireEvent.click(run().getByText(/^Use frame 4500/));
  await waitFor(() => expect(document.querySelectorAll('[data-testid=targets] tbody tr').length).toBeGreaterThan(0), { timeout: 20_000 });
  if (opts.nature !== undefined) fireEvent.change(document.getElementById('target-nature')!, { target: { value: String(opts.nature) } });
  const row = [...document.querySelectorAll('[data-testid=targets] tbody tr')].find((tr) => tr.children[0]!.textContent === '08m 02s 27F')!;
  fireEvent.click(row);
  fireEvent.click(screen.getByTestId('use-target'));
  fireEvent.click(run().getByRole('button', { name: 'Commit to target' }));
}
const tick = (name: string) => fireEvent.click(run().getByLabelText(name));
const values = () => [...document.querySelectorAll('[data-testid=nudge-panel] table tbody tr')].map((tr) => tr.children[1]!.textContent);
const variantValues = (v: OptionVariant) => [v.textSpeed, v.battleScene, v.battleStyle, v.sound, v.buttonMode, v.frameType].map(String);
/** True when the panel shows the no-nudge view (the nearest play time, or a note that there is none). */
const noNudge = () => screen.queryByTestId('reaim-row') !== null || screen.queryByTestId('no-reaim') !== null;

describe('Nudge panel with a nature asked for', () => {
  // An outcome with a nudge at P, the seed that nudge reaches, and another shiny seed no option combination reaches for it at P.
  const o = withNudge[0]!;
  const reached = bestNudgeAt(R, OUTCOMES[o]!, P)!;
  const other = SHINY_SEEDS.find((sd) => sd !== reached.seed && bestNudgeAt(R, OUTCOMES[o]!, P, sd) === null)!;
  // One play time offered for two natures, so the Target step shows the Nature choice (the fixed list stands in for the planner).
  const both = () => fixedPlanRunner([{ frames: P, seeds: [reached.seed, other] }]).runner;
  const technique: Technique = { ...DEFAULT_TECHNIQUE, windowMinutes: [8, 8], maxRisk: 'high' };
  const tickOutcome = () => { const x = OUTCOMES[o]!; if (x.zigzagoon) tick('Zigzagoon'); if (x.wurmple) tick('Wurmple'); if (x.wingull) tick('Wingull'); };

  it('this fixture has a seed without a nudge for the outcome, and its nature differs', () => {
    expect(other).toBeDefined();
    expect(spreadOf(other).nature).not.toBe(spreadOf(reached.seed).nature);
  });

  it('asking for the nature the nudge reaches shows that nudge', async () => {
    await armed({ runner: both(), technique, nature: reached.seed });
    tickOutcome();
    expect(noNudge()).toBe(false);
    expect(values()).toEqual(variantValues(reached.variant));
  });

  it('asking for a nature the outcome cannot reach shows no nudge, even though another seed has one', async () => {
    await armed({ runner: both(), technique, nature: other });
    tickOutcome();
    expect(noNudge()).toBe(true); // the unrestricted best nudge exists (it reaches another seed) but is not the wanted nature
  });

  it('with no nature asked for the best nudge is shown as before', async () => {
    await armed({ runner: both(), technique });
    tickOutcome();
    expect(values()).toEqual(variantValues(reached.variant));
  });
});

describe('Nudge panel', () => {
  const reachedAtP = SHINY_SEEDS.find((sd) => OUTCOMES.some((o) => bestNudgeAt(R, o, P, sd) !== null))!;
  it('shows the starter, the rival starter and Poochyena as ticked and disabled, then the three encounters you tick, in one grid', async () => {
    await armed();
    const panel = screen.getByTestId('nudge-panel');
    const all = [...within(screen.getByTestId('seen')).getAllByRole('checkbox')] as HTMLInputElement[];
    expect(all.map((c) => c.closest('label')!.textContent)).toEqual(['Mudkip', 'Treecko', 'Poochyena', 'Zigzagoon', 'Wurmple', 'Wingull']);
    expect(all.slice(0, 3).every((c) => c.checked && c.disabled)).toBe(true);
    expect(all.slice(3).every((c) => !c.disabled && !c.checked)).toBe(true);
    expect(panel.textContent).toContain('Check off Pokemon you encounter during the run (the first 3 are already counted by required battles):');
    expect(panel.textContent).not.toContain('Already counted');
  });

  it('the Game Options card says the options change, to set them at the lab, and to save twice with yes on the final cue', async () => {
    await armed();
    const text = screen.getByTestId('nudge-panel').textContent!;
    expect(text).toContain('The options above change as you check off Pokemon, and the Identify tab uses them after this run. Back at the lab, set the final game options before you save. Save twice, and on the second save choose yes at the overwrite prompt on the final cue.');
    expect(screen.queryByTestId('save-prompts')).toBeNull(); // no separate line outside the card
    expect(screen.getByTestId('armed-character').textContent).not.toContain('read only');
  });

  it('this fixture has outcomes with and without a nudge at the planned time', () => {
    expect(withNudge.length).toBeGreaterThan(0);
    expect(withoutNudge.length).toBeGreaterThan(0);
  });

  it('starts with nothing seen, and ticking a species changes the table to that outcome', async () => {
    await armed();
    expect(document.querySelector('[data-testid=nudge-panel]')).toBeTruthy();
    const key = (z: boolean, w: boolean, g: boolean) => OUTCOMES.findIndex((o) => o.zigzagoon === z && o.wurmple === w && o.wingull === g);
    const expectFor = (z: boolean, w: boolean, g: boolean) => {
      const n = bestNudgeAt(R, OUTCOMES[key(z, w, g)]!, P);
      if (n) { expect(noNudge()).toBe(false); expect(values()).toEqual(variantValues(n.variant)); }
      else expect(noNudge()).toBe(true);
    };
    expectFor(false, false, false);
    tick('Zigzagoon'); expectFor(true, false, false);
    tick('Wurmple'); expectFor(true, true, false);
    tick('Wingull'); expectFor(true, true, true);
    tick('Zigzagoon'); expectFor(false, true, true);
  });

  it('lists the option changes for a nudge, and the list follows the species ticked', async () => {
    await armed();
    const combos = [[false, false, false], [true, false, false], [false, true, false], [false, false, true], [true, true, false], [true, false, true], [false, true, true], [true, true, true]] as const;
    const asked = combos.map(([z, w, g]) => {
      const n = bestNudgeAt(R, OUTCOMES.find((o) => o.zigzagoon === z && o.wurmple === w && o.wingull === g)!, P);
      return { z, w, g, items: n ? nudgeRows(n.variant) : null };
    });
    const first = asked.find((a) => a.items !== null)!;
    const other = asked.find((a) => a.items !== null && !first.items!.every((i) => a.items!.some((j) => j.key === i.key)));
    const setTicks = (a: { z: boolean; w: boolean; g: boolean }) => {
      for (const [n, want] of [['Zigzagoon', a.z], ['Wurmple', a.w], ['Wingull', a.g]] as const) {
        if ((run().getByLabelText(n) as HTMLInputElement).checked !== want) tick(n);
      }
    };
    const shown = () => [...document.querySelectorAll('[data-testid=nudge-panel] table tbody tr')].map((tr) => tr.children[1]!.textContent);
    setTicks(first);
    expect(shown()).toEqual(first.items!.map((i) => i.value));
    expect(other).toBeTruthy();
    setTicks(other!);
    expect(shown()).toEqual(other!.items!.map((i) => i.value));
    expect(shown()).not.toEqual(first.items!.map((i) => i.value));
  });

  it('names the seed and nature being aimed at under the countdown, and follows the encounters ticked', async () => {
    await armed();
    const key = (z: boolean, w: boolean, g: boolean) => OUTCOMES.findIndex((o) => o.zigzagoon === z && o.wurmple === w && o.wingull === g);
    const aim = () => screen.queryByTestId('armed-aim')?.textContent ?? null;
    const expectFor = (z: boolean, w: boolean, g: boolean) => {
      const n = bestNudgeAt(R, OUTCOMES[key(z, w, g)]!, P);
      if (n) expect(aim()).toBe(` · ${n.seed.toString(16).toUpperCase().padStart(4, '0')} · ${spreadOf(n.seed).nature}`);
      else expect(aim()).toBeNull();
    };
    expectFor(false, false, false);
    tick('Zigzagoon'); expectFor(true, false, false);
    tick('Wurmple'); expectFor(true, true, false);
    tick('Wingull'); expectFor(true, true, true);
  });

  it('lists every game option with its value, in a table with two columns and no checkboxes', async () => {
    await armed();
    const rows = [...document.querySelectorAll('[data-testid=nudge-panel] table tbody tr')];
    expect(rows.map((tr) => tr.children[0]!.textContent)).toEqual(['Text speed', 'Battle scene', 'Battle style', 'Sound', 'Button mode', 'Frame type']);
    for (const tr of rows) { expect(tr.children).toHaveLength(2); expect(tr.children[1]!.textContent).not.toBe(''); }
    expect([...document.querySelectorAll('[data-testid=nudge-panel] table thead th')].map((th) => th.textContent)).toEqual(['Game option', 'Set to']);
    expect(document.querySelectorAll('[data-testid=nudge-panel] table input').length).toBe(0);
  });

  // A seed no option combination reaches at P with only the required battles (or with Zigzagoon too), but one does later.
  const laterOnly = (z: boolean, sd: number) => {
    const o = OUTCOMES.find((x) => x.zigzagoon === z && !x.wurmple && !x.wingull)!;
    return bestNudgeAt(R, o, P, sd) === null && nearestNudgeTime(R, o, P, P + 1, 20_000, sd) !== null;
  };
  const unreachable = SHINY_SEEDS.find((sd) => laterOnly(false, sd) && laterOnly(true, sd))!;
  const armedUnreachable = () => armed({ runner: fixedPlanRunner([{ frames: P, seeds: [reachedAtP, unreachable] }]).runner, nature: unreachable });

  it('with no nudge and nothing ticked, stays calm: no warning, no table, a plain Move target button', async () => {
    await armedUnreachable();
    const panel = screen.getByTestId('nudge-panel');
    expect(panel.classList.contains('bad')).toBe(false);
    expect(panel.textContent).toContain('No options to set yet. Check off Pokemon as you meet them and this will update.');
    expect(screen.getByTestId('reaim-row').textContent).toMatch(/^Back at the lab without meeting any of these three\? Move your target \d+ frames? (later|earlier), to .+, and set: /);
    expect(panel.querySelector('table')).toBeNull();
    expect(run().getByRole('button', { name: 'Move target' }).classList.contains('primary')).toBe(false);
  });

  it('with no nudge and a species ticked, warns and names the new play time on the button', async () => {
    await armedUnreachable();
    tick('Zigzagoon');
    const panel = screen.getByTestId('nudge-panel');
    expect(noNudge()).toBe(true);
    expect(panel.classList.contains('bad')).toBe(true);
    expect(panel.textContent).toContain("This play time won't work with the Pokemon you met.");
    expect(run().getByRole('button', { name: /^Move target to \d+m / }).classList.contains('primary')).toBe(true);
  });

  it('with no nudge, offers the nearest play time and re-submits it, and Undo restores the old one', async () => {
    await armed();
    const a = asFor(withoutNudge[0]!);
    for (const [n, want] of [['Zigzagoon', a.zigzagoon], ['Wurmple', a.wurmple], ['Wingull', a.wingull]] as const) {
      if (want) tick(n);
    }
    expect(noNudge()).toBe(true);
    expect(screen.getByTestId('reaim-row')).toBeTruthy();
    expect(screen.getByTestId('nudge-panel').textContent).not.toContain('Only offered');
    const before = screen.getByTestId('armed-target').textContent;
    expect(run().queryByRole('button', { name: 'Undo' })).toBeNull(); // nothing to undo yet
    fireEvent.click(run().getByRole('button', { name: /^Move target/ }));
    expect(screen.getByTestId('undo-row').textContent).toContain('The aim was moved from');
    expect(screen.getByTestId('undo-row').querySelectorAll('button')).toHaveLength(1); // after a move the nearest time is gone: Undo alone on the row
    expect(screen.getByTestId('armed-target').textContent).not.toBe(before);
    expect(noNudge()).toBe(false); // a nudge exists again: the table is back
    fireEvent.click(run().getByRole('button', { name: 'Undo' }));
    expect(screen.getByTestId('armed-target').textContent).toBe(before);
    expect(run().queryByRole('button', { name: 'Undo' })).toBeNull();
  });
});

function asFor(i: number) { return OUTCOMES[i]!; }
