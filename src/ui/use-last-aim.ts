import { useEffect, useState } from 'preact/hooks';
import { outcomeFor } from '../core/nudge';
import { bestNudgeAt } from '../core/planner';
import { readAll, writeSection, type KeyValueStore } from '../state/persist';
import { parseLastAim, type LastAim } from '../state/identify';
import { runCharacter, type RunState } from '../state/run';

const SECTION = 'lastAim';

/**
 * The seed the armed Run is aiming at (the nudge's shiny seed for the encounters ticked so far), with the options
 * and encounters it was aimed with, remembered after the Run ends so the Identify tab can compare a result with it. Saved, so it survives a reload.
 */
export function useLastAim(store: KeyValueStore | undefined, run: RunState): LastAim | null {
  const [aim, setAim] = useState<LastAim | null>(() => parseLastAim(readAll(store).data[SECTION]));
  const armed = run.armed && run.target !== null && run.engine !== null;
  const frames = armed ? run.target! + run.engine!.adjusted : null;
  const { zigzagoon, wurmple, wingull } = run.seen;
  useEffect(() => {
    if (frames === null) return;
    const seen = { zigzagoon, wurmple, wingull };
    const nudge = bestNudgeAt(runCharacter(run), outcomeFor(seen), frames);
    if (nudge) {
      setAim((a) => (a && a.seed === nudge.seed && a.frames === frames && JSON.stringify(a.options) === JSON.stringify(nudge.variant) && JSON.stringify(a.seen) === JSON.stringify(seen)
        ? a : { seed: nudge.seed, frames, options: nudge.variant, seen }));
    }
  }, [frames, zigzagoon, wurmple, wingull]);
  useEffect(() => { if (aim) writeSection(store, SECTION, aim); }, [aim, store]);
  return aim;
}
