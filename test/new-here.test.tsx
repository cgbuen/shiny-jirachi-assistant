// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { App } from '../src/app';
import type { KeyValueStore } from '../src/state/persist';

afterEach(cleanup);
const store = (): KeyValueStore => { let v: string | null = null; return { getItem: () => v, setItem: (_k, s) => { v = s; } }; };
const note = () => screen.queryByText(/New here\?/);

describe('New here note on the Run tab', () => {
  it('shows at first and links to the About tab', () => {
    window.location.hash = '';
    render(<App store={store()} reducedMotion={false} />);
    expect(note()).not.toBeNull();
    fireEvent.click(screen.getByRole('link', { name: 'About tab' }));
    expect(screen.getByRole('tab', { name: 'About' }).getAttribute('aria-selected')).toBe('true');
  });

  it('stays hidden after Dismiss, including on a fresh mount with the same store', () => {
    window.location.hash = '';
    const s = store();
    const first = render(<App store={s} reducedMotion={false} />);
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(note()).toBeNull();
    first.unmount();
    render(<App store={s} reducedMotion={false} />);
    expect(note()).toBeNull();
  });
});
