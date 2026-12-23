// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { InfoTip } from '../src/ui/controls';
import { Tip } from '../src/ui/tip';

afterEach(() => { vi.useRealTimers(); cleanup(); document.getElementById('app-tooltip')?.remove(); });
const tipBox = () => document.getElementById('app-tooltip');

describe('tooltips', () => {
  it('show on keyboard focus and hide on blur, naming the trigger as described by the box', () => {
    render(<Tip text="Explains the thing"><span>label</span></Tip>);
    const trigger = screen.getByText('label').parentElement!;
    expect(tipBox()).toBeNull(); // nothing is built until one is wanted
    fireEvent.focus(trigger);
    expect(tipBox()!.hidden).toBe(false);
    expect(tipBox()!.textContent).toBe('Explains the thing');
    expect(tipBox()!.getAttribute('role')).toBe('tooltip');
    expect(trigger.getAttribute('aria-describedby')).toBe('app-tooltip');
    fireEvent.blur(trigger);
    expect(tipBox()!.hidden).toBe(true);
    expect(trigger.getAttribute('aria-describedby')).toBeNull();
  });

  it('show on mouse hover but not on a touch pointer, and hide on leave', () => {
    render(<Tip text="Hover text"><span>label</span></Tip>);
    const trigger = screen.getByText('label').parentElement!;
    fireEvent.pointerEnter(trigger, { pointerType: 'touch' });
    expect(tipBox()).toBeNull();
    fireEvent.pointerEnter(trigger, { pointerType: 'mouse' });
    expect(tipBox()!.hidden).toBe(false);
    vi.useFakeTimers();
    fireEvent.pointerLeave(trigger);
    vi.advanceTimersByTime(300);
    expect(tipBox()!.hidden).toBe(true);
  });

  it('stay open while the pointer is on the box (1.4.13), and close shortly after it leaves', () => {
    render(<Tip text="Hover me"><span>label</span></Tip>);
    const trigger = screen.getByText('label').parentElement!;
    fireEvent.pointerEnter(trigger, { pointerType: 'mouse' });
    vi.useFakeTimers();
    fireEvent.pointerLeave(trigger);
    vi.advanceTimersByTime(100); // still crossing the gap to the box
    expect(tipBox()!.hidden).toBe(false);
    fireEvent.pointerEnter(tipBox()!);
    vi.advanceTimersByTime(1000);
    expect(tipBox()!.hidden).toBe(false);
    fireEvent.pointerDown(tipBox()!); // a click inside the box does not close it
    expect(tipBox()!.hidden).toBe(false);
    fireEvent.pointerLeave(tipBox()!);
    vi.advanceTimersByTime(300);
    expect(tipBox()!.hidden).toBe(true);
  });

  it('show on a tap, and close on Escape or a tap elsewhere', () => {
    render(<div><Tip text="Tap text"><span>label</span></Tip><button type="button">elsewhere</button></div>);
    const trigger = screen.getByText('label').parentElement!;
    fireEvent.click(trigger);
    expect(tipBox()!.hidden).toBe(false);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(tipBox()!.hidden).toBe(true);
    fireEvent.click(trigger);
    expect(tipBox()!.hidden).toBe(false);
    fireEvent.pointerDown(screen.getByText('elsewhere'));
    expect(tipBox()!.hidden).toBe(true);
  });

  it('use one box for every trigger, showing only the latest text', () => {
    render(<div><Tip text="First"><span>a</span></Tip><Tip text="Second"><span>b</span></Tip></div>);
    fireEvent.focus(screen.getByText('a').parentElement!);
    fireEvent.focus(screen.getByText('b').parentElement!);
    expect(document.querySelectorAll('#app-tooltip')).toHaveLength(1);
    expect(tipBox()!.textContent).toBe('Second');
    expect(screen.getByText('a').parentElement!.getAttribute('aria-describedby')).toBeNull();
  });

  it('InfoTip keeps its text as the accessible name and hides when it unmounts', async () => {
    const { unmount } = render(<InfoTip text="Why this matters" />);
    const i = screen.getByRole('note');
    expect(i.getAttribute('aria-label')).toBe('Why this matters');
    fireEvent.focus(i);
    expect(tipBox()!.hidden).toBe(false);
    unmount();
    await Promise.resolve().then(() => new Promise((r) => setTimeout(r, 30)));
    expect(tipBox()!.hidden).toBe(true);
  });
});
