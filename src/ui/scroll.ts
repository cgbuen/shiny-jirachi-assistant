/**
 * How far a scrolling box must move for a row to be fully in view, by the least distance (0 when it already is).
 * `headerPx` is the height of a sticky header the row would otherwise slide under. A row taller than the box shows its top.
 */
export function scrollDelta(box: { top: number; bottom: number }, row: { top: number; bottom: number }, headerPx: number): number {
  const top = box.top + headerPx;
  if (row.top < top) return row.top - top;
  if (row.bottom > box.bottom) return Math.min(row.bottom - box.bottom, row.top - top);
  return 0;
}

/**
 * Brings the first row matching `selector` into view inside a table's own scrolling box, never scrolling the page and never moving
 * focus. It does nothing when the row is already in view, the box is not on screen (a hidden tab), or focus is inside the box (the
 * player is moving through it by keyboard). A row out of view is brought in by the least distance, or with `center` placed in the
 * middle of the visible part of the box. Returns whether the box moved. The move is instant.
 */
export function revealRow(box: HTMLElement | null, selector: string, align: 'nearest' | 'center' = 'nearest'): boolean {
  if (box === null || box.clientHeight === 0 || box.contains(document.activeElement)) return false;
  const row = box.querySelector<HTMLElement>(selector);
  if (row === null) return false;
  const head = box.querySelector('thead')?.getBoundingClientRect().height ?? 0;
  const boxRect = box.getBoundingClientRect();
  const rowRect = row.getBoundingClientRect();
  let delta = scrollDelta(boxRect, rowRect, head);
  if (delta !== 0 && align === 'center') {
    const visibleTop = boxRect.top + head;
    delta = rowRect.top - (visibleTop + (boxRect.bottom - visibleTop - (rowRect.bottom - rowRect.top)) / 2);
  }
  if (delta === 0) return false;
  box.scrollTop += delta;
  return true;
}
