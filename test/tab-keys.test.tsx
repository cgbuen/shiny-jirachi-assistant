// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { App } from '../src/app';
import type { KeyValueStore } from '../src/state/persist';

afterEach(cleanup);
const store = (): KeyValueStore => { let v: string | null = null; return { getItem: () => v, setItem: (_k, s) => { v = s; } }; };
const tab = (name: string) => screen.getByRole('tab', { name });
const selected = () => screen.getAllByRole('tab').find((t) => t.getAttribute('aria-selected') === 'true')!.textContent;

describe('tab keyboard pattern', () => {
  it('has one tab stop: the open tab', () => {
    render(<App store={store()} reducedMotion={false} />);
    expect(screen.getAllByRole('tab').filter((t) => t.tabIndex === 0).map((t) => t.textContent)).toEqual(['Run']);
    fireEvent.click(tab('Log'));
    expect(screen.getAllByRole('tab').filter((t) => t.tabIndex === 0).map((t) => t.textContent)).toEqual(['Log']);
  });

  it('moves with the arrow keys, wrapping at both ends, opening and focusing the tab', () => {
    render(<App store={store()} reducedMotion={false} />);
    fireEvent.keyDown(tab('Run'), { key: 'ArrowRight' });
    expect(selected()).toBe('Identify');
    expect(document.activeElement).toBe(tab('Identify'));
    expect(window.location.hash).toBe('#identify');
    fireEvent.keyDown(tab('Identify'), { key: 'ArrowLeft' });
    fireEvent.keyDown(tab('Run'), { key: 'ArrowLeft' });
    expect(selected()).toBe('How it works');
    fireEvent.keyDown(tab('How it works'), { key: 'ArrowRight' });
    expect(selected()).toBe('Run');
  });

  it('Home and End go to the first and last tab', () => {
    render(<App store={store()} reducedMotion={false} />);
    fireEvent.keyDown(tab('Run'), { key: 'End' });
    expect(selected()).toBe('How it works');
    fireEvent.keyDown(tab('How it works'), { key: 'Home' });
    expect(selected()).toBe('Run');
  });

  it('leaves other keys alone', () => {
    render(<App store={store()} reducedMotion={false} />);
    fireEvent.keyDown(tab('Run'), { key: 'a' });
    expect(selected()).toBe('Run');
  });
});
