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
 * The seed the armed Run is aiming at (the nudge's shiny seed for the encounters ticked so far), with the options
 * and encounters it was aimed with and the Bias and cue type in force (Settings are locked while armed), remembered after the Run ends so the Identify tab can compare a result with it. Saved, so it survives a reload.
 */
export function useLastAim(store: KeyValueStore | undefined, run: RunState, used: { bias: number; mode: CueMode }): LastAim | null {
  const [aim, setAim] = useState<LastAim | null>(() => parseLastAim(readAll(store).data[SECTION]));
  const armedSeen = useRef(false);
  const armed = run.armed && run.target !== null && run.engine !== null;
  const frames = armed ? run.target! : null;
  const { zigzagoon, wurmple, wingull } = run.seen;
  useEffect(() => {
    if (frames === null) return;
    armedSeen.current = true;
    const seen = { zigzagoon, wurmple, wingull };
    const nudge = bestNudgeAt(runCharacter(run), outcomeFor(seen), frames, aimWant(run));
    // No nudge for what was met means this Run has no aimed seed. Keeping the last Run's would send Identify to the wrong one.
    setAim((a) => {
      if (!nudge) return null;
      return a && a.seed === nudge.seed && a.frames === frames && JSON.stringify(a.options) === JSON.stringify(nudge.variant) && JSON.stringify(a.seen) === JSON.stringify(seen)
        && a.bias === used.bias && a.mode === used.mode
        ? a : { seed: nudge.seed, frames, options: nudge.variant, seen, bias: used.bias, mode: used.mode };
    });
  }, [frames, zigzagoon, wurmple, wingull]);
  useEffect(() => {
    // Nothing to write until a Run has been armed, or there is an aim: a null from a fresh load has nothing saved to clear.
    if (aim === null && !armedSeen.current) return;
    writeSection(store, SECTION, aim);
  }, [aim, store]);
  return aim;
}
