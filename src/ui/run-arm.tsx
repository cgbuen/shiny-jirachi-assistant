import { formatPlayTime } from '../core/checksum';
import { frameFor, offsetMs, type PlanConstants } from '../core/flowplan';
import { RUN_MARGIN_MS, cueSpan, targetForPlay } from '../core/scheduler';
import { MAX_ADJUST, variableConfig, type RunCues, type RunAction, type RunState } from '../state/run';
import { formatStopwatch } from './stopwatch';

const secs = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

/** The Arm step: the numbers for the timer, the pre-arm frame adjustment, and the Arm button. */
export function ArmStep(props: { state: RunState; dispatch: (a: RunAction) => void; plan: PlanConstants; cues: RunCues; elapsedMs: number }) {
  const { state: s, dispatch, plan: k } = props;
  if (s.target === null || s.id === null) return null;
  const { interval, beeps } = props.cues;
  const frame = frameFor(s.id.frame, k);
  const offset = offsetMs(s.target, k);
  const adjusted = (s.adjust * 1000) / k.fps;
  const targetMs = targetForPlay(s.target, s.id.frame, k) + adjusted;
  const lead = targetMs - props.elapsedMs;
  const needed = cueSpan(interval, beeps) + RUN_MARGIN_MS;
  const ok = lead >= needed;
  const cfg = variableConfig(offset, k.fps, props.cues);
  return (
    <div>
      <div class="row arm-numbers">
        <div><div class="mute small">Frame (submitted)</div><output class="bignum" aria-label="Frame">{frame}</output><div class="mute small">frame {s.id.frame} {k.idFrameAdjustment < 0 ? '−' : '+'} {Math.abs(k.idFrameAdjustment)}</div></div>
        <div><div class="mute small">Offset (ms)</div><output class="bignum" aria-label="Offset">{offset}</output><div class="mute small">(P {k.finalFrameAdjustment < 0 ? '−' : '+'} {Math.abs(k.finalFrameAdjustment)}) / {k.fps} + {k.extraDelayMs}</div></div>
        <div><div class="mute small">Timer target</div><output class="bignum" aria-label="Timer target">{formatStopwatch(targetMs, true)}</output><div class="mute small" data-testid="from-now">{lead >= 0 ? `${secs(lead)} from now` : `${secs(-lead)} ago`}</div></div>
      </div>
      <p class="mute small">Target play time {formatPlayTime(s.target)}.</p>
      <div class="row" style={{ alignItems: 'center' }}>
        <span class="mute">Adjust frame</span>
        <button type="button" class="btn" aria-label="Minus one frame" disabled={s.adjust <= -MAX_ADJUST} onClick={() => dispatch({ type: 'adjust', delta: -1 })}>−</button>
        <output class="pill" aria-label="Frames adjusted">{s.adjust > 0 ? '+' : ''}{s.adjust} frames</output>
        <button type="button" class="btn" aria-label="Plus one frame" disabled={s.adjust >= MAX_ADJUST} onClick={() => dispatch({ type: 'adjust', delta: 1 })}>+</button>
        <button type="button" class="btn" disabled={s.adjust === 0} onClick={() => dispatch({ type: 'resetAdjust' })}>Reset</button>
      </div>
      <div class="row" style={{ marginTop: 10, alignItems: 'center' }}>
        <button type="button" class="btn primary big" disabled={!ok} onClick={() => dispatch({ type: 'arm', now: performance.now(), frame, cfg })}>Arm</button>
        <span class="mute small">Cues: {beeps} flashes, {interval} ms apart, the last one at the target. Nothing arms by itself. Arm early: the Nudge happens while the timer runs.</span>
      </div>
      {!ok ? <p class="notice" role="status">Too close to arm: {secs(needed - lead)} short of the {secs(needed)} needed (cue span plus {RUN_MARGIN_MS / 1000} s). Pick a later target.</p> : null}
      {s.armError ? <p class="notice" role="alert">Could not arm: {s.armError}.</p> : null}
      <button type="button" class="btn link" onClick={() => dispatch({ type: 'changeTarget' })}>Pick a different target</button>
    </div>
  );
}
