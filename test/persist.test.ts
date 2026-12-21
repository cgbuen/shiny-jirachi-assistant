import { describe, expect, it } from 'vitest';
import { LEGACY_STORAGE_KEY, STORAGE_KEY, readAll, writeSection, type KeyValueStore } from '../src/state/persist';
import { DEFAULT_CALCULATOR, MAX_RANGE, parseCalculator } from '../src/state/calculator';

class MemoryStore implements KeyValueStore {
  map = new Map<string, string>();
  getItem(k: string) { return this.map.get(k) ?? null; }
  setItem(k: string, v: string) { this.map.set(k, v); }
}

describe('persist', () => {
  it('reads data saved under the old key when the new key is empty', () => {
    const s = new MemoryStore();
    s.setItem(LEGACY_STORAGE_KEY, JSON.stringify({ log: [1] }));
    expect(readAll(s).data).toEqual({ log: [1] });
  });
  it('writes to the new key, keeps the old data and leaves the old key untouched', () => {
    const s = new MemoryStore();
    s.setItem(LEGACY_STORAGE_KEY, JSON.stringify({ log: [1] }));
    expect(writeSection(s, 'settings', { y: 2 })).toBe(true);
    expect(JSON.parse(s.getItem(STORAGE_KEY)!)).toEqual({ log: [1], settings: { y: 2 } });
    expect(JSON.parse(s.getItem(LEGACY_STORAGE_KEY)!)).toEqual({ log: [1] });
  });
  it('prefers the new key once it exists', () => {
    const s = new MemoryStore();
    s.setItem(LEGACY_STORAGE_KEY, JSON.stringify({ log: [1] }));
    s.setItem(STORAGE_KEY, JSON.stringify({ log: [2] }));
    expect(readAll(s).data).toEqual({ log: [2] });
  });
  it('reads nothing as empty data without a problem', () => {
    expect(readAll(new MemoryStore())).toEqual({ data: {} });
    expect(readAll(undefined)).toEqual({ data: {} });
  });
  it('writes one section and keeps the others', () => {
    const s = new MemoryStore();
    expect(writeSection(s, 'a', { x: 1 })).toBe(true);
    expect(writeSection(s, 'b', 2)).toBe(true);
    expect(readAll(s).data).toEqual({ a: { x: 1 }, b: 2 });
    expect(Object.keys(JSON.parse(s.getItem(STORAGE_KEY)!))).toEqual(['a', 'b']);
  });
  it('reports unreadable data and does not overwrite it', () => {
    const s = new MemoryStore();
    s.setItem(STORAGE_KEY, '{not json');
    expect(readAll(s).problem).toMatch(/unreadable/);
    expect(writeSection(s, 'a', 1)).toBe(false);
    expect(s.getItem(STORAGE_KEY)).toBe('{not json');
  });
  it('names the reason, so the guard does not depend on the message text', () => {
    const s = new MemoryStore();
    expect(readAll(s).kind).toBeUndefined();
    s.setItem(STORAGE_KEY, '[1,2]'); // valid JSON but not a record
    expect(readAll(s).kind).toBe('unreadable');
    expect(writeSection(s, 'a', 1)).toBe(false);
    expect(s.getItem(STORAGE_KEY)).toBe('[1,2]');
    let written: string | null = null;
    const flaky: KeyValueStore = { getItem() { throw new Error('blocked'); }, setItem(_k, v) { written = v; } };
    expect(readAll(flaky).kind).toBe('unavailable');
    expect(writeSection(flaky, 'a', 1)).toBe(false); // cannot tell what is stored, so do not replace it
    expect(written).toBeNull();
  });
  it('survives a store that throws', () => {
    const bad: KeyValueStore = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
    expect(readAll(bad).problem).toMatch(/unavailable/);
    expect(writeSection(bad, 'a', 1)).toBe(false);
  });
});

describe('parseCalculator', () => {
  it('returns the default for anything that is not an object', () => {
    for (const bad of [null, undefined, 5, 'x', [], true]) expect(parseCalculator(bad)).toEqual(DEFAULT_CALCULATOR);
  });
  it('keeps valid values and round-trips through JSON', () => {
    const state = {
      ...DEFAULT_CALCULATOR, minutes: 8, seconds: 2, frames: 27, range: 120,
      character: { ...DEFAULT_CALCULATOR.character, name: '\uFF3A\uFF27', tid: 17070, sid: 2128, starter: 'Mudkip' as const, frameType: 2 },
    };
    expect(parseCalculator(JSON.parse(JSON.stringify(state)))).toEqual(state);
  });
  it('falls back field by field and clamps numbers', () => {
    const p = parseCalculator({
      character: { name: 'ＡＢＣＤＥＦＧＨＩ', gender: 'Robot', tid: 99999, sid: -4, clock: 5, frameType: 0, seenWingull: 'yes' },
      minutes: 99, seconds: 'x', frames: -2, range: 123456,
    });
    expect(Array.from(p.character.name)).toHaveLength(7);
    expect(p.character.gender).toBe('Boy');
    expect(p.character.tid).toBe(65535);
    expect(p.character.sid).toBe(0);
    expect(p.character.clock).toBe('XX:00');
    expect(p.character.frameType).toBe(1);
    expect(p.character.seenWingull).toBe(false);
    expect([p.minutes, p.seconds, p.frames, p.range]).toEqual([59, 0, 0, MAX_RANGE]);
  });
});
