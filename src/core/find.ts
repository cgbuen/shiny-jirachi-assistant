// "Find in" for the results table: exact, case-insensitive match in one column, wrapping.
import type { ResultRow } from './checksum';

export type FindColumn = 'time' | 'shift' | 'checksum';

/** The text a row shows in a column ("+3" style for shifts is not used: the shift column is a plain signed number). */
export function cellText(row: ResultRow, column: FindColumn): string {
  switch (column) {
    case 'time': return row.time;
    case 'shift': return String(row.shift);
    case 'checksum': return row.checksum;
  }
}

/**
 * Index of the next row whose cell equals `query` (trimmed, case-insensitive), searching from the row after
 * (`forward`) or before (backward) `from`, wrapping around. `from` is the current row, or -1 for none (start
 * at the top going forward, at the bottom going backward). Returns -1 when nothing matches.
 */
export function findRow(rows: readonly ResultRow[], column: FindColumn, query: string, from: number, forward: boolean): number {
  const q = query.trim().toLowerCase();
  const n = rows.length;
  if (q === '' || n === 0) return -1;
  const step = forward ? 1 : -1;
  const start = from < 0 || from >= n ? (forward ? -1 : n) : from;
  for (let k = 1; k <= n; k++) {
    const i = (((start + step * k) % n) + n) % n;
    if (cellText(rows[i]!, column).toLowerCase() === q) return i;
  }
  return -1;
}
