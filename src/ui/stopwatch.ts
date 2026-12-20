import { useEffect, useState } from 'preact/hooks';

/** `m:ss.t` for a stopwatch reading in ms. */
export function formatStopwatch(ms: number): string {
  const t = Math.max(0, Math.floor(ms / 100));
  const m = Math.floor(t / 600);
  const s = Math.floor(t / 10) % 60;
  return `${m}:${String(s).padStart(2, '0')}.${t % 10}`;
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
