import { describe, expect, it } from 'vitest';

/** The project rule (CLAUDE.md): a unit is written against its number, "100s" and never "100 s". */
const FILES = import.meta.glob(['../src/**/*.{ts,tsx,css}', '../test/**/*.{ts,tsx}', '../*.{md,html}', '../tasks/*.md', '../design/**/*.html', '../spike/*.{ts,html}', '!./units.test.ts', '!../CLAUDE.md'], {
  query: '?raw', import: 'default', eager: true,
}) as Record<string, string>;

const UNIT = '(?:ms|s|secs?|m|mins?|h|hrs?|k?Hz|fps|px|rem|[Kk]B|MB|GB|%)(?![A-Za-z0-9_\'=/-]|\\.[a-z])';
/** After a number, a `${…}` placeholder or N/X, or a unit in its own element after the value. */
const SPACED = new RegExp(`(?:\\d|\\$\\{[^{}\\n]*\\}|\\b[NX]\\b)(?: |&nbsp;|\\u00a0)${UNIT}|(?:\\}|</span>)(?: |\\{' '\\})<small>${UNIT}<`);

describe('units', () => {
  it('has no space between a number and its unit', () => {
    expect(Object.keys(FILES).length).toBeGreaterThan(50);
    const found = Object.entries(FILES).flatMap(([file, text]) =>
      text.split('\n').flatMap((line, i) => (SPACED.test(line) ? [`${file}:${i + 1}: ${SPACED.exec(line)![0]}`] : [])));
    expect(found).toEqual([]);
  });
});
