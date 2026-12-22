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
  it('has the owner\'s cards: the overview, the required hardware, the game and assistant notes, and the shiny seeds', () => {
    const about = open();
    for (const h of ['Overview', 'Required hardware', 'Game notes', 'Assistant notes', 'The nine shiny seeds', 'Sources', 'License']) expect(about.getByText(h)).toBeTruthy();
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

  it('lists each source with its author and a link, after the seed table', () => {
    const about = open();
    const sources = about.getByText('Sources').closest('section')!;
    const items = within(sources).getAllByRole('listitem').map((li) => li.textContent);
    expect(items).toEqual([
      'rschecksum · ginzaru',
      'RNG Reporter · (many names)',
      'FlowTimer · stringflow',
      'YouTube guide · Professor Rex',
      'YouTube guide · Papa Jefe',
      'Dissembled Bonus Disc binary post · DRayX17',
    ]);
    const links = within(sources).getAllByRole('link') as HTMLAnchorElement[];
    expect(links).toHaveLength(6);
    for (const a of links) expect(a.href).toMatch(/^https:\/\//);
    const table = about.getByText('The nine shiny seeds').closest('section')!;
    expect(table.compareDocumentPosition(sources) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('states the license, links the source repository, and says it is unofficial, after the sources', () => {
    const about = open();
    const card = about.getByText('License').closest('section')!;
    expect(card.textContent).toContain('GPL-2.0-or-later');
    expect(card.textContent).toContain('Preact');
    expect(card.textContent).toContain('not affiliated');
    const link = within(card).getByRole('link', { name: 'Source code' }) as HTMLAnchorElement;
    expect(link.href).toBe('https://github.com/cgbuen/shiny-jirachi-assistant');
    expect(card.textContent).toContain('The artwork is by cgbuen');
    const art = within(card).getByRole('link', { name: 'CC BY-NC-ND 4.0' }) as HTMLAnchorElement;
    expect(art.href).toBe('https://creativecommons.org/licenses/by-nc-nd/4.0/');
    const sources = about.getByText('Sources').closest('section')!;
    expect(sources.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('is gone from the Calculator tab', () => {
    render(<App store={store()} reducedMotion={false} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Calculator' }));
    expect(within(document.getElementById('panel-calculator')!).queryByText('The nine shiny seeds')).toBeNull();
  });
});

describe('artwork', () => {
  it('shows a decorative logo in the title bar and a decorative picture at the top of About', () => {
    const about = open();
    const logo = document.querySelector('header.titlebar img') as HTMLImageElement;
    expect(logo.getAttribute('alt')).toBe('');
    const hero = about.getByRole('presentation', { hidden: true }) as HTMLImageElement;
    expect(hero.classList.contains('hero')).toBe(true);
    expect(hero.compareDocumentPosition(about.getByText('Overview')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
