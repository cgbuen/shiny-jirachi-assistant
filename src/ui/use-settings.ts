import { useEffect, useState } from 'preact/hooks';
import { DEFAULT_PLAN, type PlanConstants } from '../core/flowplan';
import { DEFAULT_TECHNIQUE, type Technique } from '../core/planner';
import { readAll, writeSection, type KeyValueStore } from '../state/persist';
import type { CueMode } from '../cues/gating';
import { DEFAULT_RUN_CUES, NO_BIAS, PLAN_LIMITS, type BiasByMode, parseBiasByMode, parsePlanConstants, parseRunCues, parseTechnique, type RunCueSettings } from '../state/settings';

export interface AppSettings {
  /** The timing constants in force: `biasFrames` is the bias of the current cue type. */
  plan: PlanConstants; technique: Technique; runCues: RunCueSettings;
  setPlan: (patch: Partial<PlanConstants>) => void;
  /** The Bias of every cue type, and a way to set the one for a given type. */
  biasByMode: BiasByMode; setBiasFor: (mode: CueMode, frames: number) => void;
  /** A patch, or a function of the latest technique (so edits made before a redraw all stay). */
  setTechnique: (patch: Partial<Technique> | ((t: Technique) => Partial<Technique>)) => void;
  setRunCues: (patch: Partial<RunCueSettings>) => void;
  /** Back to the defaults for the constants, technique and Run cues (not the cue appearance). */
  resetAll: () => void;
}

/** The timing constants without the bias, which is kept for each cue type (the old single bias is read once, below). */
type Constants = Omit<PlanConstants, 'biasFrames'>;
const withoutBias = (k: PlanConstants): Constants => ({
  fps: k.fps, idFrameAdjustment: k.idFrameAdjustment, finalFrameAdjustment: k.finalFrameAdjustment, extraDelayMs: k.extraDelayMs,
});

/**
 * Timing constants, technique defaults and the Run cue group, loaded from and saved to storage. The bias is kept for
 * each cue type, and `plan.biasFrames` and `setPlan({ biasFrames })` are those of `mode`.
 */
export function useSettings(store: KeyValueStore | undefined, mode: CueMode = 'visual'): AppSettings {
  const [planState, setPlanState] = useState<Constants>(() => withoutBias(parsePlanConstants(readAll(store).data.constants)));
  const [bias, setBias] = useState(() => parseBiasByMode(readAll(store).data.biasByMode, readAll(store).data.constants));
  const plan = { ...planState, biasFrames: bias[mode] };
  const [technique, setTechniqueState] = useState(() => parseTechnique(readAll(store).data.technique));
  const [runCues, setRunCuesState] = useState(() => parseRunCues(readAll(store).data.runCues));
  useEffect(() => { writeSection(store, 'constants', planState); }, [planState, store]);
  useEffect(() => { writeSection(store, 'biasByMode', bias); }, [bias, store]);
  useEffect(() => { writeSection(store, 'technique', technique); }, [technique, store]);
  useEffect(() => { writeSection(store, 'runCues', runCues); }, [runCues, store]);
  return {
    plan, technique, runCues, biasByMode: bias,
    setBiasFor: (m, frames) => setBias((b) => ({ ...b, [m]: Math.min(PLAN_LIMITS.bias, Math.max(-PLAN_LIMITS.bias, frames)) })),
    setPlan: (p) => {
      const { biasFrames, ...rest } = p;
      if (biasFrames !== undefined) setBias((b) => ({ ...b, [mode]: biasFrames }));
      if (Object.keys(rest).length > 0) setPlanState((s) => ({ ...s, ...rest }));
    },
    setTechnique: (p) => setTechniqueState((s) => ({ ...s, ...(typeof p === 'function' ? p(s) : p) })),
    setRunCues: (p) => setRunCuesState((s) => ({ ...s, ...p })),
    resetAll: () => { setPlanState(withoutBias(DEFAULT_PLAN)); setBias(NO_BIAS); setTechniqueState(DEFAULT_TECHNIQUE); setRunCuesState(DEFAULT_RUN_CUES); },
  };
}
