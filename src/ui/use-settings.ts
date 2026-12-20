import { useEffect, useState } from 'preact/hooks';
import { DEFAULT_PLAN, type PlanConstants } from '../core/flowplan';
import { DEFAULT_TECHNIQUE, type Technique } from '../core/planner';
import { readAll, writeSection, type KeyValueStore } from '../state/persist';
import { DEFAULT_RUN_CUES, parsePlanConstants, parseRunCues, parseTechnique, type RunCueSettings } from '../state/settings';

export interface AppSettings {
  plan: PlanConstants; technique: Technique; runCues: RunCueSettings;
  setPlan: (patch: Partial<PlanConstants>) => void;
  /** A patch, or a function of the latest technique (so edits made before a redraw all stay). */
  setTechnique: (patch: Partial<Technique> | ((t: Technique) => Partial<Technique>)) => void;
  setRunCues: (patch: Partial<RunCueSettings>) => void;
  /** Back to the defaults for the constants, technique and Run cues (not the cue appearance). */
  resetAll: () => void;
}

/** Timing constants, technique defaults and the Run cue group, loaded from and saved to storage. */
export function useSettings(store: KeyValueStore | undefined): AppSettings {
  const [plan, setPlanState] = useState(() => parsePlanConstants(readAll(store).data.constants));
  const [technique, setTechniqueState] = useState(() => parseTechnique(readAll(store).data.technique));
  const [runCues, setRunCuesState] = useState(() => parseRunCues(readAll(store).data.runCues));
  useEffect(() => { writeSection(store, 'constants', plan); }, [plan, store]);
  useEffect(() => { writeSection(store, 'technique', technique); }, [technique, store]);
  useEffect(() => { writeSection(store, 'runCues', runCues); }, [runCues, store]);
  return {
    plan, technique, runCues,
    setPlan: (p) => setPlanState((s) => ({ ...s, ...p })),
    setTechnique: (p) => setTechniqueState((s) => ({ ...s, ...(typeof p === 'function' ? p(s) : p) })),
    setRunCues: (p) => setRunCuesState((s) => ({ ...s, ...p })),
    resetAll: () => { setPlanState(DEFAULT_PLAN); setTechniqueState(DEFAULT_TECHNIQUE); setRunCuesState(DEFAULT_RUN_CUES); },
  };
}
