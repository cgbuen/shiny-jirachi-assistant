// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/preact';
import { useAttemptLog } from '../src/ui/use-log';
import { DEFAULT_PLAN } from '../src/core/flowplan';
import type { Attempt } from '../src/core/attemptlog';
import { STORAGE_KEY, type KeyValueStore } from '../src/state/persist';

afterEach(cleanup);

// Two tabs of the app share one store. The log is one stored list, so a tab that wrote last used to win.
const shared = (initial?: unknown): KeyValueStore & { raw: () => string | null; writes: () => number } => {
  let v: string | null = initial === undefined ? null : JSON.stringify(initial);
  let n = 0;
  return { getItem: () => v, setItem: (_k, s) => { v = s; n++; }, raw: () => v, writes: () => n };
};
const R = {
  name: 'ＺＺＺ', gender: 'Boy', tid: 1, sid: 2, clock: 'XX:00', starter: 'Mudkip', seenZigzagoon: false, seenWurmple: false, seenWingull: false,
  textSpeed: 'Fast', battleScene: 'Off', battleStyle: 'Set', sound: 'Stereo', buttonMode: 'L=A', frameType: 2,
} as const;
const at = (id: string): Attempt => ({
  id, at: '2026-01-02T03:04:05.000Z', character: R, constants: DEFAULT_PLAN, cues: { interval: 500, beeps: 5, flashMs: 120, latencyMs: 0, noFlash: null },
  idFrame: 4500, aim: null, outcome: { shiny: null, notes: '' }, identification: null,
});
const stored = (s: { raw: () => string | null }) => (JSON.parse(s.raw()!).log as { id: string }[]).map((x) => x.id);
const ids = (h: { result: { current: { attempts: Attempt[] } } }) => h.result.current.attempts.map((a) => a.id);
const storageEvent = () => act(() => { window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEY })); });
const tab = (s: KeyValueStore) => renderHook(() => useAttemptLog(s));
/** A store whose writes can be made to fail, as when the browser's storage is full. */
const flaky = (initial?: unknown) => {
  const inner = shared(initial);
  const f = { failing: false, ...inner, setItem: (k: string, v: string) => { if (f.failing) throw new Error('QuotaExceededError'); inner.setItem(k, v); } };
  return f;
};

describe('the attempt log when a save failed or another section changed', () => {
  it('an event for a different section leaves the list alone, even one with an unsaved entry', () => {
    const s = flaky({ log: [at('a')] });
    const t = tab(s);
    s.failing = true;
    act(() => t.result.current.add(at('b')));
    expect(t.result.current.saveProblem).not.toBeNull(); // b is only in memory
    s.failing = false;
    s.setItem(STORAGE_KEY, JSON.stringify({ log: [at('a')], identify: { x: 1 } })); // another tab typed in Identify
    storageEvent();
    expect(ids(t)).toEqual(['a', 'b']);
    expect(t.result.current.saveProblem).not.toBeNull();
  });

  it('a change to the same list while a save failed is merged with the unsaved entries, not replaced', () => {
    const s = flaky({ log: [at('a')] });
    const t = tab(s);
    s.failing = true;
    act(() => t.result.current.add(at('b')));
    s.failing = false;
    s.setItem(STORAGE_KEY, JSON.stringify({ log: [at('a'), at('c')] }));
    storageEvent();
    expect(ids(t).sort()).toEqual(['a', 'b', 'c']);
  });

  it('an event that did not change the list keeps the same list, without a rerender of it', () => {
    const s = shared({ log: [at('a')] });
    const t = tab(s);
    const before = t.result.current.attempts;
    s.setItem(STORAGE_KEY, JSON.stringify({ log: [at('a')], settings: { y: 2 } }));
    storageEvent();
    expect(t.result.current.attempts).toBe(before);
  });

  it('an edit made in the same moment as a storage event is still saved', () => {
    const s = shared({ log: [at('a')] });
    const t = tab(s);
    const x = tab(s);
    act(() => x.result.current.add(at('five')));
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEY }));
      t.result.current.add(at('six'));
    });
    expect(ids(t).sort()).toEqual(['a', 'five', 'six']);
    expect(stored(s).sort()).toEqual(['a', 'five', 'six']); // six is in storage, not waiting for the next change
  });
});

describe('the attempt log with two tabs open', () => {
  it('a tab opened earlier keeps the entry the other tab added, when it logs its own', () => {
    const s = shared();
    const old = tab(s);
    const x = tab(s);
    act(() => x.result.current.add(at('five')));
    act(() => old.result.current.add(at('six')));
    // The list is shown newest first by time, so the order stored does not matter.
    expect(stored(s).sort()).toEqual(['five', 'six']);
    expect(ids(old).sort()).toEqual(['five', 'six']); // and it shows it at once
    expect(ids(tab(s)).sort()).toEqual(['five', 'six']); // a reload sees both
  });

  it('an entry this tab deleted stays deleted when it writes again', () => {
    const s = shared({ log: [at('a'), at('b')] });
    const t = tab(s);
    act(() => t.result.current.remove('a'));
    expect(stored(s)).toEqual(['b']);
    act(() => t.result.current.add(at('c')));
    expect(stored(s)).toEqual(['b', 'c']);
  });

  it('a change made in another tab shows up here without writing anything', () => {
    const s = shared();
    const old = tab(s);
    const x = tab(s);
    act(() => x.result.current.add(at('five')));
    const writes = s.writes();
    storageEvent();
    expect(ids(old)).toEqual(['five']);
    expect(s.writes()).toBe(writes); // taking over the stored list does not rewrite it
  });

  it('an entry deleted in another tab goes here too, and is not brought back by the next write', () => {
    const s = shared({ log: [at('a'), at('b')] });
    const old = tab(s);
    const x = tab(s);
    act(() => x.result.current.remove('a'));
    storageEvent();
    expect(ids(old)).toEqual(['b']);
    act(() => old.result.current.add(at('c')));
    expect(stored(s)).toEqual(['b', 'c']);
  });

  it('keeps its own list when the stored data cannot be read at that moment', () => {
    const s = shared({ log: [at('a')] });
    const t = tab(s);
    s.setItem(STORAGE_KEY, '{not json');
    storageEvent();
    expect(ids(t)).toEqual(['a']);
  });

  it('ignores storage events for other keys', () => {
    const s = shared();
    const old = tab(s);
    const x = tab(s);
    act(() => x.result.current.add(at('five')));
    act(() => { window.dispatchEvent(new StorageEvent('storage', { key: 'something-else' })); });
    expect(ids(old)).toEqual([]);
  });

  it('keeps entries another tab could not read when this tab writes', () => {
    const odd = { id: 'odd', future: true };
    const s = shared();
    const old = tab(s);
    s.setItem(STORAGE_KEY, JSON.stringify({ log: [odd] }));
    act(() => old.result.current.add(at('six')));
    const log = JSON.parse(s.raw()!).log as unknown[];
    expect(log).toContainEqual(odd);
    expect(log.filter((e) => (e as { id: string }).id === 'six')).toHaveLength(1);
  });
});
