import { useRef, useState } from 'preact/hooks';
import { formatPlayTime } from '../core/checksum';
import { offsetMs, type PlanConstants } from '../core/flowplan';
import { cueSpan, elapsed, remaining, variableCues } from '../core/scheduler';
import type { CueSettings } from '../cues/gating';
import { CueRunner } from '../cues/render';
import { RUN_CUES, variableConfig, type RunAction, type RunState } from '../state/run';
import { formatStopwatch } from './stopwatch';

/**
 * The armed view, first version: Abort, time remaining (large), elapsed, target and the cue panel with the
 * sweep bar. Plus and minus, Undo, the Nudge panel and the log prompt arrive in Task 13a.
 */
export function ArmedView(props: { state: RunState; dispatch: (a: RunAction) => void; plan: PlanConstants; cue: CueSettings; reducedMotion?: boolean }) {
  const { state: s, plan: k } = props;
  const [done, setDone] = useState(false);
  const left = useRef<HTMLSpanElement>(null);
  const spent = useRef<HTMLSpanElement>(null);
  const engine = s.engine!;
  const cfg = variableConfig(offsetMs(s.target!, k), k.fps);
  const run = done ? null : { startedAt: engine.startedAt!, cues: variableCues(engine, cfg), span: cueSpan(RUN_CUES.interval, RUN_CUES.beeps) };

  const tick = (ms: number) => {
    const now = engine.startedAt! + ms;
    const r = remaining(engine, cfg, now)!;
    if (left.current) left.current.textContent = (Math.max(0, r) / 1000).toFixed(3);
    if (spent.current) spent.current.textContent = formatStopwatch(elapsed(engine, now));
    if (r < -(props.cue.flashMs + 600)) setDone(true);
  };

  return (
    <div class="armed-view" data-testid="armed">
      <div class="row run-bar">
        <span class="pill">ARMED</span>
        <button type="button" class="btn danger" onClick={() => props.dispatch({ type: 'abort' })}>Abort</button>
      </div>
      <p class="mute small" data-testid="armed-character">Character {s.plan.name} · {s.plan.gender.toLowerCase()} · {s.plan.starter} · {s.plan.clock} (read only)</p>
      {done ? (
        <div class="card" role="status">
          <h3 style={{ marginTop: 0 }}>Target time reached</h3>
          <p class="mute">The log prompt arrives in Task 19.</p>
          <button type="button" class="btn primary" onClick={() => props.dispatch({ type: 'reset' })}>Back to the Plan</button>
        </div>
      ) : (
        <CueRunner run={run} settings={props.cue} {...(props.reducedMotion === undefined ? {} : { reducedMotion: props.reducedMotion })} onTick={tick}>
          <div class="mute">Time remaining</div>
          <div class="bignum remain"><span ref={left} data-testid="remaining">{(((remaining(engine, cfg, performance.now()) ?? 0) / 1000)).toFixed(3)}</span> <small>s</small></div>
          <div class="mute small">elapsed <span class="mono" ref={spent} data-testid="armed-elapsed">{formatStopwatch(elapsed(engine, performance.now()))}</span> · target {formatPlayTime(s.target!)}</div>
        </CueRunner>
      )}
    </div>
  );
}
