import { useEffect, useState } from 'preact/hooks';
import { parseCueSettings, type CueSettings } from '../cues/gating';
import { readAll, writeSection, type KeyValueStore } from '../state/persist';

const SECTION = 'cues';

/** Cue settings, loaded from and saved to storage. Shared by the manual timer, the Run and the Settings tab. */
export function useCueSettings(store: KeyValueStore | undefined): [CueSettings, (patch: Partial<CueSettings>) => void] {
  const [settings, setSettings] = useState<CueSettings>(() => parseCueSettings(readAll(store).data[SECTION]));
  useEffect(() => { writeSection(store, SECTION, settings); }, [settings, store]);
  return [settings, (patch) => setSettings((s) => ({ ...s, ...patch }))];
}
