import { useEffect, useState } from 'preact/hooks';

/** `m:ss.t` for a stopwatch reading in ms (`m:ss.mmm` with `precise`). */
export function formatStopwatch(ms: number, precise = false): string {
  const t = Math.max(0, Math.floor(ms / (precise ? 1 : 100)));
  const per = precise ? 1000 : 10;
  const sec = Math.floor(t / per);
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}.${String(t % per).padStart(precise ? 3 : 1, '0')}`;
}

/** `performance.now()`, refreshed every `everyMs` while `active`. */
export function useNow(active: boolean, everyMs = 50): number {
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    if (!active) return;
    setNow(performance.now());
    const id = setInterval(() => setNow(performance.now()), everyMs);
    return () => clearInterval(id);
  }, [active, everyMs]);
  return now;
}
