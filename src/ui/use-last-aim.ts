import { useEffect, useState } from 'preact/hooks';
import { outcomeFor } from '../core/nudge';
import { bestNudgeAt, type Technique } from '../core/planner';
import { readAll, writeSection, type KeyValueStore } from '../state/persist';
import { parseLastAim, type LastAim } from '../state/identify';
import { runCharacter, type RunState } from '../state/run';

const SECTION = 'lastAim';

/**
 * The seed the armed Run is aiming at (the nudge's shiny seed for the encounters ticked so far), remembered
 * after the Run ends so the Identify tab can compare a result with it. Saved, so it survives a reload.
 */
export function useLastAim(store: KeyValueStore | undefined, run: RunState, technique: Technique): LastAim | null {
  const [aim, setAim] = useState<LastAim | null>(() => parseLastAim(readAll(store).data[SECTION]));
  const armed = run.armed && run.target !== null && run.engine !== null;
  const frames = armed ? run.target! + run.engine!.adjusted : null;
  const { zigzagoon, wurmple, wingull } = run.seen;
  useEffect(() => {
    if (frames === null) return;
    const nudge = bestNudgeAt(
      { ...runCharacter(run), ...technique.baseline }, outcomeFor({ zigzagoon, wurmple, wingull }), technique, frames,
    );
    if (nudge) setAim((a) => (a && a.seed === nudge.seed && a.frames === frames ? a : { seed: nudge.seed, frames }));
  }, [frames, zigzagoon, wurmple, wingull, technique]);
  useEffect(() => { if (aim) writeSection(store, SECTION, aim); }, [aim, store]);
  return aim;
}
