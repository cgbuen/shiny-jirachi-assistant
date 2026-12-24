// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { App } from '../src/app';
import type { KeyValueStore } from '../src/state/persist';

afterEach(cleanup);
const store = (): KeyValueStore => { let v: string | null = null; return { getItem: () => v, setItem: (_k, s) => { v = s; } }; };
const shown = () => screen.getAllByRole('tab').find(t => t.getAttribute('aria-selected') === 'true')!.textContent;

describe('tab in the URL hash', () => {
  it('opens the tab named by the hash on load', () => {
    window.location.hash = '#identify';
    render(<App store={store()} reducedMotion={false} />);
    expect(shown()).toBe('Identify');
  });

  it('falls back to Run for an unknown hash', () => {
    window.location.hash = '#nope';
    render(<App store={store()} reducedMotion={false} />);
    expect(shown()).toBe('Run');
  });

  it('writes the hash when a tab is clicked', () => {
    render(<App store={store()} reducedMotion={false} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Log' }));
    expect(window.location.hash).toBe('#log');
  });

  it('follows back and forward', async () => {
    render(<App store={store()} reducedMotion={false} />);
    fireEvent.click(screen.getByRole('tab', { name: 'About' }));
    await act(async () => { window.location.hash = '#settings'; window.dispatchEvent(new HashChangeEvent('hashchange')); });
    expect(shown()).toBe('Settings');
  });

  it('falls back to Run for the old #timers link', () => {
    window.location.hash = '#timers';
    render(<App store={store()} reducedMotion={false} />);
    expect(shown()).toBe('Run');
  });
});
