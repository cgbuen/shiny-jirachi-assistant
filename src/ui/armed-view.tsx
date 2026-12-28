import { useMemo, useRef, useState } from 'preact/hooks';
import type { Attempt } from '../core/attemptlog';
import { attemptFromRun } from '../state/log';
import { formatPlayTime, hex4 } from '../core/checksum';
import { spreadOf } from '../core/jirachi';
import { type PlanConstants } from '../core/flowplan';
import { canChange, cueSpan, elapsed, remaining, variableCues } from '../core/scheduler';
import type { CueSettings } from '../cues/gating';
import { CueRunner } from '../cues/render';
import { SWEEP_LEAD_MS } from '../cues/sweep';
import { runNudge } from '../state/run-aim';
import { cfgFor, type RunAction, type RunCues, type RunState } from '../state/run';
import { NudgePanel } from './nudge-panel';
import { formatStopwatch } from './stopwatch';

/**
 * The armed view (SPEC 5.14): Pick a different target, time remaining, the cue panel with the sweep bar, and the Nudge
 * panel (moving the target and Undo are there), which shrinks to one line once the final cue span is near.
 */
export function ArmedView(props: {
  state: RunState; dispatch: (a: RunAction) => void; plan: PlanConstants; cues: RunCues; cue: CueSettings; reducedMotion?: boolean;
  /** Adds an entry to the attempt log. */
  onLog?: (a: Attempt) => void;
  /** Goes to the Identify tab. Offered once the attempt is logged. */
  onIdentify?: () => void;
  /** Whether the log still holds this entry. Deleting the entry in the Log tab makes the attempt unlogged again. */
  inLog?: (id: string) => boolean;
}) {
  const { state: s, plan: k, dispatch } = props;
  const done = s.finished;
  // The seed and nature aimed at for the species ticked so far: shown under the countdown, and on the Done card.
  const aim = useMemo(() => runNudge(s), [s.seen, s.target, s.want, s.id, s.plan]);
  const [loggedId, setLoggedId] = useState<string | null>(null);
  const logged = loggedId !== null && (props.inLog ? props.inLog(loggedId) : true);
  const [asking, setAsking] = useState(false);
  const left = useRef<HTMLSpanElement>(null);
  const spent = useRef<HTMLSpanElement>(null);
  const engine = s.engine!;
  const { cues } = props;
  const cfg = cfgFor(s.target!, k, cues);
  const span = cueSpan(cues.interval, cues.beeps);
  const live = (now: number) => ({
    collapsed: (remaining(engine, cfg, now) ?? 0) <= span + SWEEP_LEAD_MS,
    adjustable: canChange(engine, cfg, now),
  });
  const [flags, setFlags] = useState(() => live(performance.now()));

  const run = useMemo(
    () => (done ? null : { startedAt: engine.startedAt!, cues: variableCues(engine, cfg), span }),
    [done, engine.startedAt, engine.frame, s.target],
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
  return (
    <div class="armed-view" data-testid="armed">
      <div class="row run-bar">
        <span class="pill">{done ? 'DONE' : 'COMMITTED'}</span>
        {done ? null : <button type="button" class="btn" title="Goes back to the Target step. The stopwatch keeps running and your TID is kept." onClick={() => dispatch({ type: 'abort' })}>Pick a different target</button>}
      </div>
      <p class="mute small" data-testid="armed-character">Character {s.plan.name} · {s.plan.gender.toLowerCase()} · {s.plan.starter} · {s.plan.clock}</p>
      {done ? (
        <div class="card" data-testid="done">
          <h3>Done. Log this attempt</h3>
          <p class="mute">Target <span class="mono">{formatPlayTime(s.target!)}</span>{aim ? <> · <span class="mono" data-testid="done-aim">{hex4(aim.seed)}</span> · {spreadOf(aim.seed).nature}</> : <> · no aimed seed for the species you ticked</>}. The entry holds the character, constants, cues, and aim. Set the result in the Log tab once you have seen the Jirachi. The other tabs are open again.</p>
          <div class="row center">
            {props.onLog ? (
              <button type="button" class="btn primary" disabled={logged} onClick={() => {
                const a = attemptFromRun(s, { plan: k, cue: props.cue, runCues: cues, now: Date.now() });
                if (a) { props.onLog!(a); setLoggedId(a.id); }
              }}>{logged ? 'Added to the log' : 'Add to log'}</button>
            ) : null}
            {asking ? null : <button type="button" class="btn" onClick={() => (logged ? dispatch({ type: 'reset' }) : setAsking(true))}>New attempt</button>}
            {logged && props.onIdentify ? <button type="button" class="btn primary" data-testid="to-identify" onClick={props.onIdentify}>Identify the Jirachi →</button> : null}
          </div>
          {/* Saved or not saved are the two answers to "Done": once the attempt is logged the line is empty (it keeps its height, so nothing moves). */}
          <p class="small line-hold">
            {logged ? null : (
              <button type="button" class="textlink" data-testid="not-saved" title="Only if you have not saved. Goes back to the Target step with the stopwatch still running."
                onClick={() => dispatch({ type: 'reopen' })}>Haven't saved yet? Pick a later target</button>
            )}
          </p>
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
            <div class="bignum remain"><span ref={left} data-testid="remaining">{((remaining(engine, cfg, now()) ?? 0) / 1000).toFixed(3)}</span><small>s</small></div>
            <div class="mute small">elapsed <span class="mono" ref={spent} data-testid="armed-elapsed">{formatStopwatch(elapsed(engine, now()))}</span> · target play time <span data-testid="armed-target">{formatPlayTime(s.target!)}</span>{aim ? <span data-testid="armed-aim"> · {hex4(aim.seed)} · {spreadOf(aim.seed).nature}</span> : null}</div>
          </CueRunner>
          {s.armError ? <p class="notice" role="alert">Refused: {s.armError}.</p> : null}
          <NudgePanel state={s} dispatch={dispatch} plan={k} cues={cues} collapsed={flags.collapsed} canChange={flags.adjustable} />
        </>
      )}
    </div>
  );
}
