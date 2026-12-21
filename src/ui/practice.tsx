import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { cueSpan, cuesFor } from '../core/scheduler';
import { DEFAULT_PRESSES, PRESS_RANGE, pressError, pressStats, roundBias, suggestBias } from '../core/practice';
import type { PlanConstants } from '../core/flowplan';
import { CueRunner, prefersReducedMotion, type CueRun } from '../cues/render';
import { runCueSettings, type RunCueSettings } from '../state/settings';
import { MODE_LABEL, type CueSettings } from '../cues/gating';
import { Card, FieldGroup, NumberField } from './controls';

/** One practice timer: the final cue lands this long after it starts (more if the cue group is longer). */
const TRIAL_MS = 5000;
const GRACE_MS = 1000;
const GAP_MS = 800;

const fmt = (n: number, d = 1) => n.toFixed(d);
const sign = (n: number, d = 1) => `${n > 0 ? '+' : ''}${n.toFixed(d)}`;

interface Trial { startedAt: number; finalAt: number; got: boolean }

/**
 * Practice: a short timer with the Run's cue group, repeated. Press Space (or the button) on the final cue
 * each time. The mean error becomes a suggested bias for the Offset.
 */
export function Practice(props: {
  cue: CueSettings; runCues: RunCueSettings; plan: PlanConstants; onApplyBias: (frames: number) => void; reducedMotion?: boolean;
}) {
  const reduced = props.reducedMotion ?? prefersReducedMotion();
  const settings = runCueSettings(props.runCues, props.cue, reduced);
  const { interval, beeps } = props.runCues;
  const span = cueSpan(interval, beeps);
  const finalAt = Math.max(TRIAL_MS, span + 2000);
  const [total, setTotal] = useState(DEFAULT_PRESSES);
  const [running, setRunning] = useState(false);
  const [run, setRun] = useState<CueRun | null>(null);
  const [errors, setErrors] = useState<number[]>([]);
  const [missed, setMissed] = useState(0);
  const trial = useRef<Trial | null>(null);
  const count = useRef(0);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const goal = useRef(total);
  goal.current = total;

  const clear = () => { timers.current.forEach(clearTimeout); timers.current = []; };
  const stop = () => { clear(); trial.current = null; setRun(null); setRunning(false); };
  useEffect(() => clear, []);

  const begin = () => {
    const startedAt = performance.now();
    trial.current = { startedAt, finalAt, got: false };
    setRun({ startedAt, cues: cuesFor(finalAt, interval, beeps), span });
    timers.current.push(setTimeout(() => {
      const t = trial.current;
      trial.current = null;
      setRun(null);
      if (t && !t.got) setMissed((m) => m + 1);
      if (count.current >= goal.current) { setRunning(false); return; }
      timers.current.push(setTimeout(begin, GAP_MS));
    }, finalAt + GRACE_MS));
  };
  const start = () => { clear(); count.current = 0; setErrors([]); setMissed(0); setRunning(true); begin(); };

  // The first press of each timer counts. Space is taken so it cannot also click a button.
  const press = (timeStamp: number) => {
    const t = trial.current;
    if (!t || t.got || timeStamp < t.startedAt) return;
    t.got = true;
    count.current += 1;
    setErrors((e) => [...e, pressError(timeStamp, t.startedAt + t.finalAt)]);
  };
  useEffect(() => {
    if (!running) return;
    const on = (e: KeyboardEvent) => {
      if (e.code !== 'Space' && e.key !== ' ') return;
      e.preventDefault();
      if (!e.repeat) press(e.timeStamp);
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [running]);

  const stats = useMemo(() => pressStats(errors), [errors]);
  const bias = stats ? suggestBias(stats.meanMs, props.plan.fps) : null;
  const done = !running && errors.length >= total;

  return (
    <>
      <Card title="Practice">
        <p class="mute">Each round is a short timer with the Run's cue group ({beeps} beep{beeps === 1 ? '' : 's'}, {interval}ms apart). Press Space, or the pad below, exactly on the final cue. The page compares your press with the cue and suggests a bias for the Offset. Keep this window in front and on the display you will really use. It runs with the current cue type ({MODE_LABEL[props.cue.mode]}), and the bias it applies is kept for that cue type only, because the flash and the sound reach you at different times.</p>
        <FieldGroup id="practice-row">
          <NumberField label="Presses" id="practice-presses" narrow value={total} min={PRESS_RANGE.min} max={PRESS_RANGE.max} onChange={setTotal} />
          {running ? <button type="button" class="btn" onClick={stop}>Stop</button>
            : <button type="button" class="btn primary" onClick={start}>Start practice</button>}
          <span class="mute" data-testid="practice-progress" role="status">
            {running ? `Press ${Math.min(errors.length + 1, total)} of ${total}` : done ? 'Done' : errors.length ? 'Stopped' : ''}
            {missed ? ` · ${missed} round${missed === 1 ? '' : 's'} with no press` : ''}
          </span>
        </FieldGroup>
        <CueRunner run={run} settings={settings} reducedMotion={reduced}>
          <button type="button" class="btn pad" disabled={!running} onPointerDown={(e) => press(e.timeStamp)} onKeyDown={(e) => { if (e.key === ' ') e.preventDefault(); }}>
            Press here on the final cue (or Space)
          </button>
        </CueRunner>
      </Card>
      {stats && bias ? (
        <Card title="Result" aside={<span class="mute small">{stats.n} press{stats.n === 1 ? '' : 'es'}</span>}>
          <table data-testid="practice-stats">
            <tbody>
              <tr><th>Mean error</th><td class="m" data-testid="mean">{sign(stats.meanMs)}ms</td><td class="mute small">{stats.meanMs > 0 ? 'you press late' : stats.meanMs < 0 ? 'you press early' : 'on the cue'}</td></tr>
              <tr><th>Standard deviation</th><td class="m" data-testid="sd">{stats.sdMs === null ? 'needs 2 presses' : `${fmt(stats.sdMs)}ms`}</td><td class="mute small">spread between presses</td></tr>
              <tr><th>Suggested bias</th><td class="m" data-testid="bias">{sign(bias.ms)}ms = {sign(bias.frames, 2)} frames</td><td class="mute small">{bias.ms > 0 ? 'delays the cue' : bias.ms < 0 ? 'brings the cue earlier' : ''}</td></tr>
              <tr><th>Bias now ({MODE_LABEL[props.cue.mode]})</th><td class="m" data-testid="bias-now">{props.plan.biasFrames} frames</td><td /></tr>
            </tbody>
          </table>
          {stats.sdMs !== null && Math.abs(bias.ms) < stats.sdMs / Math.sqrt(stats.n) ? (
            <p class="mute small">The mean is within the noise of {stats.n} presses (SD / √n = {fmt(stats.sdMs / Math.sqrt(stats.n))}ms). More presses give a steadier suggestion.</p>
          ) : null}
          <div class="row center">
            <button type="button" class="btn primary" disabled={running} onClick={() => props.onApplyBias(roundBias(bias.frames))}>Apply bias</button>
            <button type="button" class="btn" disabled={props.plan.biasFrames === 0} onClick={() => props.onApplyBias(0)}>Reset bias to 0</button>
            <span class="mute small">Replaces the {MODE_LABEL[props.cue.mode]} bias in Settings. It is added to every Offset made with {MODE_LABEL[props.cue.mode]} cues.</span>
          </div>
          <details>
            <summary class="mute">Each press</summary>
            <p class="mono small" data-testid="presses">{errors.map((e) => sign(e)).join(', ')}ms</p>
          </details>
        </Card>
      ) : null}
    </>
  );
}
