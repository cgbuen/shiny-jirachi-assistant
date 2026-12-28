import { formatPlayTime } from '../core/checksum';
import { frameFor, offsetMs, type PlanConstants } from '../core/flowplan';
import { RUN_MARGIN_MS, cueSpan, targetForPlay } from '../core/scheduler';
import { formatStopwatch } from './stopwatch';
import { variableConfig, type RunCues, type RunAction, type RunState } from '../state/run';

const secs = (ms: number) => `${(ms / 1000).toFixed(1)}s`;

/** The Arm step: the target and lead time, the Frame and Offset in a collapsed Details section, and the Arm button. */
export function ArmStep(props: { state: RunState; dispatch: (a: RunAction) => void; plan: PlanConstants; cues: RunCues; elapsedMs: number; flashes: boolean; sound: boolean }) {
  const { state: s, dispatch, plan: k } = props;
  if (s.target === null || s.id === null) return null;
  const { interval, beeps } = props.cues;
  const frame = frameFor(s.id.frame, k);
  const offset = offsetMs(s.target, k);
  const targetMs = targetForPlay(s.target, s.id.frame, k);
  const lead = targetMs - props.elapsedMs;
  const needed = cueSpan(interval, beeps) + RUN_MARGIN_MS;
  const ok = lead >= needed;
  const cfg = variableConfig(offset, k.fps, props.cues);
  // Named after what will happen: with flashing off and no sound, only the sweep bar marks the cues.
  const signals = [...(props.flashes ? ['flashes'] : []), ...(props.sound ? ['beeps'] : [])].join(' and ') || 'ticks on the sweep bar';
  return (
    <div class="stack">
      <div class="stack tight">
        <p class="mute">Target play time <span class="mono">{formatPlayTime(s.target)}</span>, final cue <span class="mono" data-testid="from-now">{lead >= 0 ? `in ${secs(lead)}` : `${secs(-lead)} ago`}</span></p>
        <p class="mute">Commit as early as you can: you set the game options while the timer runs.</p>
      </div>
      <details data-testid="arm-details">
        <summary class="mute">Details</summary>
        <p class="mute" data-testid="arm-cues">Cues: {beeps} {signals}, {interval}ms apart, the last one at the target.</p>
        <div class="row arm-numbers">
          <div><div class="mute small">Frame (submitted)</div><output class="bignum" aria-label="Frame">{frame}</output><div class="mute small">frame {s.id.frame} {k.idFrameAdjustment < 0 ? '−' : '+'} {Math.abs(k.idFrameAdjustment)}</div></div>
          <div><div class="mute small">Offset (ms)</div><output class="bignum" aria-label="Offset">{offset}</output><div class="mute small">(P {k.finalFrameAdjustment < 0 ? '−' : '+'} {Math.abs(k.finalFrameAdjustment)}) / {k.fps} + {k.extraDelayMs}</div></div>
        </div>
      </details>
      <div class="row arm-actions">
        <button type="button" class="btn primary big" disabled={!ok} onClick={() => dispatch({ type: 'arm', now: performance.now(), frame, cfg })}>Commit to target</button>
        <button type="button" class="btn big" onClick={() => dispatch({ type: 'changeTarget' })}>Pick a different target</button>
      </div>
      {!ok ? <p class="notice" role="status">{lead < 0
        ? <>Too late to commit: the cue time passed <span class="mono">{formatStopwatch(-lead)}</span> ago. Pick a later target.</>
        : <>Too close to commit: <span class="mono">{secs(needed - lead)}</span> short of the <span class="mono">{secs(needed)}</span> needed (cue span plus {RUN_MARGIN_MS / 1000}s). Pick a later target.</>}</p> : null}
      {s.armError ? <p class="notice" role="alert">Could not commit: {s.armError}.</p> : null}
    </div>
  );
}
