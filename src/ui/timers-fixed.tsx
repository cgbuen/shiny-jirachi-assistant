import { useEffect, useRef, useState } from 'preact/hooks';
import { fixedCues, fixedRemaining, cueSpan, minCueGap } from '../core/scheduler';
import { validateFixed, type FixedField, type FixedFields } from '../core/timerspec';
import { CueRunner, prefersReducedMotion, type CueRun } from '../cues/render';
import { FAST_INTERVAL_MS, fastFlash, needsConfirmation, type CueSettings } from '../cues/gating';
import { parseFixedFields } from '../state/timer';
import { readAll, writeSection, type KeyValueStore } from '../state/persist';
import { Card, Check, FieldGroup, TextField } from './controls';

const SECTION = 'timer';
/** The run ends this long after the last offset, so the final flash is seen. */
const TAIL_MS = 600;

const LABELS: Record<FixedField, string> = { offsets: 'Offset(s), ms, separated by /', interval: 'Interval (ms)', beeps: 'Beeps' };
const WIDTH: Record<FixedField, string> = { offsets: '16.25rem', interval: '6.25rem', beeps: '5rem' };

/** The manual Fixed Offset timer: a countdown from the largest offset, cues before each offset. */
export function FixedTimer(props: { store: KeyValueStore | undefined; settings: CueSettings; reducedMotion?: boolean }) {
  const reduced = props.reducedMotion ?? prefersReducedMotion();
  const [fields, setFields] = useState<FixedFields>(() => parseFixedFields(readAll(props.store).data[SECTION]));
  const [run, setRun] = useState<CueRun | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [hiddenDuring, setHiddenDuring] = useState(false);
  const count = useRef<HTMLSpanElement>(null);

  useEffect(() => { writeSection(props.store, SECTION, fields); }, [fields, props.store]);

  const result = validateFixed(fields);
  const errors = result.ok ? {} : result.errors;
  const info = result.ok ? result.info : null;
  // Two offsets close together flash as fast as a short interval does, so the gap between any two cues counts.
  const needConfirm = info !== null && (needsConfirmation(info.interval, info.beeps, props.settings, reduced) || fastFlash(minCueGap(fixedCues(info)), props.settings, reduced));
  const canStart = info !== null && !run && (!needConfirm || confirmed);
  const maxOffset = info?.offsets[info.offsets.length - 1] ?? 0;

  // Hidden tabs are slowed down by the browser, so tell the user if that happened during a run.
  useEffect(() => {
    if (!run) return;
    const on = () => { if (document.visibilityState === 'hidden') setHiddenDuring(true); };
    document.addEventListener('visibilitychange', on);
    return () => document.removeEventListener('visibilitychange', on);
  }, [run]);

  const start = () => {
    if (!info) return;
    setHiddenDuring(false);
    setRun({ startedAt: performance.now(), cues: fixedCues(info), span: cueSpan(info.interval, info.beeps) });
  };
  const tick = (ms: number) => {
    if (!info) return;
    if (count.current) count.current.textContent = (fixedRemaining(info, ms) / 1000).toFixed(3);
    if (ms >= maxOffset + TAIL_MS + props.settings.flashMs) setRun(null);
  };

  const set = (k: FixedField, v: string) => { setFields((f) => ({ ...f, [k]: v })); setConfirmed(false); };

  return (
    <Card title="Manual timer (Fixed Offset)">
      <p class="mute">A simple countdown with cues, as a fallback. The live run happens on the Run tab. The last cue of each offset is exactly on that offset. The cue sound and flash are set in Settings, which also has a test of the cues.</p>
      <FieldGroup id="fixed-row">
        {(['offsets', 'interval', 'beeps'] as const).map((k) => (
          <TextField key={k} id={`fixed-${k}`} label={LABELS[k]} errorLabel="" value={fields[k]} error={errors[k] ?? null}
            style={{ width: WIDTH[k] }} disabled={run !== null} onInput={(v) => set(k, v)} />
        ))}
      </FieldGroup>
      {needConfirm && (
        <div class="notice" role="alert">
          Cues closer together than {FAST_INTERVAL_MS}ms (the interval, or two offsets) flash more than three times a second, which can be uncomfortable or unsafe for people sensitive to flashing.
          <Check label="I understand, flash anyway" checked={confirmed} onChange={setConfirmed} />
        </div>
      )}
      <div class="row">
        {run ? <button type="button" class="btn" onClick={() => setRun(null)}>Stop</button>
          : <button type="button" class="btn primary" disabled={!canStart} onClick={start}>Start</button>}
      </div>
      {hiddenDuring && <p class="notice" role="alert">This tab was hidden during the run. The browser slows hidden tabs, so cues may have been late or missed.</p>}
      <CueRunner run={run} settings={props.settings} reducedMotion={reduced} onTick={tick}>
        <div class="mute">Countdown</div>
        <div class="bignum"><span ref={count} data-testid="countdown">{(maxOffset / 1000).toFixed(3)}</span> <small>s</small></div>
      </CueRunner>
    </Card>
  );
}
