import { useEffect, useMemo, useState } from 'preact/hooks';
import { cueSpan, cuesFor } from '../core/scheduler';
import { CueRunner, prefersReducedMotion, type CueRun } from '../cues/render';
import { FAST_INTERVAL_MS, flashEnabled, needsConfirmation, type CueSettings } from '../cues/gating';
import type { Fired } from '../cues/raf-engine';

const LEAD_MS = 6000;

const fmt = (n: number) => n.toFixed(1);

/**
 * A short test run of the cues in Settings: one group with the Run's interval and beeps (flash, sweep bar and sound), then the
 * observed timing error of each cue (frame time minus target time). The same settings drive the Run screen. A fast interval needs
 * the same "flash anyway" agreement the Run does (`fastOk`).
 */
export function CueTest(props: { settings: CueSettings; interval: number; beeps: number; fastOk: boolean; reducedMotion?: boolean }) {
  const { settings, interval, beeps } = props;
  const reduced = props.reducedMotion ?? prefersReducedMotion();
  const [run, setRun] = useState<CueRun | null>(null);
  const [observed, setObserved] = useState<Fired[]>([]);
  const [periodMs, setPeriodMs] = useState<number | null>(null);
  const [base, setBase] = useState(0);

  const span = cueSpan(interval, beeps);
  const finalAt = Math.max(LEAD_MS, span + 2000);
  const needConfirm = needsConfirmation(interval, beeps, settings, reduced);
  const canStart = !run && (!needConfirm || props.fastOk);
  const flashing = flashEnabled(settings, reduced);

  // The run ends a second after its final cue.
  useEffect(() => {
    if (!run) return;
    const id = setTimeout(() => setRun(null), finalAt + 1000);
    return () => clearTimeout(id);
  }, [run, finalAt]);

  const startRun = () => {
    setObserved([]);
    setPeriodMs(null);
    const startedAt = performance.now();
    setBase(startedAt);
    setRun({ startedAt, cues: cuesFor(finalAt, interval, beeps), span });
  };

  const stats = useMemo(() => {
    if (observed.length === 0) return null;
    const errs = observed.map((o) => o.errorMs);
    return { mean: errs.reduce((a, b) => a + b, 0) / errs.length, maxAbs: Math.max(...errs.map(Math.abs)) };
  }, [observed]);
  const half = periodMs === null ? null : periodMs / 2;

  return (
    <div class="stack" data-testid="cue-test">
      <div class="group-title">Test the cues</div>
      <p class="mute">Runs one group of {beeps} {beeps === 1 ? 'cue' : 'cues'} {interval}ms apart, {finalAt / 1000}s after you press Start, so you can see the panel flash and the sweep bar and read the timing the page achieved on this display. Keep this window in front.</p>
      {needConfirm && !props.fastOk ? <p class="mute small">An interval below {FAST_INTERVAL_MS}ms flashes more than three times a second. Tick "I understand, flash anyway" above to test it.</p> : null}
      <div class="row">
        {run ? <button type="button" class="btn" onClick={() => setRun(null)}>Stop</button>
          : <button type="button" class="btn primary" disabled={!canStart} onClick={startRun}>Start cue test</button>}
      </div>
      <CueRunner run={run} settings={settings} reducedMotion={reduced} onFire={(f) => setObserved((o) => [...o, f])} onEnd={setPeriodMs}>
        <p class="mute">Cue panel: this box flashes on each cue ({flashing ? 'orange on the final cue' : settings.mode === 'audio' ? 'Audio mode: listen, and watch the sweep bar' : 'flashing is off, watch the sweep bar'}).</p>
      </CueRunner>
      {observed.length > 0 && (
        <div class="cue-results">
          <table>
            <thead><tr><th>Cue</th><th>Target (ms)</th><th>Error (ms)</th></tr></thead>
            <tbody>
              {observed.map((o) => (
                <tr key={o.index}><td>{o.index + 1}{o.final ? ' (final)' : ''}</td><td class="m">{fmt(o.target - base)}</td><td class="m">{fmt(o.errorMs)}</td></tr>
              ))}
            </tbody>
          </table>
          {stats && (
            <p class="mute">Mean error {fmt(stats.mean)}ms, largest {fmt(stats.maxAbs)}ms
              {half !== null && periodMs !== null ? `. Display ${fmt(1000 / periodMs)}Hz, so half a frame is ${fmt(half)}ms.` : '.'}</p>
          )}
        </div>
      )}
    </div>
  );
}
