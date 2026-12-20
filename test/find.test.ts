import { describe, expect, it } from 'vitest';
import { findRow, cellText } from '../src/core/find';
import type { ResultRow } from '../src/core/checksum';

const rows: ResultRow[] = [
  { frames: 10, time: '00m 00s 10F', shift: -1, checksum: 'F4FF' },
  { frames: 11, time: '00m 00s 11F', shift: 0, checksum: 'F500' },
  { frames: 12, time: '00m 00s 12F', shift: 1, checksum: 'F501' },
  { frames: 13, time: '00m 00s 13F', shift: 2, checksum: 'F500' },
];

describe('findRow', () => {
  it('finds forward from the top, ignoring case and surrounding spaces', () => {
    expect(findRow(rows, 'checksum', ' f500 ', -1, true)).toBe(1);
  });
  it('continues from the current row and wraps around in both directions', () => {
    expect(findRow(rows, 'checksum', 'F500', 1, true)).toBe(3);
    expect(findRow(rows, 'checksum', 'F500', 3, true)).toBe(1);
    expect(findRow(rows, 'checksum', 'F500', 1, false)).toBe(3);
    expect(findRow(rows, 'checksum', 'F500', 3, false)).toBe(1);
  });
  it('starts at the bottom when going backward with no current row', () => {
    expect(findRow(rows, 'checksum', 'F500', -1, false)).toBe(3);
  });
  it('matches exactly, in the chosen column only', () => {
    expect(findRow(rows, 'checksum', 'F50', -1, true)).toBe(-1);
    expect(findRow(rows, 'shift', '0', -1, true)).toBe(1);
    expect(findRow(rows, 'shift', '-1', -1, true)).toBe(0);
    expect(findRow(rows, 'time', '00m 00s 12f', -1, true)).toBe(2);
    expect(findRow(rows, 'time', 'F500', -1, true)).toBe(-1);
  });
  it('returns the same row when it is the only match, and -1 for empty input', () => {
    expect(findRow(rows, 'checksum', 'F501', 2, true)).toBe(2);
    expect(findRow(rows, 'checksum', '', -1, true)).toBe(-1);
    expect(findRow([], 'checksum', 'F500', -1, true)).toBe(-1);
  });
  it('reads cell text per column', () => {
    expect(cellText(rows[0]!, 'shift')).toBe('-1');
  });
});
