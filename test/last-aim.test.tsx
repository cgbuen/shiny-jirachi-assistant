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
/** A Run at a play time whose armed timer has finished. At 08m 00s 00F (28,800) the nudge list has an aim, two frames later it has none. */
const armedAt = (frames: number): RunState => ({
  ...initialRun(), id: { frame: 4500, tid: 17070, sid: 2128 }, armed: true, finished: true, target: frames, engine: { ...start(0), frame: 4413 },
});
const WITH_AIM = playTimeFrames(8, 0, 0);
const NO_AIM = WITH_AIM + 2;

describe('the last aimed target', () => {
  it('is set when the armed timer finishes on a target with a nudge', () => {
    const store = memoryStore();
    const { result } = renderHook(({ run }) => useLastAim(store, run, { bias: 3, mode: 'audio' }), { initialProps: { run: armedAt(WITH_AIM) } });
    expect(result.current).toMatchObject({ frames: WITH_AIM, bias: 3, mode: 'audio' });
    expect(store.saved()).toHaveProperty('lastAim');
  });

  it('is cleared, and its saved copy too, when a later Run finishes at a target with no nudge', () => {
    const store = memoryStore();
    const { result, rerender } = renderHook(({ run }) => useLastAim(store, run, { bias: 3, mode: 'audio' }), { initialProps: { run: armedAt(WITH_AIM) } });
    expect(result.current).not.toBeNull();
    act(() => rerender({ run: armedAt(NO_AIM) }));
    expect(result.current).toBeNull(); // Identify must not go on saying "using XXXX, the last finished target" for an older Run
    expect((store.saved() as Record<string, unknown>)['lastAim']).toBeNull();
  });

  it('keeps the aim after the Run ends, since an unarmed Run is not a new target', () => {
    const store = memoryStore();
    const { result, rerender } = renderHook(({ run }) => useLastAim(store, run, { bias: 3, mode: 'audio' }), { initialProps: { run: armedAt(WITH_AIM) } });
    act(() => rerender({ run: initialRun() }));
    expect(result.current).toMatchObject({ frames: WITH_AIM });
  });

  it('records the character and ids the Run aimed with, and they survive a reload', () => {
    const store = memoryStore();
    const run = armedAt(WITH_AIM);
    const first = renderHook(() => useLastAim(store, run, { bias: 3, mode: 'audio' }));
    const { name, gender, starter, clock } = run.plan;
    expect(first.result.current!.who).toEqual({ name, gender, starter, clock, tid: 17070, sid: 2128, frame: 4500 });
    const reloaded = renderHook(() => useLastAim(store, initialRun(), { bias: 3, mode: 'audio' }));
    expect(reloaded.result.current!.who).toEqual(first.result.current!.who);
  });

  it.each([
    ['puts back the previous aim when the player says they have not saved', { startedAt: 2000, finished: false, armed: false, target: null, engine: null }, 'previous'],
    ['keeps the new aim on New attempt', { startedAt: null, finished: false, armed: false, target: null, engine: null }, 'new'],
  ] as const)('%s', (_name, after, kept) => {
    const store = memoryStore();
    const { result, rerender } = renderHook(({ run }) => useLastAim(store, run, { bias: 3, mode: 'audio' }), { initialProps: { run: { ...armedAt(WITH_AIM), startedAt: 1000 } as RunState } });
    const previous = result.current;
    const second = { ...armedAt(NO_AIM), startedAt: 2000 };
    act(() => rerender({ run: { ...second, finished: false } }));
    act(() => rerender({ run: second })); // no nudge at this target, so the new aim is "none"
    expect(result.current).toBeNull();
    act(() => rerender({ run: { ...second, ...after } }));
    expect(result.current).toEqual(kept === 'previous' ? previous : null);
    expect((store.saved() as Record<string, unknown>)['lastAim']).toEqual(result.current);
  });

  it('keeps the previous aim while a later Run is committed but its timer has not finished', () => {
    const store = memoryStore();
    const { result, rerender } = renderHook(({ run }) => useLastAim(store, run, { bias: 3, mode: 'audio' }), { initialProps: { run: armedAt(WITH_AIM) } });
    const first = result.current;
    act(() => rerender({ run: { ...armedAt(NO_AIM), finished: false } }));
    act(() => rerender({ run: initialRun() })); // started over, nothing saved
    expect(result.current).toBe(first);
    expect((store.saved() as Record<string, unknown>)['lastAim']).toEqual(first);
  });
});
