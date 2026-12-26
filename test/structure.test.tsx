// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { App } from '../src/app';
import type { KeyValueStore } from '../src/state/persist';

afterEach(cleanup);
const store = (): KeyValueStore => { let v: string | null = null; return { getItem: () => v, setItem: (_k, s) => { v = s; } }; };
const TABS = ['Run', 'Identify', 'Log', 'Calculator', 'Settings', 'About', 'How it works'];

describe('page structure (WCAG 1.3.1, 2.4.1, 2.4.6)', () => {
  it('has one h1 and one main landmark, and the panels are inside the main', () => {
    render(<App store={store()} reducedMotion={false} />);
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Shiny Jirachi RNG Manipulation Assistant');
    const main = screen.getByRole('main');
    expect(screen.getAllByRole('tabpanel', { hidden: true })).toHaveLength(TABS.length);
    for (const p of screen.getAllByRole('tabpanel', { hidden: true })) expect(main.contains(p)).toBe(true);
  });

  it('has a skip link first in the page that focuses the main without changing the hash', () => {
    window.location.hash = '#log';
    render(<App store={store()} reducedMotion={false} />);
    const link = screen.getByRole('link', { name: 'Skip to content' });
    expect(link.compareDocumentPosition(screen.getByRole('heading', { level: 1 })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(link);
    expect(document.activeElement).toBe(screen.getByRole('main'));
    expect(window.location.hash).toBe('#log');
  });

  it('has one empty status region on load, so nothing is announced for the state the page starts in', () => {
    render(<App store={store()} reducedMotion={false} />);
    expect(screen.getByTestId('announcer').textContent).toBe('');
  });

  it.each(TABS)('%s: the shown panel starts with an h2 named for the tab and no heading level is skipped', (name) => {
    render(<App store={store()} reducedMotion={false} />);
    fireEvent.click(screen.getByRole('tab', { name }));
    const panel = screen.getByRole('tabpanel');
    const levels = [...panel.querySelectorAll('h1, h2, h3, h4, h5, h6')].map((h) => Number(h.tagName[1]));
    expect(panel.querySelector('h1, h2, h3, h4, h5, h6')!.textContent).toBe(name);
    expect(levels[0]).toBe(2);
    let prev = 1; // the page h1
    for (const l of levels) { expect(l).toBeLessThanOrEqual(prev + 1); prev = l; }
  });
});
