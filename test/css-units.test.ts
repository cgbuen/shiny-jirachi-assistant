import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// WCAG 1.4.4: text follows the browser's default font size, so sizes are in rem and breakpoints in em, not px.
const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');

describe('stylesheet units', () => {
  it('sets no font size in px', () => {
    const bad = css.split('\n').filter((l) => /(^|[\s;{])font(-size)?:[^;]*\d(\.\d+)?px/.test(l));
    expect(bad).toEqual([]);
  });

  it('sets media query widths in em', () => {
    const bad = [...css.matchAll(/@media[^{]*\(\s*(?:max|min)-width:\s*[^)]*px/g)].map((m) => m[0]);
    expect(bad).toEqual([]);
  });

  it('keeps the control height and the field widths in rem so larger text does not clip them', () => {
    expect(css).toMatch(/--control-h:\s*[\d.]+rem/);
    expect(css).not.toMatch(/\.input\s*\{[^}]*\bwidth:\s*\d+px/);
  });

  it('lets muted text and tags in the chosen row take the row colour, since the solid fill would hide them', () => {
    expect(css).toMatch(/tr\.sel :is\([^)]*\.mute[^)]*\)\s*\{[^}]*color:\s*inherit/);
  });
});
