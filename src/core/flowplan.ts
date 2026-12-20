// Frame and Offset for the timer (SPEC 5.9). The Frame is the dead-battery frame that produced the TID/SID,
// moved by a fixed adjustment. The Offset is the time from that moment to the final save, in ms.
// Only `fps` is a fact about the console. The rest describe the owner's routine (same encounters, same
// start sync) and are editable; the UI says so.

export interface PlanConstants {
  fps: number;
  idFrameAdjustment: number;
  finalFrameAdjustment: number;
  extraDelayMs: number;
  /** Added to the play time before converting (fine tuning from practice runs). */
  biasFrames: number;
}

export const DEFAULT_PLAN: PlanConstants = {
  fps: 59.7275, idFrameAdjustment: -87, finalFrameAdjustment: -20, extraDelayMs: 9726, biasFrames: 0,
};

/** Round half away from zero, like Swift's `.rounded()` (JavaScript's Math.round rounds halves up). */
const roundHalfAway = (x: number): number => Math.sign(x) * Math.round(Math.abs(x));

export const frameFor = (idFrame: number, k: PlanConstants): number => idFrame + k.idFrameAdjustment;

/** `round((P + finalFrameAdjustment + biasFrames) * 1000 / fps + extraDelayMs)` */
export const offsetMs = (playFrames: number, k: PlanConstants): number =>
  roundHalfAway(((playFrames + k.finalFrameAdjustment + k.biasFrames) * 1000) / k.fps + k.extraDelayMs);

export interface PlanNumbers {
  /** Null when no idFrame is known: only the offset is shown. */
  frame: number | null;
  offsetMs: number;
}

export function planNumbers(playFrames: number, idFrame: number | null, k: PlanConstants = DEFAULT_PLAN): PlanNumbers {
  return { frame: idFrame === null ? null : frameFor(idFrame, k), offsetMs: offsetMs(playFrames, k) };
}

/** The constants are usable: a positive, finite fps and whole-number adjustments. */
export function validatePlan(k: PlanConstants): string | null {
  if (!Number.isFinite(k.fps) || k.fps <= 0) return 'FPS must be a positive number.';
  for (const [name, v] of [['ID frame adjustment', k.idFrameAdjustment], ['Final frame adjustment', k.finalFrameAdjustment],
    ['Extra delay', k.extraDelayMs], ['Bias', k.biasFrames]] as const) {
    if (!Number.isFinite(v)) return `${name} must be a number.`;
  }
  return null;
}
