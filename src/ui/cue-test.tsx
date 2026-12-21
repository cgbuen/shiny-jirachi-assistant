import { useEffect, useMemo, useState } from 'preact/hooks';
import { cueSpan, cuesFor } from '../core/scheduler';
import { CueRunner, prefersReducedMotion, type CueRun } from '../cues/render';
import {
  FAST_INTERVAL_MS, FLASH_RANGE, LATENCY_RANGE, flashEnabled, needsConfirmation, type CueSettings,
} from '../cues/gating';
import type { Fired } from '../cues/raf-engine';
import { AudioControls } from './audio-controls';
import { Card, Check, FieldGroup, NumberField } from './controls';

const LEAD_MS = 6000;

const fmt = (n: number) => n.toFixed(1);

/**
 * A short test run of the visual cue: flash and sweep bar for one group of beeps, then the observed timing
 * error of each cue (frame time minus target time). The same settings drive the Run screen.
 */
export function CueTest(props: { settings: CueSettings; onSettings: (patch: Partial<CueSettings>) => void; reducedMotion?: boolean }) {
  const { settings } = props;
  const reduced = props.reducedMotion ?? prefersReducedMotion();
  const [interval, setInterval_] = useState(500);
  const [beeps, setBeeps] = useState(5);
  const [confirmed, setConfirmed] = useState(false);
  const [run, setRun] = useState<CueRun | null>(null);
  const [observed, setObserved] = useState<Fired[]>([]);
  const [periodMs, setPeriodMs] = useState<number | null>(null);
  const [base, setBase] = useState(0);

  const span = cueSpan(interval, beeps);
  const finalAt = Math.max(LEAD_MS, span + 2000);
  const needConfirm = needsConfirmation(interval, beeps, settings, reduced);
  const canStart = !run && (!needConfirm || confirmed);
  const flashing = flashEnabled(settings, reduced);
  const update = props.onSettings;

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
    <Card title="Cue test">
      <p class="mute">Runs one group of cues {finalAt / 1000}s after you press Start, so you can see the panel flash and the sweep bar and read the timing the page achieved on this display. Keep this window in front.</p>
      <FieldGroup id="cue-fields">
        <NumberField label="Test interval (ms)" value={interval} min={1} max={60_000} onChange={setInterval_} id="cue-interval" />
        <NumberField label="Test beeps" value={beeps} min={1} max={20} onChange={setBeeps} id="cue-beeps" />
      </FieldGroup>
      <AudioControls id="cue-test" settings={settings} onChange={update} />
      {settings.mode === 'audio' ? null : (
        <>
          <FieldGroup id="cue-visual">
            <NumberField label="Flash length (ms)" value={settings.flashMs} min={FLASH_RANGE.min} max={FLASH_RANGE.max} onChange={(v) => update({ flashMs: v })} id="cue-flash" />
            <NumberField label="Display delay (ms)" value={settings.latencyMs} min={LATENCY_RANGE.min} max={LATENCY_RANGE.max} onChange={(v) => update({ latencyMs: v })} id="cue-delay" />
          </FieldGroup>
          <p class="mute">Display delay: how late the flash reaches your eyes (screen, capture card). A positive number draws the flash that much earlier.</p>
          <Check label="No flashing (sweep bar only)" checked={!flashing} onChange={(v) => update({ noFlash: v })}
            note={settings.noFlash === null && reduced ? 'Following your system "reduce motion" setting.' : ''} />
        </>
      )}
      {needConfirm && (
        <div class="notice" role="alert">
          An interval below {FAST_INTERVAL_MS}ms flashes more than three times a second, which can be uncomfortable or unsafe for people sensitive to flashing.
          <Check label="I understand, flash anyway" checked={confirmed} onChange={setConfirmed} />
        </div>
      )}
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
    </Card>
  );
}
