import { useState } from 'preact/hooks';
import { audioContext, playPreview } from '../cues/audio';
import { BEEP_IDS, LATENCY_RANGE, VOLUME_RANGE, soundEnabled, type BeepId, type CueMode, type CueSettings } from '../cues/gating';
import { FieldGroup, InfoTip, NumberField, Segmented } from './controls';

const MODES = [{ value: 'visual', label: 'Visual' }, { value: 'audio', label: 'Audio' }, { value: 'both', label: 'Both' }] as const;
const SOUND_LABELS: Record<BeepId, string> = { ping1: 'Ping 1', ping2: 'Ping 2', click1: 'Click', clack: 'Clack' };

export const MODE_TIP = 'Visual flashes the cue panel. Audio plays a sound and shows the sweep bar, with no flash. Both does both, but the display delay and the audio delay are set separately, so the flash and the sound can land at different moments. Press on the sound and use the flash as a backup. Bluetooth speakers and headphones often add 100ms or more that the page cannot measure, so if your saves land early or late with one output, change Bias for Audio.';

/** What the browser says the output delay is, in whole ms, or null when it does not say (or says 0). */
export function outputDelayMs(ctx: { outputLatency?: number; baseLatency?: number } | undefined): number | null {
  const s = ctx ? (ctx.outputLatency || 0) + (ctx.baseLatency || 0) : 0;
  return Number.isFinite(s) && s > 0 ? Math.round(s * 1000) : null;
}

/** The Cue type choice, with its tooltip beside the label. */
export function CueTypeField(props: { id: string; settings: CueSettings; onChange: (p: Partial<CueSettings>) => void }) {
  return <Segmented<CueMode> label="Cue type" name={`${props.id}-mode`} value={props.settings.mode} options={MODES} tip={MODE_TIP} onChange={(mode) => props.onChange({ mode })} />;
}

/**
 * For Audio and Both: the sound, volume, audio delay and the two play buttons on one row. Renders nothing in Visual.
 * `id` keeps the ids apart if the same controls sit in more than one place.
 */
export function AudioControls(props: { id: string; settings: CueSettings; onChange: (p: Partial<CueSettings>) => void }) {
  const s = props.settings;
  const [note, setNote] = useState('');
  const [reported, setReported] = useState<number | null>(null);
  const play = async (final: boolean) => {
    // A refusal (no user activation yet) comes back as false, a sound that will not decode as a rejection.
    const ok = await playPreview(s.sound, s.volume, final).catch(() => null);
    setNote(ok === null ? 'The browser could not play this sound.' : ok ? '' : 'The browser did not play the sound. Click the page and try again.');
    setReported(ok ? outputDelayMs(audioContext()) : null);
  };
  if (!soundEnabled(s)) return null;
  return (
    <>
      <div class="group-title">Audio</div>
      <FieldGroup id={`${props.id}-audio`}>
        <div class="field">
          <div class="label-row"><label for={`${props.id}-sound`}>Sound</label><InfoTip text="The final cue is the same sound, higher." /></div>
          <select id={`${props.id}-sound`} class="input" value={s.sound} onChange={(e) => props.onChange({ sound: e.currentTarget.value as BeepId })}>
            {BEEP_IDS.map((b) => <option key={b} value={b}>{SOUND_LABELS[b]}</option>)}
          </select>
        </div>
        <NumberField label="Volume (0 to 100)" id={`${props.id}-volume`} narrow value={s.volume} min={VOLUME_RANGE.min} max={VOLUME_RANGE.max} onChange={(volume) => props.onChange({ volume })} />
        <NumberField label="Audio delay (ms)" id={`${props.id}-audio-delay`} tip="How late the sound reaches your ears (speakers, Bluetooth). A positive number plays the sound that much earlier." value={s.audioLatencyMs} min={LATENCY_RANGE.min} max={LATENCY_RANGE.max} onChange={(audioLatencyMs) => props.onChange({ audioLatencyMs })} />
        <div class="play-pair">
          <button type="button" class="btn" onClick={() => play(false)}>Play sound</button>
          <button type="button" class="btn" onClick={() => play(true)}>Play final cue</button>
        </div>
      </FieldGroup>
      <p class="mute small">Bluetooth audio plays late. Use wired or built-in speakers if you can.</p>
      {reported === null ? null : <p class="mute small" data-testid="output-delay">This browser reports about {reported}ms between playing a sound and it leaving the device. That is a hint only: it is not applied, and it cannot see Bluetooth or speaker delay. If saves land early or late with this output, change Bias.</p>}
      {note ? <p class="notice" role="status">{note}</p> : null}
    </>
  );
}
