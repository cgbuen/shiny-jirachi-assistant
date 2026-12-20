import { useEffect, useRef, useState } from 'preact/hooks';
import { fixedCues, fixedRemaining, cueSpan } from '../core/scheduler';
import { validateFixed, type FixedField, type FixedFields } from '../core/timerspec';
import { CueRunner, prefersReducedMotion, type CueRun } from '../cues/render';
import { FAST_INTERVAL_MS, needsConfirmation, type CueSettings } from '../cues/gating';
import { parseFixedFields } from '../state/timer';
import { readAll, writeSection, type KeyValueStore } from '../state/persist';
import { Card, Check } from './controls';

const SECTION = 'timer';
/** The run ends this long after the last offset, so the final flash is seen. */
const TAIL_MS = 600;

const LABELS: Record<FixedField, string> = { offsets: 'Offset(s), ms, separated by /', interval: 'Interval (ms)', beeps: 'Beeps' };
const WIDTH: Record<FixedField, string> = { offsets: '260px', interval: '100px', beeps: '80px' };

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
  const needConfirm = info !== null && needsConfirmation(info.interval, info.beeps, props.settings, reduced);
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
      <p class="mute">A simple countdown with cues, for testing the cue settings and as a fallback. The live run happens on the Run tab. The last cue of each offset is exactly on that offset.</p>
      <div class="row">
        {(['offsets', 'interval', 'beeps'] as const).map((k) => (
          <div class="field" key={k}>
            <label for={`fixed-${k}`}>{LABELS[k]}</label>
            <input id={`fixed-${k}`} class="input" style={{ width: WIDTH[k] }} value={fields[k]} disabled={run !== null} autocomplete="off"
              aria-invalid={errors[k] ? 'true' : undefined} aria-describedby={errors[k] ? `fixed-${k}-err` : undefined}
              onInput={(e) => set(k, e.currentTarget.value)} />
            {errors[k] ? <small class="err" id={`fixed-${k}-err`}>{errors[k]}</small> : null}
          </div>
        ))}
      </div>
      {needConfirm && (
        <div class="notice" role="alert">
          An interval below {FAST_INTERVAL_MS} ms flashes more than three times a second, which can be uncomfortable or unsafe for people sensitive to flashing.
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
