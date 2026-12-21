import { useState } from 'preact/hooks';
import { playPreview } from '../cues/audio';
import { BEEP_IDS, LATENCY_RANGE, VOLUME_RANGE, soundEnabled, type BeepId, type CueMode, type CueSettings } from '../cues/gating';
import { FieldGroup, InfoTip, NumberField, Segmented } from './controls';

const MODES = [{ value: 'visual', label: 'Visual' }, { value: 'audio', label: 'Audio' }, { value: 'both', label: 'Both' }] as const;
const SOUND_LABELS: Record<BeepId, string> = { ping1: 'Ping 1', ping2: 'Ping 2', click1: 'Click', clack: 'Clack' };

export const MODE_TIP = 'Visual flashes the cue panel. Audio plays a sound and shows the sweep bar, with no flash. Both does both, but the display delay and the audio delay are set separately, so the flash and the sound can land at different moments and it is not clear which to trust: pick one to press on. Bluetooth speakers and headphones often add 100ms or more that the page cannot measure, so set the audio delay from a Practice run on the output you will use.';

/**
 * The cue type, and for Audio and Both the sound, volume and audio delay. `id` keeps the ids and radio group
 * names apart when the same controls sit in Settings and in the Cue test card.
 */
export function AudioControls(props: { id: string; settings: CueSettings; onChange: (p: Partial<CueSettings>) => void }) {
  const s = props.settings;
  const [note, setNote] = useState('');
  const play = async (final: boolean) => setNote((await playPreview(s.sound, s.volume, final)) ? '' : 'The browser did not play the sound. Click the page and try again.');
  return (
    <>
      <div class="row center">
        <Segmented<CueMode> label="Cue type" name={`${props.id}-mode`} value={s.mode} options={MODES} onChange={(mode) => props.onChange({ mode })} />
        <span data-testid="mode-tip"><InfoTip text={MODE_TIP} /></span>
      </div>
      {soundEnabled(s) ? (
        <>
          <FieldGroup id={`${props.id}-audio`}>
            <div class="field">
              <label for={`${props.id}-sound`}>Sound</label>
              <select id={`${props.id}-sound`} class="input" value={s.sound} onChange={(e) => props.onChange({ sound: e.currentTarget.value as BeepId })}>
                {BEEP_IDS.map((b) => <option key={b} value={b}>{SOUND_LABELS[b]}</option>)}
              </select>
            </div>
            <NumberField label="Volume (0 to 100)" id={`${props.id}-volume`} narrow value={s.volume} min={VOLUME_RANGE.min} max={VOLUME_RANGE.max} onChange={(volume) => props.onChange({ volume })} />
            <NumberField label="Audio delay (ms)" id={`${props.id}-audio-delay`} value={s.audioLatencyMs} min={LATENCY_RANGE.min} max={LATENCY_RANGE.max} onChange={(audioLatencyMs) => props.onChange({ audioLatencyMs })} />
          </FieldGroup>
          <p class="mute small">Audio delay: how late the sound reaches your ears (speakers, Bluetooth). A positive number plays the sound that much earlier. The final cue is the same sound, higher.</p>
          <div class="row">
            <button type="button" class="btn" onClick={() => play(false)}>Play sound</button>
            <button type="button" class="btn" onClick={() => play(true)}>Play final cue sound</button>
          </div>
          {note ? <p class="notice" role="status">{note}</p> : null}
        </>
      ) : null}
    </>
  );
}
