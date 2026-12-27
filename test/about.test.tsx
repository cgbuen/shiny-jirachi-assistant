// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact';
import { App } from '../src/app';
import { hex4 } from '../src/core/checksum';
import { spreadOf } from '../src/core/jirachi';
import { SHINY_SEEDS } from '../src/core/shiny';
import type { KeyValueStore } from '../src/state/persist';

afterEach(cleanup);
const store = (): KeyValueStore => { let v: string | null = null; return { getItem: () => v, setItem: (_k, s) => { v = s; } }; };
const open = () => { render(<App store={store()} reducedMotion={false} />); fireEvent.click(screen.getByRole('tab', { name: 'About' })); return within(document.getElementById('panel-about')!); };

const openHow = () => { render(<App store={store()} reducedMotion={false} />); fireEvent.click(screen.getByRole('tab', { name: 'How it works' })); return within(document.getElementById('panel-how')!); };

describe('About tab', () => {
  it('has the owner\'s cards: the overview, the required hardware, the game and assistant notes, and the shiny seeds', () => {
    const about = open();
    for (const h of ['Overview', 'Required hardware', 'Before you start', 'During the run', 'Assistant notes', 'License', 'Support this project']) expect(about.getByText(h)).toBeTruthy();
    expect(about.queryByText('Shiny seeds')).toBeNull(); // on the How it works tab
    expect(about.queryByText('Sources')).toBeNull(); // on the How it works tab
    expect(about.queryByRole('heading', { name: 'How the risk level is worked out' })).toBeNull();
  });

  it('lists the cards in reading order', () => {
    const about = open();
    const order = about.getAllByRole('heading').map((h) => h.textContent).filter((h) => h !== 'About'); // the tab's own heading
    expect(order).toEqual(['Overview', 'Required hardware', 'Before you start', 'During the run', 'Assistant notes', 'License', 'Support this project']);
  });

  it('says to save twice, and that yes at the overwrite prompt is the final cue', () => {
    const about = open();
    expect(about.getByText(/you will need to save twice.*overwrite your previous save.*"Yes" there is the frame to save on\. That is the final cue/)).toBeTruthy();
  });

  it('holds the nine shiny seeds table with each seed, nature, IVs and berry, on the How it works tab', () => {
    const about = openHow();
    const table = about.getByText('Shiny seeds').closest('section')!;
    const rows = within(table).getAllByRole('row');
    expect(rows).toHaveLength(10);
    SHINY_SEEDS.forEach((seed, i) => {
      const s = spreadOf(seed);
      expect(rows[i + 1]!.textContent).toBe(`${hex4(seed)}${s.nature}${s.ivs.join('/')}${s.berry}`);
    });
  });

  it('lists each source with its author and a link, on the How it works tab', () => {
    const about = openHow();
    const sources = about.getByRole('heading', { name: 'Sources' }).closest('section')!;
    const items = within(sources).getAllByRole('listitem').map((li) => li.textContent);
    expect(items).toEqual([
      'rschecksum · ginzaru',
      'RNG Reporter · Admiral-Fish & more contributors',
      'FlowTimer · stringflow',
      'YouTube guide · Professor Rex',
      'YouTube guide · Papa Jefe',
      'Disassembled Bonus Disc binary post · DRayX17',
      'pokeruby · pret & more contributors',
      'Bulbapedia',
      'Serebii',
    ]);
    const links = within(sources).getAllByRole('link') as HTMLAnchorElement[];
    expect(links).toHaveLength(9);
    for (const a of links) expect(a.href).toMatch(/^https:\/\//);
  });

  it('states the license, links the source repository, and says it is unofficial', () => {
    const about = open();
    const card = about.getByText('License').closest('section')!;
    expect(card.textContent).toContain('GPL-2.0-or-later');
    expect(card.textContent).toContain('(full credits are in the NOTICE file)');
    expect(card.textContent).toContain('Preact');
    expect(card.textContent).toContain('not affiliated');
    const link = within(card).getByRole('link', { name: 'Source code' }) as HTMLAnchorElement;
    expect(link.href).toBe('https://github.com/cgbuen/shiny-jirachi-assistant');
    expect(card.textContent).toContain('The artwork is by cgbuen');
    const art = within(card).getByRole('link', { name: 'CC BY-NC-ND 4.0' }) as HTMLAnchorElement;
    expect(art.href).toBe('https://creativecommons.org/licenses/by-nc-nd/4.0/');
  });

  it('has a Support this project card with the store link, opening in a new tab', () => {
    const about = open();
    const card = about.getByRole('heading', { name: 'Support this project' }).closest('section')!;
    expect(card.textContent).toContain('This tool is free to use, and if it helped you, consider supporting the project by visiting my store.');
    expect(card.textContent).toContain("For feedback or suggestions, DM me on Discord at cgbuen or file an issue on GitHub, and at the very least I'll respond in my head.");
    const issues = within(card).getByRole('link', { name: 'file an issue' }) as HTMLAnchorElement;
    expect(issues.href).toBe('https://github.com/cgbuen/shiny-jirachi-assistant/issues');
    expect(issues.target).toBe('_blank');
    expect(issues.rel).toContain('noopener');
    const link = within(card).getByRole('link', { name: 'store' }) as HTMLAnchorElement;
    expect(link.getAttribute('href')).toBe('https://store.cgbuen.io');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toContain('noopener');
  });

  it('puts the game notes in two cards, with the known limits as a plain subheading and paragraph at the end of During the run', () => {
    const about = open();
    const run = about.getByRole('heading', { name: 'During the run' }).closest('section')!;
    const title = [...run.querySelectorAll('.group-title')].find((e) => e.textContent === 'Known limits')!;
    expect(title).toBeTruthy();
    const para = title.nextElementSibling!;
    expect(para.textContent).toContain('Follow the steps above and nothing else');
    expect(run.lastElementChild).toBe(para); // after the steps it refers to
    expect(run.querySelector('.notice')).toBeNull(); // no box around it
    expect(para.querySelector('.info')!.getAttribute('aria-label')).toContain('once every frame'); // why a detour shifts the timing
    expect(about.getByRole('heading', { name: 'Before you start' }).closest('section')!.querySelector('.notice')).toBeNull();
  });

  it('keeps the advanced setup in a closed details under the basic hardware list, with the OBS sentence and its own list', () => {
    const about = open();
    const heading = about.getByText('Consider an advanced setup');
    expect((heading.closest('details') as HTMLDetailsElement).open).toBe(false);
    const card = heading.closest('section')!;
    expect(within(card).getByText(/^Using OBS/)).toBeTruthy();
    expect(within(card).getByText('OBS software')).toBeTruthy();
    // The basic list comes first.
    expect(about.getByText('Game Boy Advance').compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('is gone from the Calculator tab', () => {
    render(<App store={store()} reducedMotion={false} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Calculator' }));
    expect(within(document.getElementById('panel-calculator')!).queryByRole('heading', { name: 'Shiny seeds' })).toBeNull();
  });
});

describe('artwork', () => {
  it('shows a decorative logo in the title bar and a decorative picture in the Overview card', () => {
    const about = open();
    const logo = document.querySelector('header.titlebar img') as HTMLImageElement;
    expect(logo.getAttribute('alt')).toBe('');
    const hero = about.getByRole('presentation', { hidden: true }) as HTMLImageElement;
    expect(hero.classList.contains('hero')).toBe(true);
    expect(hero.closest('section')).toBe(about.getByRole('heading', { name: 'Overview' }).closest('section')); // floated beside the Overview text
  });
});

describe('risk level notes', () => {
  it('opens the How it works tab from the link in Before you start', async () => {
    const about = open();
    fireEvent.click(about.getByRole('link', { name: 'How it works' }));
    await waitFor(() => expect(screen.getByRole('tab', { name: 'How it works', selected: true })).toBeTruthy());
  });

  it('has the tab the tooltips point to with the risk cards and the faint table, and the About starter advice points back to it', () => {
    const how = openHow();
    expect(how.getByRole('heading', { name: 'What the risk level means' })).toBeTruthy();
    for (const title of ['How a run is planned', 'Shiny seeds', 'Path risk', 'Faint risk', 'Sources']) expect(how.getByRole('heading', { name: title })).toBeTruthy();
    const order = how.getAllByRole('heading').map((h) => h.textContent).filter((h) => h !== 'How it works');
    expect(order).toEqual(['How a run is planned', 'What the risk level means', 'Path risk', 'Faint risk', 'Shiny seeds', 'Sources']); // reading order
    // the faint table is computed from the model: Mudkip is about 12% for either rival (shown to a tenth), and a girl's Treecko is the riskiest
    const rows = within(how.getByRole('region', { name: 'Faint risk by starter' })).getAllByRole('row').map((r) => r.textContent);
    expect(rows).toEqual(["StarterRival's PokemonBoy (vs May)Girl (vs Brendan)", 'MudkipTreecko12.0%11.8%', 'TorchicMudkip31.7%25.6%', 'TreeckoTorchic22.9%45.6%']);
    // two tooltips hold the decomp detail next to the bullets they explain
    const tips = how.getAllByRole('note').map((n) => n.getAttribute('aria-label') ?? '');
    expect(tips.some((t) => t.includes('0x78 for May or 0x88 for Brendan') && t.includes('remainder of that number divided by 25'))).toBe(true);
    expect(tips.some((t) => t.includes('320 out of 2880') && t.includes('6.7%'))).toBe(true);
    expect(tips.some((t) => t.includes('Speed times 128 divided by its Speed') && t.includes('battle_main.c (TryRunFromBattle)'))).toBe(true);
    expect(tips.some((t) => t.includes("score that starts at 100") && t.includes('battle_ai_scripts.s'))).toBe(true);
    expect(tips.some((t) => t.includes('1 in 16') && t.includes('85% to 100%'))).toBe(true);
    // the encounter combination table is computed from the model, one row per outcome, summing to 100%
    const combos = within(how.getByRole('region', { name: 'Chance of each encounter combination' })).getAllByRole('row').map((r) => r.textContent);
    expect(combos).toHaveLength(9);
    expect(combos[0]).toBe('Species metChance');
    expect(combos[1]).toBe('Zigzagoon + Wurmple52.2%');
    expect(combos[8]).toMatch(/^None of the three \(Poochyena only\)0\.\d%$/);
    cleanup();
    const advice = open().getByText(/Mudkip is the safest starter/);
    expect(advice.textContent).toContain('How it works tab');
    expect((advice.querySelector('a') as HTMLAnchorElement).getAttribute('href')).toBe('#how'); // the mention is a link to the tab
  });
});
