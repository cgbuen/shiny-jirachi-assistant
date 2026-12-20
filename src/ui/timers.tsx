import { useState } from 'preact/hooks';
import type { CueSettings } from '../cues/gating';
import { browserStore, type KeyValueStore } from '../state/persist';
import type { PlanConstants } from '../core/flowplan';
import type { RunCueSettings } from '../state/settings';
import { Segmented } from './controls';
import { Practice } from './practice';
import { CueTest } from './cue-test';
import { FixedTimer } from './timers-fixed';
import { useCueSettings } from './use-cue-settings';

type View = 'manual' | 'practice';

export function Timers(props: { store?: KeyValueStore | undefined; reducedMotion?: boolean; cue?: [CueSettings, (patch: Partial<CueSettings>) => void];
  /** For Practice: the Run's cue group, the timing constants and where an applied bias goes. */
  practice?: { runCues: RunCueSettings; plan: PlanConstants; onApplyBias: (frames: number) => void } }) {
  const store = props.store ?? browserStore();
  const own = useCueSettings(store);
  // The app passes the shared settings so the Run tab sees the same values.
  const [settings, update] = props.cue ?? own;
  const [view, setView] = useState<View>('manual');
  return (
    <>
      <Segmented<View> label="Timers" name="timers-view" value={view} onChange={setView}
        options={[{ value: 'manual', label: 'Manual timer (Fixed Offset)' }, { value: 'practice', label: 'Practice' }]} />
      {view === 'manual' ? (
        <>
          <FixedTimer store={store} settings={settings} {...(props.reducedMotion === undefined ? {} : { reducedMotion: props.reducedMotion })} />
          <CueTest settings={settings} onSettings={update} {...(props.reducedMotion === undefined ? {} : { reducedMotion: props.reducedMotion })} />
        </>
      ) : props.practice ? <Practice cue={settings} {...props.practice} {...(props.reducedMotion === undefined ? {} : { reducedMotion: props.reducedMotion })} /> : <p class="mute">Practice needs the app settings.</p>}
    </>
  );
}
