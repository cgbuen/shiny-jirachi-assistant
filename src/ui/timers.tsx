import type { CueSettings } from '../cues/gating';
import { browserStore, type KeyValueStore } from '../state/persist';
import { FixedTimer } from './timers-fixed';
import { useCueSettings } from './use-cue-settings';

export function Timers(props: { store?: KeyValueStore | undefined; reducedMotion?: boolean; cue?: [CueSettings, (patch: Partial<CueSettings>) => void];
}) {
  const store = props.store ?? browserStore();
  const own = useCueSettings(store);
  // The app passes the shared settings so the Run tab sees the same values.
  const [settings] = props.cue ?? own;
  return <FixedTimer store={store} settings={settings} {...(props.reducedMotion === undefined ? {} : { reducedMotion: props.reducedMotion })} />;
}
