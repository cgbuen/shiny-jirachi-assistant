import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { Character } from '../core/checksum';
import {
  findCandidates, nearTarget, nearTargetByTime, validateObservation, type NearTarget, type Observation, type PlayTime,
} from '../core/identify';
import type { Berry, Spread } from '../core/jirachi';
import { enteredObservations, type IdentifyState } from '../state/identify';
import { workerTimesRunner } from '../worker/times-runner';
import type { TimesRunner } from '../worker/times-job';
import { TYPING_PAUSE_MS, useLingering } from './use-lingering';

// The parts of the Identify tab that are not drawing: which candidates fit what is typed, when each could be saved,
// and how near the aim they are. Moved out of the component as they were, so that it reads as layout.

/** The observations as entered, the problem with them, and the candidates that fit (with the berry filter applied). */
export function useCandidates(s: IdentifyState) {
  // Keyed by content: a keystroke that leaves the numbers as they were (a letter, a repeated digit) changes nothing,
  // and a rebuilt list would restart the play time scan.
  const enteredNow = enteredObservations(s);
  const enteredLatest = useRef(enteredNow);
  enteredLatest.current = enteredNow;
  const enteredKey = JSON.stringify(enteredNow);
  const entered = useMemo(() => enteredLatest.current, [enteredKey]);
  const problem = useMemo(() => {
    for (const [i, o] of entered.entries()) {
      const p = validateObservation(o as Observation);
      if (p) return `Observation ${i + 1}: ${p}`;
      // The nature is on the Pokemon's summary screen, so it is always known and always required.
      if (o.nature === undefined) return `Observation ${i + 1}: Choose the nature (shown on the summary screen).`;
    }
    return null;
  }, [entered]);

  const found = useMemo(() => (problem || entered.length === 0 ? [] : findCandidates(entered)), [entered, problem]);
  // Typing a number passes through values that match nothing. The last list stays on screen through those
  // for a moment, so the table does not flash away and back.
  const lastFound = useRef(found);
  if (found.length > 0) lastFound.current = found;
  const holding = useLingering(found.length > 0, TYPING_PAUSE_MS);
  const all = found.length > 0 || !holding ? found : lastFound.current;
  const problemShown = holding && found.length === 0 && all.length > 0 ? null : problem;
  const salac = all.filter((c) => c.berry === 'Salac').length;
  const ganlon = all.length - salac;
  // Memoised: the play-time scan restarts whenever this list changes identity.
  const listed = useMemo(() => (s.berry === 'any' ? all : all.filter((c) => c.berry === (s.berry as Berry))), [all, s.berry]);
  /** `catchingUp`: the list still shows the old candidates while a new number is being typed. */
  return { entered, found, all, listed, problemShown, salac, ganlon, catchingUp: holding && found.length === 0 };
}

/** The play times of the listed candidates for the Run's character. Needs the TID and SID (`hasIds`). */
export function usePlayTimes(p: {
  character: Character; hasIds: boolean; tune: boolean; aimFrames: number | null; listed: readonly Spread[]; runner?: TimesRunner | undefined;
}) {
  const { listed, aimFrames } = p;
  const [times, setTimes] = useState<{ seeds: Set<number>; list: PlayTime[] } | null>(null);
  const [timesError, setTimesError] = useState<string | null>(null);
  const [timesProgress, setTimesProgress] = useState(0);
  const charKey = JSON.stringify(p.character); // a new but equal character must not restart the scan
  const scanSetup = `${charKey}|${p.hasIds}|${p.tune}|${aimFrames}`;
  const lastSetup = useRef(scanSetup);
  useEffect(() => {
    // A new list of candidates keeps the old play times on screen until the scan finishes; a new character or
    // option setting makes them wrong, so those clear.
    if (lastSetup.current !== scanSetup) { lastSetup.current = scanSetup; setTimes(null); }
    setTimesError(null);
    setTimesProgress(0);
    if (!p.hasIds || listed.length === 0) return;
    const seeds = listed.map((c) => c.seed);
    const run = (p.runner ?? workerTimesRunner)(
      { character: p.character, seeds, tune: p.tune, limitPerSeed: 50, near: aimFrames ?? undefined },
      (pr) => setTimesProgress(pr.total === 0 ? 0 : pr.done / pr.total),
    );
    run.done.then((r) => { if (r) setTimes({ seeds: new Set(seeds), list: r }); }, (e: unknown) => setTimesError(e instanceof Error ? e.message : 'The play time search failed.'));
    return () => run.cancel();
  }, [listed, scanSetup]);
  const timesBySeed = useMemo(() => {
    const m = new Map<number, PlayTime[]>();
    for (const t of times?.list ?? []) m.set(t.seed, [...(m.get(t.seed) ?? []), t]);
    return m;
  }, [times]);
  const playTimesIn = times !== null && listed.every((c) => times.seeds.has(c.seed));
  return { times, timesError, timesProgress, timesBySeed, playTimesIn };
}

/**
 * Near the aim: by frames of play time when the aimed time and the play times are known (a miss that crosses a
 * second is far in seed steps but near in time), otherwise by seed steps. `byTime` says which, and `checking` that
 * the by-time check is still waiting for the play times.
 */
export function useNear(p: {
  aim: number | null; aimFrames: number | null; listed: readonly Spread[]; window: number; hasIds: boolean;
  timesError: string | null; playTimesIn: boolean; timesBySeed: ReadonlyMap<number, PlayTime[]>;
}): { near: NearTarget | null; byTime: boolean; checking: boolean } {
  const { aim, aimFrames, listed, window, playTimesIn, timesBySeed } = p;
  const byTime = p.hasIds && aimFrames !== null && p.timesError === null;
  const near = useMemo(() => {
    if (aim === null || listed.length === 0) return null;
    if (!byTime) return nearTarget(listed, aim, window);
    if (!playTimesIn) return null;
    const shifts = new Map<number, number>();
    for (const c of listed) { const best = timesBySeed.get(c.seed)?.[0]; if (best) shifts.set(c.seed, best.frames - aimFrames!); }
    return nearTargetByTime(listed, shifts, window);
  }, [aim, listed, window, byTime, playTimesIn, timesBySeed, aimFrames]);
  return { near, byTime, checking: byTime && !playTimesIn && listed.length > 0 };
}
