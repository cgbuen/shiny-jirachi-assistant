import type { Attempt, DerivedOutcome, Identification, PickedCandidate } from '../core/attemptlog';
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

/** A Bias to suggest from an attempt: what the shift was and what the Bias for that cue type would be. */
export interface BiasHint { shift: number; mode: CueMode; used: number; suggested: number }

/**
 * The Bias a picked candidate's shift suggests, for the cue type and Bias the attempt used. Only a candidate the player
 * picked counts (nothing is guessed from the nearest one), and only within the window: a far miss is a different problem
 * from timing. Null with no shift, a shift of 0, or when the attempt did not keep its Bias or cue type.
 */
export function biasHintFor(shift: number | null | undefined, window: number, used: number | undefined, mode: CueMode | undefined): BiasHint | null {
  if (shift === null || shift === undefined || shift === 0 || Math.abs(shift) > window || used === undefined || mode === undefined) return null;
  return { shift, mode, used, suggested: suggestedBias(shift, used) };
}

/** The hint on the Identify tab: the clicked row's shift against the last aim's Bias. */
export function biasHint(i: Pick<LogInput, 'listed' | 'timesBySeed' | 'aimFrames' | 'window'> & { pickedSeed: number | null }, aim: Pick<LastAim, 'bias' | 'mode'> | null): BiasHint | null {
  if (aim === null || i.aimFrames === null || i.pickedSeed === null) return null;
  return biasHintFor(candidateFor(i.pickedSeed, i).shift, i.window, aim.bias, aim.mode);
}

/** The hint for a logged entry: the candidate picked then, with the Bias and cue type the entry kept. */
export function biasHintOfEntry(a: Attempt): BiasHint | null {
  const f = a.identification;
  return f?.picked ? biasHintFor(f.picked.shift, f.window, a.constants.biasFrames, a.cues.mode) : null;
}
