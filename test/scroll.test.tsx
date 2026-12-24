// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/preact';
import type { Character } from '../src/core/checksum';
import { ResultsTable } from '../src/ui/results-table';
import { revealRow, scrollDelta } from '../src/ui/scroll';
import { fakeLayout } from './fake-layout';

afterEach(() => { cleanup(); vi.useRealTimers(); });

describe('scrollDelta', () => {
  const box = { top: 100, bottom: 300 };
  it('is 0 for a row fully in view', () => {
    expect(scrollDelta(box, { top: 120, bottom: 150 }, 0)).toBe(0);
    expect(scrollDelta(box, { top: 270, bottom: 300 }, 0)).toBe(0);
  });
  it('moves the least distance for a row below or above', () => {
    expect(scrollDelta(box, { top: 310, bottom: 340 }, 0)).toBe(40);
    expect(scrollDelta(box, { top: 60, bottom: 90 }, 0)).toBe(-40);
  });
  it('counts a sticky header as covering the top', () => {
    expect(scrollDelta(box, { top: 110, bottom: 140 }, 30)).toBe(-20); // under the header
    expect(scrollDelta(box, { top: 130, bottom: 160 }, 30)).toBe(0);
  });
  it('shows the top of a row taller than the box', () => {
    expect(scrollDelta(box, { top: 250, bottom: 600 }, 0)).toBe(150);
  });
});

const R: Character = {
  name: '\uFF3A\uFF3A\uFF3A\uFF27\uFF27', gender: 'Boy', tid: 17070, sid: 2128, clock: 'XX:00', starter: 'Mudkip',
  seenZigzagoon: true, seenWurmple: false, seenWingull: false,
  textSpeed: 'Fast', battleScene: 'Off', battleStyle: 'Set', sound: 'Stereo', buttonMode: 'L=A', frameType: 2,
};
const P = 8 * 3600 + 2 * 60 + 27;

describe('revealRow', () => {
  let restore: () => void;
  beforeEach(() => { restore = fakeLayout(); });
  afterEach(() => restore());

  it('scrolls the box to a row out of view, and leaves a visible one, a hidden box and a focused box alone', () => {
    const { container } = render(<ResultsTable character={R} center={P} range={30} />);
    const box = container.querySelector<HTMLElement>('.table-wrap')!;
    expect(box.scrollTop).toBe(865); // centered when the table first showed
    box.scrollTop = 0;
    expect(revealRow(box, 'tr.center')).toBe(true); // the shift 0 row is the 31st, 900px down: the least distance puts it at the bottom
    expect(box.scrollTop).toBe(830);
    expect(revealRow(box, 'tr.center')).toBe(false); // now in view
    box.scrollTop = 0;
    box.focus();
    expect(revealRow(box, 'tr.center')).toBe(false); // keyboard focus in the box
    box.blur();
    expect(revealRow(null, 'tr.center')).toBe(false);
    expect(revealRow(box, 'tr.nothing')).toBe(false);
  });
});

describe('Calculator results table', () => {
  let restore: () => void;
  beforeEach(() => { restore = fakeLayout(); vi.useFakeTimers(); });
  afterEach(() => restore());

  it('centers the shift 0 row on first show, and again when a new play time moves it out of view, but not when only the range changes', () => {
    const { container, rerender } = render(<ResultsTable character={R} center={P} range={30} />);
    const box = container.querySelector<HTMLElement>('.table-wrap')!;
    vi.advanceTimersByTime(1000);
    expect(box.scrollTop).toBe(30 * 30 - 35); // row 31: top 900, centered in the 100px box means a top of 35
    rerender(<ResultsTable character={R} center={P} range={20} />);
    vi.advanceTimersByTime(1000);
    expect(box.scrollTop).toBe(30 * 30 - 35); // a new range only adds or removes rows on both sides
    rerender(<ResultsTable character={R} center={P + 100} range={20} />);
    expect(box.scrollTop).toBe(30 * 30 - 35); // it waits for the typing to settle
    vi.advanceTimersByTime(300);
    expect(box.scrollTop).toBe(20 * 30 - 35); // row 21 is now the shift 0 row, and it was out of view
  });

  it('leaves a shift 0 row that is already in view where it is', () => {
    const { container, rerender } = render(<ResultsTable character={R} center={P} range={1} />); // three rows, all in view
    const box = container.querySelector<HTMLElement>('.table-wrap')!;
    vi.advanceTimersByTime(1000);
    expect(box.scrollTop).toBe(0);
    rerender(<ResultsTable character={R} center={P + 100} range={1} />);
    vi.advanceTimersByTime(1000);
    expect(box.scrollTop).toBe(0);
  });
});
