import { useEffect, useRef, useState } from 'preact/hooks';
import type { RunState, RunStep } from '../state/run';

// What a screen reader is told about the Run (WCAG 4.1.3). The stopwatch and the cues are never announced: they are
// timed to the frame for someone watching the game. Errors and the Done card announce themselves (role alert and status).

const STEPS: readonly { id: RunStep; title: string }[] = [
  { id: 'plan', title: 'Plan' }, { id: 'start', title: 'Start' }, { id: 'tid', title: 'TID' }, { id: 'target', title: 'Target' }, { id: 'arm', title: 'Commit' },
];

/** The sentence for a change from one Run state to the next, or null when nothing worth saying changed. */
export function runAnnouncement(prev: Pick<RunState, 'step' | 'armed'>, next: Pick<RunState, 'step' | 'armed'>): string | null {
  if (!prev.armed && next.armed) return 'Committed. The timer is running.';
  // Pick a different target goes to Target. New attempt on the Done card goes to Plan, which the step change below announces.
  if (prev.armed && !next.armed && next.step === 'target') return 'Back to the Target step.';
  if (prev.step !== next.step) {
    const i = STEPS.findIndex((s) => s.id === next.step);
    return `Step ${i + 1} of ${STEPS.length}: ${STEPS[i]!.title}.`;
  }
  return null;
}

/** The latest announcement. Nothing is said for the state the page loads with. */
export function useRunAnnouncement(s: RunState): string {
  const [message, setMessage] = useState('');
  const prev = useRef(s);
  useEffect(() => {
    const m = runAnnouncement(prev.current, s);
    prev.current = s;
    if (m) setMessage(m);
  }, [s.step, s.armed]); // only these two matter
  return message;
}
