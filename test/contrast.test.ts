import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// WCAG 2.2 AA contrast of the colour tokens in styles.css, in both themes. Text needs 4.5:1 and the boundary of a
// control (its border) needs 3:1 (1.4.11). Dividers and card borders are decoration and are not listed.

function tokens(block: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of block.matchAll(/--([a-z-]+):\s*(#[0-9a-f]{3,6})\b/gi)) out[m[1]!] = m[2]!;
  return out;
}
// Read from disk: Vitest empties a stylesheet import, and a ?raw import of it too.
const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');

const light = tokens(/:root\s*\{([^}]*)\}/.exec(css)![1]!);
const dark = { ...light, ...tokens(/prefers-color-scheme: dark\)\s*\{\s*:root\s*\{([^}]*)\}/.exec(css)![1]!) };

function lum(hex: string): number {
  let h = hex.slice(1);
  if (h.length === 3) h = [...h].map((c) => c + c).join('');
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function ratio(a: string, b: string): number {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

const SURFACES = ['panel', 'bg', 'grey', 'hi'];
const TEXT: Array<[string, string[]]> = [
  ['ink', SURFACES], ['mute', SURFACES], ['accent', ['panel', 'bg', 'hi']], ['ok', ['panel', 'bg']], ['warn', SURFACES],
  ['accent-ink', ['accent']],
];
const CONTROLS: Array<[string, string[]]> = [['control-line', ['panel', 'bg', 'grey']], ['accent', ['panel']]];

describe.each([['light', light], ['dark', dark]] as const)('%s theme contrast', (_name, t) => {
  for (const [fg, bgs] of TEXT) for (const bg of bgs) {
    it(`text ${fg} on ${bg} is at least 4.5:1`, () => { expect(ratio(t[fg]!, t[bg]!)).toBeGreaterThanOrEqual(4.5); });
  }
  for (const [fg, bgs] of CONTROLS) for (const bg of bgs) {
    it(`control boundary ${fg} on ${bg} is at least 3:1`, () => { expect(ratio(t[fg]!, t[bg]!)).toBeGreaterThanOrEqual(3); });
  }
});
