import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const read = (name: string) => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');

describe('FF Meta Pro (Adobe Fonts)', () => {
  it('links the Adobe Fonts stylesheet from index.html', () => {
    expect(read('index.html')).toContain('<link rel="stylesheet" href="https://use.typekit.net/oha1npf.css"');
  });
  it('puts the font first in --sans with system fallbacks', () => {
    const m = /--sans:\s*([^;]+);/.exec(read('src/styles.css'));
    expect(m?.[1]).toMatch(/^'ff-meta-web-pro', system-ui/);
  });
  it('strips the link from the offline build', () => {
    expect(read('vite.config.ts')).toContain('use\\.typekit\\.net');
  });
});
