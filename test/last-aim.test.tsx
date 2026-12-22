// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/preact';
import { playTimeFrames } from '../src/core/checksum';
import { start } from '../src/core/scheduler';
import type { KeyValueStore } from '../src/state/persist';
import { initialRun, type RunState } from '../src/state/run';
import { useLastAim } from '../src/ui/use-last-aim';

afterEach(cleanup);
const memoryStore = (): KeyValueStore & { saved(): Record<string, unknown> } => {
  let v: string | null = null;
  return { getItem: () => v, setItem: (_k, s) => { v = s; }, saved: () => (v ? JSON.parse(v) : {}) };
};
/** An armed Run at a play time. At 08m 00s 00F (28,800) the nudge list has an aim, two frames later it has none. */
const armedAt = (frames: number): RunState => ({
  ...initialRun(), id: { frame: 4500, tid: 17070, sid: 2128 }, armed: true, target: frames, engine: { ...start(0), frame: 4413 },
});
const WITH_AIM = playTimeFrames(8, 0, 0);
const NO_AIM = WITH_AIM + 2;

describe('the last aimed target', () => {
  it('is set when an armed Run has a nudge for it', () => {
    const store = memoryStore();
    const { result } = renderHook(({ run }) => useLastAim(store, run, { bias: 3, mode: 'audio' }), { initialProps: { run: armedAt(WITH_AIM) } });
    expect(result.current).toMatchObject({ frames: WITH_AIM, bias: 3, mode: 'audio' });
    expect(store.saved()).toHaveProperty('lastAim');
  });

  it('is cleared, and its saved copy too, when a later Run is armed at a target with no nudge', () => {
    const store = memoryStore();
    const { result, rerender } = renderHook(({ run }) => useLastAim(store, run, { bias: 3, mode: 'audio' }), { initialProps: { run: armedAt(WITH_AIM) } });
    expect(result.current).not.toBeNull();
    act(() => rerender({ run: armedAt(NO_AIM) }));
    expect(result.current).toBeNull(); // Identify must not go on saying "using XXXX, the last committed target" for an older Run
    expect((store.saved() as Record<string, unknown>)['lastAim']).toBeNull();
  });

  it('keeps the aim after the Run ends, since an unarmed Run is not a new target', () => {
    const store = memoryStore();
    const { result, rerender } = renderHook(({ run }) => useLastAim(store, run, { bias: 3, mode: 'audio' }), { initialProps: { run: armedAt(WITH_AIM) } });
    act(() => rerender({ run: initialRun() }));
    expect(result.current).toMatchObject({ frames: WITH_AIM });
  });
});
