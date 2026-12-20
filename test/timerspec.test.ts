import { describe, expect, it } from 'vitest';
import { DEFAULT_FIXED, FLOW_LIMIT, parseUint, validateFixed, type FixedFields } from '../src/core/timerspec';

const ok = (f: FixedFields) => { const r = validateFixed(f); if (!r.ok) throw new Error(JSON.stringify(r.errors)); return r.info; };
const bad = (f: FixedFields) => { const r = validateFixed(f); if (r.ok) throw new Error('expected errors'); return r.errors; };
const F = (offsets: string, interval = '500', beeps = '5'): FixedFields => ({ offsets, interval, beeps });

describe('parseUint (as .NET uint.TryParse)', () => {
  it('accepts whole numbers, trims whitespace, allows + and -0', () => {
    for (const [t, v] of [['0', 0], ['500', 500], [' 12 ', 12], ['\t7\n', 7], ['+9', 9], ['-0', 0], ['007', 7], ['4294967295', 4294967295]] as const) expect(parseUint(t), t).toBe(v);
  });
  it('rejects everything else', () => {
    for (const t of ['', ' ', 'abc', '1.5', '1e3', '-1', '4294967296', '99999999999999999999', '1,000', '１２', '0x10', '- 1', '+', '1 2']) expect(parseUint(t), t).toBeNull();
  });
});

describe('Fixed timer validation', () => {
  it('accepts the defaults', () => {
    expect(ok(DEFAULT_FIXED)).toEqual({ offsets: [5000], interval: 500, beeps: 5 });
  });
  it('sorts offsets ascending and keeps duplicates', () => {
    expect(ok(F('9000/3000/5000/3000')).offsets).toEqual([3000, 3000, 5000, 9000]);
    expect(ok(F(' 4000 / 2000 ')).offsets).toEqual([2000, 4000]);
  });
  it('allows an offset exactly at interval * (beeps - 1) and rejects one below', () => {
    expect(ok(F('2000')).offsets).toEqual([2000]);
    expect(bad(F('1999')).offsets).toMatch(/at least interval × \(beeps − 1\) = 2,000 ms/);
  });
  it('checks every offset, not only the largest', () => {
    expect(bad(F('1000/9000')).offsets).toMatch(/Offset 1,000 /);
  });
  it('has a specific message for each field and reports them together', () => {
    const e = bad({ offsets: 'x', interval: 'y', beeps: 'z' });
    expect(Object.keys(e).sort()).toEqual(['beeps', 'interval', 'offsets']);
    expect(e.offsets).toMatch(/"x" is not a whole number/);
    expect(e.interval).toMatch(/Interval must be a whole number/);
    expect(e.beeps).toMatch(/Beeps must be a whole number/);
  });
  it('limits: interval, beeps and offsets must be below 33,553,920', () => {
    expect(bad(F('5000', String(FLOW_LIMIT))).interval).toMatch(/below 33,553,920/);
    expect(bad(F('5000', '500', String(FLOW_LIMIT))).beeps).toMatch(/below 33,553,920/);
    expect(bad(F(String(FLOW_LIMIT), '0', '1')).offsets).toMatch(/below 33,553,920/);
    expect(ok(F(String(FLOW_LIMIT - 1), '0', '1')).offsets).toEqual([FLOW_LIMIT - 1]);
  });
  it('malformed offset lists: empty entries, trailing slash, negatives, decimals, overflow', () => {
    for (const t of ['', '/', '5000/', '/5000', '5000//6000', '-5', '1.5', '99999999999']) expect(bad(F(t)).offsets, t).toBeTruthy();
    expect(bad(F('')).offsets).toMatch(/empty entry/);
  });
  it('no cues (0 beeps) needs no minimum offset; zero interval is allowed', () => {
    expect(ok(F('0', '500', '0')).offsets).toEqual([0]);
    expect(ok(F('0', '0', '5')).offsets).toEqual([0]);
  });
  it('a huge span cannot wrap around into acceptance', () => {
    const e = bad(F('5000', '33553919', '33553919'));
    expect(e.offsets).toMatch(/at least interval/);
  });
  it('a bad interval does not hide offset format errors, and a bad offset list does not hide interval errors', () => {
    const e = bad({ offsets: '5000/q', interval: '-1', beeps: '5' });
    expect(e.offsets).toBeTruthy();
    expect(e.interval).toBeTruthy();
  });
});
