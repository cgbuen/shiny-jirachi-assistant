// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import { App } from '../src/app';
import { DEFAULT_TECHNIQUE } from '../src/core/planner';
import type { KeyValueStore } from '../src/state/persist';
import { chunkedPlanRunner } from '../src/worker/plan-runner';

let clock = 0;
beforeEach(() => { clock = 1000; vi.spyOn(performance, 'now').mockImplementation(() => clock); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const memoryStore = (): KeyValueStore => { let v: string | null = null; return { getItem: () => v, setItem: (_k, s) => { v = s; } }; };
const run = () => within(document.getElementById('panel-run')!);
const desired = () => screen.getByTestId('desired-natures');
const summary = () => desired().querySelector('summary')!.textContent;
const tick = (name: string) => fireEvent.click(within(desired()).getByLabelText(name));
const none = () => fireEvent.click(within(desired()).getByRole('button', { name: 'None' }));
const planHead = () => document.querySelector('[data-step=plan] .sum')!.textContent;
const app = (store = memoryStore()) => render(<App store={store} planRunner={chunkedPlanRunner} technique={{ ...DEFAULT_TECHNIQUE, windowMinutes: [8, 8] }} reducedMotion={false} />);
const typeName = () => { for (const ch of Array.from('ＺＺＺＧＧ')) fireEvent.click(run().getByLabelText(ch)); };

describe('Desired natures on the Run', () => {
  it('starts closed at "any", with nine ticked in alphabetical order', () => {
    app();
    expect((desired() as HTMLDetailsElement).open).toBe(false);
    expect(summary()).toBe('Desired natures: any');
    const boxes = [...desired().querySelectorAll('label.check')];
    expect(boxes.map((b) => b.textContent)).toEqual(['Bashful', 'Careful', 'Docile', 'Hasty', 'Jolly', 'Lonely', 'Naughty', 'Serious', 'Timid']);
    expect(boxes.every((b) => b.querySelector('input')!.checked)).toBe(true);
  });

  it('cannot go on with none ticked, and says why', () => {
    app();
    typeName();
    none();
    expect(summary()).toBe('Desired natures: none');
    expect((run().getByText('Continue to Start →') as HTMLButtonElement).disabled).toBe(true);
    expect(run().getByText('Tick at least one desired nature.')).toBeTruthy();
  });

  it('shows the choice on the collapsed Plan row and keeps it after a reload', () => {
    const store = memoryStore();
    app(store);
    typeName();
    none(); tick('Timid'); tick('Jolly');
    expect(summary()).toBe('Desired natures: Jolly, Timid');
    fireEvent.click(run().getByText('Continue to Start →'));
    expect(planHead()).toContain('XX:00 · Jolly, Timid');
    cleanup();
    app(store);
    expect(summary()).toBe('Desired natures: Jolly, Timid');
  });

  it('says on the Target step which natures it is for, and lists no other', async () => {
    app();
    typeName();
    none(); tick('Timid'); tick('Jolly');
    fireEvent.click(run().getByText('Continue to Start →'));
    fireEvent.click(run().getByRole('button', { name: 'Start' }));
    fireEvent.input(run().getByLabelText('TID (read from the game)'), { target: { value: '17070' } });
    fireEvent.input(run().getByLabelText('SID (optional)'), { target: { value: '2128' } });
    fireEvent.click(run().getByText(/^Use frame 4500/));
    expect(screen.getByTestId('desired-line').textContent).toBe('Showing targets for Jolly, Timid only.');
    const done = () => screen.queryByTestId('no-desired') ?? document.querySelector('[data-testid=alternatives], [data-testid=targets]');
    await waitFor(() => expect(done()).toBeTruthy(), { timeout: 30_000 });
    const step = document.querySelector('[data-step=target]')!;
    for (const other of ['Bashful', 'Careful', 'Docile', 'Hasty', 'Lonely', 'Naughty', 'Serious']) {
      expect([...step.querySelectorAll('tbody td')].some((td) => td.textContent!.includes(other))).toBe(false);
    }
  }, 40_000);

  it('warns about the downsides inside the control', () => {
    app();
    expect(desired().textContent).toContain('Fewer natures means fewer targets.');
  });

  it('with no target for the current choice, says so and preselects the best one that has one', async () => {
    render(<App store={memoryStore()} planRunner={chunkedPlanRunner} technique={DEFAULT_TECHNIQUE} reducedMotion={false} />);
    for (const ch of Array.from('ＭＡＹ')) fireEvent.click(run().getByLabelText(ch));
    none(); tick('Timid'); tick('Jolly');
    fireEvent.click(run().getByText('Continue to Start →'));
    fireEvent.click(run().getByRole('button', { name: 'Start' }));
    fireEvent.input(run().getByLabelText('TID (read from the game)'), { target: { value: '17070' } });
    fireEvent.input(run().getByLabelText('SID (optional)'), { target: { value: '2128' } });
    fireEvent.click(run().getByText(/^Use frame 4500/));
    await waitFor(() => expect(screen.getByTestId('current-dead')).toBeTruthy(), { timeout: 60_000 });
    expect(screen.getByTestId('current-dead').textContent).toContain("Torchic · XX:00 can't reach Jolly, Timid");
    expect(screen.getByTestId('use-option').textContent).toBe('Use Mudkip · XX:00');
  }, 70_000);
});
