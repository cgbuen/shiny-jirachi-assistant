// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { Identify } from '../src/ui/identify';
import { DEFAULT_CHARACTER } from '../src/core/checksum';
import { parseIdentify } from '../src/state/identify';
import type { KeyValueStore } from '../src/state/persist';

afterEach(cleanup);

const typed = {
  observations: [{ level: 7, stats: [26, 15, 14, 15, 15, 16], evs: [0, 0, 0, 0, 0, 4], nature: 'Hasty' }, { level: 10, stats: [33, 1, 1, 1, 1, 1], evs: [0, 0, 0, 0, 0, 0], nature: 'Hasty' }],
  berry: 'Salac', aim: '9359', tune: false, range: 30, approx: '8:02', approxRange: 3,
};
function memoryStore() {
  let v = JSON.stringify({ identify: typed });
  const store: KeyValueStore = { getItem: () => v, setItem: (_k, s) => { v = s; } };
  return { store, saved: () => parseIdentify(JSON.parse(v).identify) };
}
const view = (store: KeyValueStore, finishedRun: number | null) =>
  <Identify store={store} character={DEFAULT_CHARACTER} hasIds={false} lastAim={null} finishedRun={finishedRun} />;
const cleared = { observations: [{ level: 5, stats: [0, 0, 0, 0, 0, 0], evs: [0, 0, 0, 0, 0, 0], nature: '' }], berry: 'any', aim: '', approx: '' };
const kept = { tune: false, range: 30, approxRange: 3 };

describe('Identify: clearing', () => {
  it('keeps what was typed while no Run has finished', () => {
    const m = memoryStore();
    const r = render(view(m.store, null));
    r.rerender(view(m.store, null));
    expect(m.saved()).toMatchObject({ aim: '9359', berry: 'Salac' });
  });
  it('clears the Jirachi inputs when a Run finishes, and keeps the display settings', async () => {
    const m = memoryStore();
    const r = render(view(m.store, null));
    r.rerender(view(m.store, 1000));
    await screen.findByRole('button', { name: 'Clear' });
    await new Promise((done) => setTimeout(done, 50));
    expect(m.saved()).toMatchObject({ ...cleared, ...kept });
  });
  it('clears with the Clear button, which is then disabled', async () => {
    const m = memoryStore();
    render(view(m.store, null));
    const button = screen.getByRole('button', { name: 'Clear' }) as HTMLButtonElement;
    expect(button.disabled).toBe(false);
    fireEvent.click(button);
    await new Promise((done) => setTimeout(done, 50));
    expect(m.saved()).toMatchObject({ ...cleared, ...kept });
    expect(button.disabled).toBe(true);
  });
});
