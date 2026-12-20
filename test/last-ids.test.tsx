// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import { App } from '../src/app';
import { NO_EVS, statsAt } from '../src/core/identify';
import { spreadOf } from '../src/core/jirachi';
import { natureIndex } from '../src/core/natures';
import { parseLastIds } from '../src/state/identify';
import type { KeyValueStore } from '../src/state/persist';

let clock = 0;
beforeEach(() => {
  clock = 1000;
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  vi.spyOn(performance, 'now').mockImplementation(() => clock);
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); });

const memoryStore = (): KeyValueStore => { let v: string | null = null; return { getItem: () => v, setItem: (_k, s) => { v = s; } }; };
const panel = (id: string) => within(document.getElementById(`panel-${id}`)!);
const tab = (name: string) => fireEvent.click(screen.getByRole('tab', { name }));

function readTid(store: KeyValueStore) {
  const r = render(<App store={store} />);
  for (const ch of Array.from('ＺＺＺ')) fireEvent.click(panel('run').getByLabelText(ch));
  fireEvent.click(panel('run').getByText('Continue to Start →'));
  fireEvent.click(panel('run').getByRole('button', { name: 'Start' }));
  fireEvent.input(panel('run').getByLabelText('TID (read from the game)'), { target: { value: '17070' } });
  return r;
}
const startOver = () => {
  fireEvent.click(panel('run').getByText('Start over'));
  fireEvent.click(panel('run').getByText('Yes, start over'));
};
function enterF500() {
  const f = spreadOf(0xf500);
  const o = within(screen.getByRole('group', { name: 'Observation 1' }));
  fireEvent.change(o.getByLabelText('Nature'), { target: { value: f.nature } });
  fireEvent.input(o.getByLabelText('Level'), { target: { value: '5' } });
  statsAt(f.ivs, NO_EVS, natureIndex(f.nature), 5).forEach((v, i) =>
    fireEvent.input(o.getByLabelText(['HP', 'Atk', 'Def', 'SpA', 'SpD', 'Spe'][i]!), { target: { value: String(v) } }));
}

describe('parseLastIds', () => {
  it('accepts a whole, in range record and nothing else', () => {
    expect(parseLastIds({ frame: 4500, tid: 17070, sid: 2128 })).toEqual({ frame: 4500, tid: 17070, sid: 2128 });
    for (const bad of [null, 5, 'x', [], {}, { frame: 4500, tid: 17070 }, { frame: -1, tid: 1, sid: 1 }, { frame: 1.5, tid: 1, sid: 1 },
      { frame: 1, tid: 65536, sid: 1 }, { frame: 1, tid: 1, sid: 65536 }, { frame: 16_776_960, tid: 1, sid: 1 }, { frame: '1', tid: 1, sid: 1 }]) {
      expect(parseLastIds(bad)).toBeNull();
    }
    expect(parseLastIds({ frame: 0, tid: 0, sid: 0 })).toEqual({ frame: 0, tid: 0, sid: 0 });
    expect(parseLastIds({ frame: 16_776_959, tid: 65535, sid: 65535 })).toEqual({ frame: 16_776_959, tid: 65535, sid: 65535 });
  });
});

describe('the last Run\'s ids', () => {
  // Tabs are locked while a Run is going; Start over unlocks them but clears the live Run's ids.
  it('are still used by Identify after Start over', async () => {
    const store = memoryStore();
    readTid(store);
    fireEvent.click(panel('run').getByText(/Use frame/));
    startOver();
    tab('Identify');
    enterF500();
    expect(screen.getByText(/TID 17070 SID 2128/)).toBeTruthy();
    expect(screen.queryByText(/needs the TID/)).toBeNull();
  });

  it('are used by the Calculator\'s Load from Run, with the frame', () => {
    const store = memoryStore();
    readTid(store);
    fireEvent.click(panel('run').getByText(/Use frame/));
    startOver();
    tab('Calculator');
    fireEvent.click(panel('calculator').getByText('Load from Run'));
    expect((panel('calculator').getByLabelText('TID') as HTMLInputElement).value).toBe('17070');
    expect((panel('calculator').getByLabelText('SID') as HTMLInputElement).value).toBe('2128');
  });

  it('survive a reload', () => {
    const store = memoryStore();
    const a = readTid(store);
    fireEvent.click(panel('run').getByText(/Use frame/));
    a.unmount();
    render(<App store={store} />);
    tab('Identify');
    enterF500();
    expect(screen.getByText(/TID 17070 SID 2128/)).toBeTruthy();
  });

  it('are not invented: a fresh page has none', () => {
    render(<App store={memoryStore()} />);
    tab('Identify');
    enterF500();
    expect(screen.getByText(/TID not known yet/)).toBeTruthy();
  });

  it('follow the newest Run', () => {
    const store = memoryStore();
    readTid(store);
    fireEvent.click(panel('run').getByText(/Use frame/));
    startOver();
    fireEvent.click(panel('run').getByRole('button', { name: 'Continue to Start →' }));
    fireEvent.click(panel('run').getByRole('button', { name: 'Start' }));
    fireEvent.input(panel('run').getByLabelText('TID (read from the game)'), { target: { value: '5' } });
    return waitFor(() => expect(panel('run').getAllByText(/Use frame/).length).toBeGreaterThan(0)).then(() => {
      fireEvent.click(panel('run').getAllByText(/Use frame/)[0]!);
      startOver();
      tab('Identify');
      enterF500();
      expect(screen.getByText(/TID 5 SID/)).toBeTruthy();
    });
  });
});
