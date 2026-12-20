import { useEffect, useState } from 'preact/hooks';

/** The pause after the last keystroke before a passing "nothing to show" state replaces what was on screen. */
export const TYPING_PAUSE_MS = 250;

/**
 * `true` the moment `value` is true, and for `ms` after it turns false. Typing a number passes through values
 * that match nothing ("1" on the way to "14"); this lets a list stay put through those instead of flashing away.
 */
export function useLingering(value: boolean, ms: number): boolean {
  const [on, setOn] = useState(value);
  useEffect(() => {
    if (value) { setOn(true); return; }
    const t = setTimeout(() => setOn(false), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return value || on;
}
