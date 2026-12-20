// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import { App } from '../src/app';
import { formatPlayTime, playTimeFrames } from '../src/core/checksum';
import { DEFAULT_TECHNIQUE, bestNudgeAt, OUTCOMES, type Technique } from '../src/core/planner';
import { nudgeItems } from '../src/core/nudge';
import { spreadOf } from '../src/core/jirachi';
import type { OptionVariant } from '../src/core/shiny';
import { runCharacter, initialRun } from '../src/state/run';
import type { KeyValueStore } from '../src/state/persist';
import { chunkedPlanRunner } from '../src/worker/plan-runner';

let clock = 0;
beforeEach(() => { clock = 1000; vi.spyOn(performance, 'now').mockImplementation(() => clock); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const memoryStore = (): KeyValueStore => { let v: string | null = null; return { getItem: () => v, setItem: (_k, s) => { v = s; } }; };
const run = () => within(document.getElementById('panel-run')!);
const setInput = (label: string, v: string) => fireEvent.input(run().getByLabelText(label), { target: { value: v } });
// R's own options as the baseline, with two-change nudges so some outcomes have a nudge at 8m02s27f and some do not.
const TECH: Technique = {
  ...DEFAULT_TECHNIQUE,
  baseline: { textSpeed: 'Fast', battleScene: 'Off', battleStyle: 'Set', sound: 'Stereo', buttonMode: 'L=A', frameType: 2 },
  nudgeLimit: 1, windowMinutes: [8, 8], minCoverage: 1,
};
const P = playTimeFrames(8, 2, 27);
const R = (() => { const s = initialRun({ name: 'ＺＺＺＧＧ', gender: 'Boy', starter: 'Mudkip', clock: 'XX:00' }); return { ...runCharacter({ ...s, id: { frame: 4500, tid: 17070, sid: 2128 } }), ...TECH.baseline }; })();
const outcomeIndex = OUTCOMES.map((_, i) => i);
const withNudge = outcomeIndex.filter((i) => bestNudgeAt(R, OUTCOMES[i]!, TECH, P) !== null);
const withoutNudge = outcomeIndex.filter((i) => bestNudgeAt(R, OUTCOMES[i]!, TECH, P) === null);

async function armed() {
  render(<App store={memoryStore()} planRunner={chunkedPlanRunner} technique={TECH} reducedMotion={false} />);
  for (const ch of Array.from('ＺＺＺＧＧ')) fireEvent.click(run().getByLabelText(ch));
  fireEvent.click(run().getByLabelText('Mudkip'));
  fireEvent.click(run().getByText('Continue to Start →'));
  fireEvent.click(run().getByRole('button', { name: 'Start' }));
  setInput('TID (read from the game)', '17070');
  setInput('SID (optional)', '2128');
  fireEvent.click(run().getByText('Use frame 4500'));
  await waitFor(() => expect(document.querySelectorAll('[data-testid=targets] tbody tr').length).toBeGreaterThan(0), { timeout: 20_000 });
  const row = [...document.querySelectorAll('[data-testid=targets] tbody tr')].find((tr) => tr.children[0]!.textContent === '08m 02s 27F')!;
  fireEvent.click(row);
  fireEvent.click(run().getByText('Use this target'));
  fireEvent.click(run().getByRole('button', { name: 'Arm' }));
}
const tick = (name: string) => fireEvent.click(run().getByLabelText(name));
const values = () => [...document.querySelectorAll('[data-testid=nudge-panel] table tbody tr')].map((tr) => tr.children[1]!.textContent);
const variantValues = (v: OptionVariant) => [v.textSpeed, v.battleScene, v.battleStyle, v.sound, v.buttonMode, v.frameType].map(String);
const status = () => screen.getByTestId('nudge-status').textContent!;

describe('Nudge panel', () => {
  it('this fixture has outcomes with and without a nudge at the planned time', () => {
    expect(withNudge.length).toBeGreaterThan(0);
    expect(withoutNudge.length).toBeGreaterThan(0);
  });

  it('starts with nothing seen, and ticking a species changes the status to that outcome', async () => {
    await armed();
    expect(document.querySelector('[data-testid=nudge-panel]')).toBeTruthy();
    const key = (z: boolean, w: boolean, g: boolean) => OUTCOMES.findIndex((o) => o.zigzagoon === z && o.wurmple === w && o.wingull === g);
    const expectFor = (z: boolean, w: boolean, g: boolean) => {
      const n = bestNudgeAt(R, OUTCOMES[key(z, w, g)]!, TECH, P);
      if (n) { expect(screen.queryByTestId('nudge-status')).toBeNull(); expect(values()).toEqual(variantValues(n.variant)); }
      else expect(status()).toContain('no nudge');
    };
    expectFor(false, false, false);
    tick('Zigzagoon'); expectFor(true, false, false);
    tick('Wurmple'); expectFor(true, true, false);
    tick('Wingull'); expectFor(true, true, true);
    tick('Zigzagoon'); expectFor(false, true, true);
  });

  it('lists the option changes for a nudge and warns when a marked item no longer applies', async () => {
    await armed();
    const combos = [[false, false, false], [true, false, false], [false, true, false], [false, false, true], [true, true, false], [true, false, true], [false, true, true], [true, true, true]] as const;
    const asked = combos.map(([z, w, g]) => {
      const n = bestNudgeAt(R, OUTCOMES.find((o) => o.zigzagoon === z && o.wurmple === w && o.wingull === g)!, TECH, P);
      return { z, w, g, items: n ? nudgeItems(TECH.baseline, n.variant) : null };
    });
    const first = asked.find((a) => a.items && a.items.length > 0)!;
    const other = asked.find((a) => a.items !== null && a.items.length > 0 && !a.items.every((i) => first.items!.some((j) => j.key === i.key)));
    const setTicks = (a: { z: boolean; w: boolean; g: boolean }) => {
      for (const [n, want] of [['Zigzagoon', a.z], ['Wurmple', a.w], ['Wingull', a.g]] as const) {
        if ((run().getByLabelText(n) as HTMLInputElement).checked !== want) tick(n);
      }
    };
    setTicks(first);
    const boxes = first.items!.map((i) => run().getByLabelText(`${i.option} set in the game`));
    expect(screen.getByTestId('nudge-panel').textContent).toContain(first.items![0]!.option);
    boxes.forEach((b) => fireEvent.click(b));
    expect(document.querySelector('[data-testid=stale-warning]')).toBeNull();
    expect(other).toBeTruthy();
    setTicks(other!);
    expect(screen.getByTestId('stale-warning').textContent).toContain('already marked');
  });

  it('names the seed and nature being aimed at, and follows the encounters ticked', async () => {
    await armed();
    const key = (z: boolean, w: boolean, g: boolean) => OUTCOMES.findIndex((o) => o.zigzagoon === z && o.wurmple === w && o.wingull === g);
    const aim = () => screen.queryByTestId('nudge-aim')?.textContent ?? null;
    const expectFor = (z: boolean, w: boolean, g: boolean) => {
      const n = bestNudgeAt(R, OUTCOMES[key(z, w, g)]!, TECH, P);
      if (n) expect(aim()).toBe(`Aiming at seed ${n.seed.toString(16).toUpperCase().padStart(4, '0')} · ${spreadOf(n.seed).nature}`);
      else expect(aim()).toBeNull();
    };
    expectFor(false, false, false);
    tick('Zigzagoon'); expectFor(true, false, false);
    tick('Wurmple'); expectFor(true, true, false);
    tick('Wingull'); expectFor(true, true, true);
  });

  it('lists every game option with its value and a Done box', async () => {
    await armed();
    const rows = [...document.querySelectorAll('[data-testid=nudge-panel] table tbody tr')];
    expect(rows.map((tr) => tr.children[0]!.textContent)).toEqual(['Text speed', 'Battle scene', 'Battle style', 'Sound', 'Button mode', 'Frame type']);
    for (const tr of rows) expect(tr.children[1]!.textContent).not.toBe('');
    expect(document.querySelectorAll('[data-testid=nudge-panel] table tbody input[type=checkbox]').length).toBe(6);
  });

  it('with no nudge, offers the nearest play time and re-submits it, and Undo restores the old one', async () => {
    await armed();
    const a = asFor(withoutNudge[0]!);
    for (const [n, want] of [['Zigzagoon', a.zigzagoon], ['Wurmple', a.wurmple], ['Wingull', a.wingull]] as const) {
      if (want) tick(n);
    }
    expect(status()).toContain('no nudge');
    expect(screen.getByTestId('reaim-row')).toBeTruthy();
    const before = screen.getByTestId('armed-target').textContent;
    fireEvent.click(run().getByRole('button', { name: /Re-submit for/ }));
    expect(screen.getByTestId('armed-target').textContent).not.toBe(before);
    expect(screen.queryByTestId('nudge-status')).toBeNull(); // a nudge exists again: the table is back
    fireEvent.click(run().getByRole('button', { name: 'Undo' }));
    expect(screen.getByTestId('armed-target').textContent).toBe(before);
  });

  it('plus and minus one frame change the shown target and Undo steps back', async () => {
    await armed();
    const before = screen.getByTestId('armed-target').textContent;
    fireEvent.click(run().getByRole('button', { name: '+1 frame' }));
    expect(screen.getByTestId('armed-target').textContent).toContain('+1 frames');
    const n = bestNudgeAt(R, OUTCOMES[7]!, TECH, P + 1); // the nudge follows the play time actually aimed at
    if (n) expect(values()).toEqual(variantValues(n.variant));
    else expect(status()).toContain(formatPlayTime(P + 1));
    fireEvent.click(run().getByRole('button', { name: 'Undo' }));
    expect(screen.getByTestId('armed-target').textContent).toBe(before);
    expect((run().getByRole('button', { name: 'Undo' }) as HTMLButtonElement).disabled).toBe(true);
  });
});

function asFor(i: number) { return OUTCOMES[i]!; }
