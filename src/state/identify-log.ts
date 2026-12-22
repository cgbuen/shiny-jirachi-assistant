import type { DerivedOutcome, Identification, PickedCandidate } from '../core/attemptlog';
import { loggedResult, observationNote, suggestedBias, type NearTarget, type Observation, type PlayTime } from '../core/identify';
import type { Berry, Spread } from '../core/jirachi';
import type { CueMode } from '../cues/gating';
import type { LastAim } from './identify';

/** What the Identify tab knows when the player presses Add to log. */
export interface LogInput {
  /** The candidates after the berry filter, as listed. */
  listed: readonly Spread[];
  /** The first observation entered (the level and the note come from it), if any. */
  first: Observation | undefined;
  window: number;
  near: NearTarget | null;
  pickedSeed: number | null;
  timesBySeed: ReadonlyMap<number, PlayTime[]>;
  /** The aimed time in frames when the near check used it, otherwise null (a typed seed has none). */
  aimFrames: number | null;
  berryFilter: 'any' | Berry;
}

/**
 * A candidate as kept in the log: its berry and the best play time found for it (fewest option changes, nearest the aim),
 * with how many frames that is from the aimed time.
 */
export function candidateFor(seed: number, i: Pick<LogInput, 'listed' | 'timesBySeed' | 'aimFrames'>): PickedCandidate {
  const best = i.timesBySeed.get(seed)?.[0];
  const berry = i.listed.find((c) => c.seed === seed)?.berry;
  return {
    seed, ...(berry ? { berry } : {}), frames: best?.frames ?? null,
    shift: best && i.aimFrames !== null ? best.frames - i.aimFrames : null, changes: best?.changes ?? [],
  };
}

/**
 * The identification and the derived result and notes for the log. The nearest candidate is kept with its time only
 * when it has one. The note leaves out the berry when a candidate is shown, since the log row gives it.
 */
export function buildLogEntry(i: LogInput): { found: Identification; derived: DerivedOutcome } {
  const nearestSeed = i.near?.nearest?.spread.seed;
  const nearestShown = nearestSeed !== undefined && (i.timesBySeed.get(nearestSeed)?.length ?? 0) > 0;
  const found: Identification = {
    candidates: i.listed.length, window: i.window, supported: i.near?.supported ?? false,
    nearestSeed: nearestSeed ?? null, nearestDistance: i.near?.nearest?.distance ?? null,
    ...(i.near?.unit === 'frames' ? { nearestUnit: 'frames' as const } : {}), level: i.first?.level ?? null,
    ...(i.pickedSeed === null ? {} : { picked: candidateFor(i.pickedSeed, i) }),
    ...(nearestShown ? { nearest: candidateFor(nearestSeed, i) } : {}),
  };
  const derived: DerivedOutcome = {
    shiny: loggedResult(i.listed, i.pickedSeed),
    notes: i.first ? observationNote(i.first, i.listed, i.pickedSeed, i.berryFilter, i.pickedSeed !== null || nearestShown) : '',
  };
  return { found, derived };
}

/** A Bias to suggest from the last attempt: what the shift was and what the Bias for that cue type would be. */
export interface BiasHint { shift: number; mode: CueMode; used: number; suggested: number; picked: boolean }

/**
 * The shift of the candidate the player picked, or else of the nearest one when the match is supported (a lucky near
 * match proves nothing). Only for the aim of a Run that remembered its Bias, and only when the shift is within the
 * window: a far miss is a different problem from timing. Null when there is no such shift or it is 0.
 */
export function biasHint(i: Pick<LogInput, 'listed' | 'timesBySeed' | 'aimFrames' | 'near' | 'pickedSeed' | 'window'>, aim: Pick<LastAim, 'bias' | 'mode'> | null): BiasHint | null {
  if (aim === null || aim.bias === undefined || aim.mode === undefined || i.aimFrames === null) return null;
  let shift: number | null = null;
  if (i.pickedSeed !== null) shift = candidateFor(i.pickedSeed, i).shift;
  else if (i.near?.supported && i.near.unit === 'frames') shift = i.near.nearest?.shift ?? null;
  if (shift === null || shift === 0 || Math.abs(shift) > i.window) return null;
  return { shift, mode: aim.mode, used: aim.bias, suggested: suggestedBias(shift, aim.bias), picked: i.pickedSeed !== null };
}
