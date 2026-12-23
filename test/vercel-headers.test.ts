import { describe, expect, it } from 'vitest';
import config from '../vercel.json';

type Rule = { source: string; headers: { key: string; value: string }[] };
const rules = config.headers as Rule[];
const value = (rule: Rule, key: string) => rule.headers.find((h) => h.key === key)?.value;
const everything = rules.find((r) => r.source === '/(.*)')!;

describe('vercel.json security headers', () => {
  it('sets them on every path', () => {
    expect(value(everything, 'X-Content-Type-Options')).toBe('nosniff');
    expect(value(everything, 'Referrer-Policy')).toBe('strict-origin-when-cross-origin');
    expect(value(everything, 'Content-Security-Policy')).toBeTruthy();
  });

  const directives = new Map(
    value(everything, 'Content-Security-Policy')!.split(';').map((d) => d.trim().split(/\s+/)).map(([name, ...rest]) => [name!, rest] as const),
  );

  it('allows only this site for scripts, with no inline script or eval', () => {
    expect(directives.get('script-src')).toEqual(["'self'"]);
    expect(directives.get('default-src')).toEqual(["'self'"]);
  });

  it('allows blob: workers, since the path finder workers are bundled inline and start from blob URLs', () => {
    expect(directives.get('worker-src')).toEqual(["'self'", 'blob:']);
  });

  it('allows the Typekit stylesheet and fonts and nothing else off site', () => {
    expect(directives.get('style-src')).toEqual(["'self'", "'unsafe-inline'", 'https://use.typekit.net', 'https://p.typekit.net']);
    expect(directives.get('font-src')).toEqual(['https://use.typekit.net']);
    expect(directives.get('img-src')).toEqual(["'self'", 'data:']);
  });

  it('forbids framing, plugins, a base tag and form posts', () => {
    expect(directives.get('frame-ancestors')).toEqual(["'none'"]);
    expect(directives.get('object-src')).toEqual(["'none'"]);
    expect(directives.get('base-uri')).toEqual(["'none'"]);
    expect(directives.get('form-action')).toEqual(["'none'"]);
  });

  it('keeps the cache headers', () => {
    expect(rules.map((r) => r.source)).toEqual(expect.arrayContaining(['/assets/(.*)', '/icons/(.*)', '/sw.js']));
  });
});
