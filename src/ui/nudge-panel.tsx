import { useMemo } from 'preact/hooks';
import { formatPlayTime } from '../core/checksum';
import { nudgeRows, outcomeFor } from '../core/nudge';
import { bestNudgeAt, nearestNudgeTime } from '../core/planner';
import type { PlanConstants } from '../core/flowplan';
import { earliestReachable } from '../core/scheduler';
import { runCharacter, type RunAction, type RunCues, type RunState } from '../state/run';
import { RIVAL_STARTER } from '../core/pathfinder';
import { aimWant } from '../state/run-aim';
import { Check } from './controls';
import { plural } from './plural';

/** How far from the planned play time the re-aim looks, in frames (keeps the page responsive). */
const REAIM_RADIUS = 20_000;

/**
 * The Nudge panel (SPEC 5.4a): tick the species you met, set the listed options in the game, or move the target to a
 * nearby play time when this one has no nudge for what you met. One line while the cue span is running.
 */
export function NudgePanel(props: {
  state: RunState; dispatch: (a: RunAction) => void; plan: PlanConstants; cues: RunCues; collapsed: boolean; canChange: boolean;
}) {
  const { state: s, dispatch, plan: k } = props;
  const id = s.id!;
  const P = s.target!;
  const prev = s.history[s.history.length - 1];
  const outcome = outcomeFor(s.seen);
  const character = useMemo(() => runCharacter(s), [s.plan, s.id]);
  const want = aimWant(s);
  const nudge = useMemo(() => bestNudgeAt(character, outcome, P, want), [character, outcome, P, want]);
  const rows = nudge ? nudgeRows(nudge.variant) : [];
  // Nothing ticked can simply mean nothing met yet, so having no options then is not shown as a problem.
  const anySeen = s.seen.zigzagoon || s.seen.wurmple || s.seen.wingull;
  const problem = nudge === null && anySeen;
  // Nearest play time with a nudge, only when this one has none. Recomputed when a re-aim is refused (the clock moved).
  const near = useMemo(() => {
    if (nudge !== null || s.startedAt === null) return null;
    const notBefore = earliestReachable(id.frame, performance.now() - s.startedAt, props.cues.interval, props.cues.beeps, k);
    return notBefore === null ? null : nearestNudgeTime(character, outcome, P, notBefore, REAIM_RADIUS, want);
  }, [nudge, character, outcome, P, want, s.armError]);

  if (props.collapsed) {
    return (
      <p class={`pill nudge-line ${nudge ? '' : 'warn'}`} data-testid="nudge-line">
        {nudge === null ? (anySeen ? 'Game options: none for what you met' : 'Game options: none if you met no others') : `Game options: ${rows.map((r) => r.value).join(' · ')}`}
      </p>
    );
  }

  const move = near ? `${Math.abs(near.frames - P)} ${plural(Math.abs(near.frames - P), 'frame')} ${near.frames > P ? 'later' : 'earlier'}, to ${formatPlayTime(near.frames)}` : '';
  const options = near ? nudgeRows(near.variant).map((r) => r.value).join(' · ') : '';
  return (
    <div class={`card nudge ${problem ? 'bad' : ''}`} data-testid="nudge-panel">
      <h3>Game Options</h3>
      <p class="mute">Check off Pokemon you encounter during the run (the first 3 are already counted by required battles):</p>
      <div class="seen-grid" data-testid="seen">
        {[s.plan.starter, RIVAL_STARTER[s.plan.starter], 'Poochyena'].map((name) => <Check key={name} label={name} checked disabled onChange={() => {}} />)}
        <Check label="Zigzagoon" checked={s.seen.zigzagoon} onChange={(v) => dispatch({ type: 'seen', patch: { zigzagoon: v } })} />
        <Check label="Wurmple" checked={s.seen.wurmple} onChange={(v) => dispatch({ type: 'seen', patch: { wurmple: v } })} />
        <Check label="Wingull" checked={s.seen.wingull} onChange={(v) => dispatch({ type: 'seen', patch: { wingull: v } })} />
      </div>

      {nudge ? (
        <>
          <div class="table-wrap compact" tabIndex={0} role="region" aria-label="Game options to set">
            <table class="nudge-table">
              <thead><tr><th>Game option</th><th>Set to</th></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.option}><td>{r.option}</td><td class="m">{r.value}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
          <p class="mute">The options above change as you check off Pokemon, and the Identify tab uses them after this run. Back at the lab, set the final game options before you save. Save twice, and on the second save choose yes at the overwrite prompt on the final cue.</p>
        </>
      ) : anySeen ? (
        <>
          <p><strong>This play time won't work with the Pokemon you met.</strong></p>
          {near
            ? <p data-testid="reaim-row">Move your target {move}, then set: <span class="mono reaim-options">{options}</span></p>
            : <p class="mute" data-testid="no-reaim">No later play time near this one reaches a shiny for these encounters in time.</p>}
        </>
      ) : (
        <>
          <p>No options to set yet. Check off Pokemon as you meet them and this will update.</p>
          {near
            ? <p class="mute" data-testid="reaim-row">Back at the lab without meeting any of these three? Move your target {move}, and set: <span class="mono reaim-options">{options}</span></p>
            : <p class="mute" data-testid="no-reaim">If you meet none of these three, no later play time near this one reaches a shiny in time.</p>}
        </>
      )}
      {near || prev ? (
        <div class="row center reaim-row" {...(prev ? { 'data-testid': 'undo-row' } : {})}>
          {near ? (
            <button type="button" class={`btn ${problem ? 'primary' : ''}`} disabled={!props.canChange} onClick={() => dispatch({ type: 'reaim', frames: near.frames, now: performance.now(), k, cues: props.cues })}>
              {problem ? `Move target to ${formatPlayTime(near.frames)}` : 'Move target'}
            </button>
          ) : null}
          {prev ? (
            <>
              <button type="button" class="btn" disabled={!props.canChange} onClick={() => dispatch({ type: 'undo', now: performance.now(), k, cues: props.cues })}>Undo</button>
              <span class="mute small reaim-note">The aim was moved from <span class="mono">{formatPlayTime(prev.target)}</span>.</span>
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
