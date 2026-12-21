import { useMemo, useRef, useState } from 'preact/hooks';
import type { Attempt } from '../core/attemptlog';
import { attemptFromRun } from '../state/log';
import { formatPlayTime } from '../core/checksum';
import { type PlanConstants } from '../core/flowplan';
import { NUDGE_GUARD_MS, canAdjust, cueSpan, elapsed, remaining, variableCues } from '../core/scheduler';
import type { CueSettings } from '../cues/gating';
import { CueRunner } from '../cues/render';
import { SWEEP_LEAD_MS } from '../cues/sweep';
import { cfgFor, type RunAction, type RunCues, type RunState } from '../state/run';
import { NudgePanel } from './nudge-panel';
import { formatStopwatch } from './stopwatch';

/**
 * The armed view (SPEC 5.6): Abort, time remaining, the cue panel with the sweep bar, plus and minus one
 * frame with Undo, and the Nudge panel, which shrinks to one line once the final cue span is near.
 */
export function ArmedView(props: {
  state: RunState; dispatch: (a: RunAction) => void; plan: PlanConstants; cues: RunCues; cue: CueSettings; reducedMotion?: boolean;
  /** Adds an entry to the attempt log. */
  onLog?: (a: Attempt) => void;
}) {
  const { state: s, plan: k, dispatch } = props;
  const done = s.finished;
  const [logged, setLogged] = useState(false);
  const [asking, setAsking] = useState(false);
  const left = useRef<HTMLSpanElement>(null);
  const spent = useRef<HTMLSpanElement>(null);
  const engine = s.engine!;
  const { cues } = props;
  const cfg = cfgFor(s.target!, k, cues);
  const span = cueSpan(cues.interval, cues.beeps);
  const live = (now: number) => ({
    collapsed: (remaining(engine, cfg, now) ?? 0) <= span + SWEEP_LEAD_MS,
    adjustable: canAdjust(engine, cfg, now),
  });
  const [flags, setFlags] = useState(() => live(performance.now()));

  const run = useMemo(
    () => (done ? null : { startedAt: engine.startedAt!, cues: variableCues(engine, cfg), span }),
    [done, engine.startedAt, engine.frame, engine.adjusted, s.target],
  );

  const tick = (ms: number) => {
    const now = engine.startedAt! + ms;
    const r = remaining(engine, cfg, now)!;
    if (left.current) left.current.textContent = (Math.max(0, r) / 1000).toFixed(3);
    if (spent.current) spent.current.textContent = formatStopwatch(elapsed(engine, now));
    const f = live(now);
    if (f.collapsed !== flags.collapsed || f.adjustable !== flags.adjustable) setFlags(f);
    if (r < -(props.cue.flashMs + 600) && !s.finished) dispatch({ type: 'finish' });
  };

  const now = () => performance.now();
  const effective = s.target! + engine.adjusted;
  return (
    <div class="armed-view" data-testid="armed">
      <div class="row run-bar">
        <span class="pill">{done ? 'DONE' : 'ARMED'}</span>
        {done ? null : <button type="button" class="btn danger" onClick={() => dispatch({ type: 'abort' })}>Abort</button>}
      </div>
      <p class="mute small" data-testid="armed-character">Character {s.plan.name} · {s.plan.gender.toLowerCase()} · {s.plan.starter} · {s.plan.clock} (read only)</p>
      {done ? (
        <div class="card" role="status" data-testid="done">
          <h3>Done. Log this attempt</h3>
          <p class="mute">Target {formatPlayTime(effective)}. The entry holds the character, constants, cues and aim. Set the result in the Log tab once you have seen the Jirachi. The other tabs are open again.</p>
          <div class="row center">
            {props.onLog ? (
              <button type="button" class="btn primary" disabled={logged} onClick={() => {
                const a = attemptFromRun(s, { plan: k, cue: props.cue, runCues: cues, now: Date.now() });
                if (a) { props.onLog!(a); setLogged(true); }
              }}>{logged ? 'Added to the log' : 'Add to log'}</button>
            ) : null}
            {asking ? null : <button type="button" class="btn" onClick={() => (logged ? dispatch({ type: 'reset' }) : setAsking(true))}>New attempt</button>}
          </div>
          {asking ? (
            <div class="row start-over">
              <span class="mute small">This attempt isn't in the log yet. Start a new one anyway?</span>
              <button type="button" class="btn danger" onClick={() => dispatch({ type: 'reset' })}>Yes, new attempt</button>
              <button type="button" class="btn" onClick={() => setAsking(false)}>Keep this attempt</button>
            </div>
          ) : null}
        </div>
      ) : (
        <>
          <CueRunner run={run} settings={props.cue} {...(props.reducedMotion === undefined ? {} : { reducedMotion: props.reducedMotion })} onTick={tick}>
            <div class="mute">Time remaining</div>
            <div class="bignum remain"><span ref={left} data-testid="remaining">{((remaining(engine, cfg, now()) ?? 0) / 1000).toFixed(3)}</span> <small>s</small></div>
            <div class="mute small">elapsed <span class="mono" ref={spent} data-testid="armed-elapsed">{formatStopwatch(elapsed(engine, now()))}</span> · target play time <span data-testid="armed-target">{formatPlayTime(effective)}{engine.adjusted !== 0 ? ` (${engine.adjusted > 0 ? '+' : ''}${engine.adjusted} frames)` : ''}</span></div>
          </CueRunner>
          <div class="row adjust">
            <button type="button" class="btn" disabled={!flags.adjustable} onClick={() => dispatch({ type: 'armedAdjust', delta: -1, now: now(), k, cues })}>−1 frame</button>
            <button type="button" class="btn" disabled={!flags.adjustable} onClick={() => dispatch({ type: 'armedAdjust', delta: 1, now: now(), k, cues })}>+1 frame</button>
            <button type="button" class="btn" disabled={s.history.length === 0 || !flags.adjustable} onClick={() => dispatch({ type: 'undo', now: now(), k, cues })}>Undo</button>
            {!flags.adjustable ? <span class="mute small">Locked: the cue span is about to start ({NUDGE_GUARD_MS} ms guard).</span> : null}
            {s.armError ? <span class="notice" role="alert">Refused: {s.armError}.</span> : null}
          </div>
          <NudgePanel state={s} dispatch={dispatch} plan={k} cues={cues} collapsed={flags.collapsed} canChange={flags.adjustable} />
        </>
      )}
    </div>
  );
}
