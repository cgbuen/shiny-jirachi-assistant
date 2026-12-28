import { useEffect, useRef, useState } from 'preact/hooks';
import { outcomeFor } from '../core/nudge';
import { bestNudgeAt } from '../core/planner';
import { readAll, writeSection, type KeyValueStore } from '../state/persist';
import { parseLastAim, type LastAim } from '../state/identify';
import { runCharacter, type RunState } from '../state/run';
import { aimWant } from '../state/run-aim';
import type { CueMode } from '../cues/gating';

const SECTION = 'lastAim';

/**
 * The seed the last finished Run aimed at (the nudge's shiny seed for the encounters ticked), with the options
 * and encounters it was aimed with and the Bias and cue type in force (Settings are locked until the timer finishes), remembered after the Run ends so the Identify tab can compare a result with it. Saved, so it survives a reload.
 * It changes only when the armed timer finishes: a Run left before that saved nothing, so the earlier aim still stands.
 * A finished Run that is reopened ("Haven't saved yet?") saved nothing either, so the earlier aim comes back.
 */
export function useLastAim(store: KeyValueStore | undefined, run: RunState, used: { bias: number; mode: CueMode }): LastAim | null {
  const [aim, setAim] = useState<LastAim | null>(() => parseLastAim(readAll(store).data[SECTION]));
  const finishedSeen = useRef(false);
  /** The aim from before the finished Run, held while that Run is still on screen in case it is reopened. */
  const before = useRef<{ startedAt: number | null; aim: LastAim | null } | null>(null);
  const done = run.finished && run.target !== null && run.engine !== null;
  const frames = done ? run.target! : null;
  const { zigzagoon, wurmple, wingull } = run.seen;
  const { name, gender, starter, clock } = run.plan;
  useEffect(() => {
    if (frames === null) {
      // Same Run, no longer finished: reopened. New attempt and Start over clear the start time, and keep the aim.
      if (before.current && run.startedAt !== null && run.startedAt === before.current.startedAt) setAim(before.current.aim);
      before.current = null;
      return;
    }
    finishedSeen.current = true;
    before.current = { startedAt: run.startedAt, aim };
    const seen = { zigzagoon, wurmple, wingull };
    const nudge = bestNudgeAt(runCharacter(run), outcomeFor(seen), frames, aimWant(run));
    // No nudge for what was met means this Run has no aimed seed. Keeping the last Run's would send Identify to the wrong one.
    const who = run.id ? { name, gender, starter, clock, tid: run.id.tid, sid: run.id.sid, frame: run.id.frame } : undefined;
    setAim((a) => {
      if (!nudge) return null;
      const next = { seed: nudge.seed, frames, options: nudge.variant, seen, bias: used.bias, mode: used.mode, ...(who ? { who } : {}) };
      return a && a.seed === nudge.seed && a.frames === frames && JSON.stringify(a.options) === JSON.stringify(nudge.variant) && JSON.stringify(a.seen) === JSON.stringify(seen)
        && a.bias === used.bias && a.mode === used.mode && JSON.stringify(a.who) === JSON.stringify(who)
        ? a : next;
    });
  }, [frames, zigzagoon, wurmple, wingull]);
  useEffect(() => {
    // Nothing to write until a Run has finished, or there is an aim: a null from a fresh load has nothing saved to clear.
    if (aim === null && !finishedSeen.current) return;
    writeSection(store, SECTION, aim);
  }, [aim, store]);
  return aim;
}
