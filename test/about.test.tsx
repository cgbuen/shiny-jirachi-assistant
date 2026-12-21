// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/preact';
import { App } from '../src/app';
import { hex4 } from '../src/core/checksum';
import { spreadOf } from '../src/core/jirachi';
import { SHINY_SEEDS } from '../src/core/shiny';
import type { KeyValueStore } from '../src/state/persist';

afterEach(cleanup);
const store = (): KeyValueStore => { let v: string | null = null; return { getItem: () => v, setItem: (_k, s) => { v = s; } }; };
const open = () => { render(<App store={store()} reducedMotion={false} />); fireEvent.click(screen.getByRole('tab', { name: 'About' })); return within(document.getElementById('panel-about')!); };

describe('About tab', () => {
  it('has headings for the background the owner writes up: the dead battery, names, and the shiny seeds', () => {
    const about = open();
    for (const h of ['Dead battery', 'Names', 'The nine shiny seeds']) expect(about.getByText(h)).toBeTruthy();
  });

  it('holds the nine shiny seeds table with each seed, nature, IVs and berry', () => {
    const about = open();
    const table = about.getByText('The nine shiny seeds').closest('section')!;
    const rows = within(table).getAllByRole('row');
    expect(rows).toHaveLength(10);
    SHINY_SEEDS.forEach((seed, i) => {
      const s = spreadOf(seed);
      expect(rows[i + 1]!.textContent).toBe(`${hex4(seed)}${s.nature}${s.ivs.join('/')}${s.berry}`);
    });
  });

  it('is gone from the Calculator tab', () => {
    render(<App store={store()} reducedMotion={false} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Calculator' }));
    expect(within(document.getElementById('panel-calculator')!).queryByText('The nine shiny seeds')).toBeNull();
  });
});
