import type { ComponentChildren } from 'preact';
import { useEffect, useRef } from 'preact/hooks';

// One tooltip box for the whole page, moved to whichever trigger is active. It sits on the body with fixed
// positioning, so a table's scroll area cannot clip it, and no trigger renders anything per hover.

const ID = 'app-tooltip';
let box: HTMLDivElement | null = null;
let owner: HTMLElement | null = null;
let listening = false;
let hideTimer: ReturnType<typeof setTimeout> | undefined;

/** Time to move the pointer from the trigger onto the box (WCAG 1.4.13: the box stays while the pointer is over it). */
const LEAVE_MS = 200;

function boxEl(): HTMLDivElement {
  if (box && box.isConnected) return box;
  box = document.createElement('div');
  box.id = ID;
  box.className = 'tooltip';
  box.setAttribute('role', 'tooltip');
  box.hidden = true;
  box.addEventListener('pointerenter', cancelHide);
  box.addEventListener('pointerleave', hideSoon);
  document.body.appendChild(box);
  return box;
}

const MARGIN = 8;
const GAP = 6;

/** Below the trigger and centred on it, kept inside the window, flipped above when there is no room below. */
function place(el: HTMLElement, b: HTMLElement) {
  const r = el.getBoundingClientRect();
  const w = b.offsetWidth, h = b.offsetHeight;
  const left = Math.max(MARGIN, Math.min(r.left + r.width / 2 - w / 2, window.innerWidth - w - MARGIN));
  let top = r.bottom + GAP;
  if (top + h > window.innerHeight - MARGIN && r.top - h - GAP >= MARGIN) top = r.top - h - GAP;
  b.style.left = `${Math.round(left)}px`;
  b.style.top = `${Math.round(top)}px`;
}

function cancelHide() { clearTimeout(hideTimer); }
function hideSoon() { cancelHide(); hideTimer = setTimeout(hideTip, LEAVE_MS); }

function hideTip() {
  cancelHide();
  if (owner) { owner.removeAttribute('aria-describedby'); owner = null; }
  if (box) box.hidden = true;
}

function showTip(el: HTMLElement, text: string) {
  if (!listening) {
    listening = true;
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') hideTip(); });
    document.addEventListener('pointerdown', (e) => { if (owner && !owner.contains(e.target as Node) && !box?.contains(e.target as Node)) hideTip(); });
    window.addEventListener('resize', hideTip);
    window.addEventListener('scroll', hideTip, true);
  }
  hideTip();
  const b = boxEl();
  b.textContent = text;
  b.hidden = false;
  owner = el;
  el.setAttribute('aria-describedby', ID);
  place(el, b);
}

/**
 * Wraps content with a tooltip that shows on mouse hover, keyboard focus or a tap, and closes on Escape, a tap
 * elsewhere, leaving, scrolling or resizing. The box can be hovered: leaving the trigger waits a moment so the
 * pointer can move onto the box.
 */
export function Tip(props: { text: string; class?: string; label?: string; role?: 'note'; children: ComponentChildren }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => { const el = ref.current; return () => { if (el && owner === el) hideTip(); }; }, []);
  const show = () => { if (ref.current) showTip(ref.current, props.text); };
  return (
    <span
      ref={ref} class={props.class ?? 'tip'} tabIndex={0} {...(props.role ? { role: props.role } : {})} {...(props.label ? { 'aria-label': props.label } : {})}
      onPointerEnter={(e) => { if (e.pointerType !== 'touch') show(); }} onPointerLeave={hideSoon}
      onFocus={show} onBlur={hideTip} onClick={show}
    >{props.children}</span>
  );
}
