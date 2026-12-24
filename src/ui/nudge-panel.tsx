import { useMemo } from 'preact/hooks';
import { formatPlayTime } from '../core/checksum';
import { nudgeRows, outcomeFor } from '../core/nudge';
import { bestNudgeAt, nearestNudgeTime } from '../core/planner';
import type { PlanConstants } from '../core/flowplan';
import { earliestReachable, targetForPlay } from '../core/scheduler';
import { runCharacter, type RunAction, type RunCues, type RunState } from '../state/run';
import { Check } from './controls';
import { plural } from './plural';

/** How far from the planned play time the re-aim looks, in frames (keeps the page responsive). */
const REAIM_RADIUS = 20_000;
const secs = (ms: number) => `${(ms / 1000).toFixed(0)}s`;

/**
 * The Nudge panel (SPEC 5.4a): tick the species you met, set the listed options in the game, or re-aim at a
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
  const want = s.want ?? undefined;
  const nudge = useMemo(() => bestNudgeAt(character, outcome, P, want), [character, outcome, P, want]);
  const rows = nudge ? nudgeRows(nudge.variant) : [];
  // Nearest play time with a nudge, only when this one has none. Recomputed when a re-aim is refused (the clock moved).
  const near = useMemo(() => {
    if (nudge !== null || s.startedAt === null) return null;
    const notBefore = earliestReachable(id.frame, performance.now() - s.startedAt, props.cues.interval, props.cues.beeps, k);
    return notBefore === null ? null : nearestNudgeTime(character, outcome, P, notBefore, REAIM_RADIUS, want);
  }, [nudge, character, outcome, P, want, s.armError]);

  if (props.collapsed) {
    return (
      <p class={`pill nudge-line ${nudge ? '' : 'warn'}`} data-testid="nudge-line">
        {nudge === null ? 'Game options: none for what you met' : `Game options: ${rows.map((r) => r.value).join(' · ')}`}
      </p>
    );
  }

  const elapsed = s.startedAt === null ? 0 : performance.now() - s.startedAt;
  return (
    <div class={`card nudge ${nudge === null ? 'bad' : ''}`} data-testid="nudge-panel">
      <h3>Game Options</h3>
      <p class="mute">Back at the lab, check off the Pokemon you met:</p>
      <div class="row seen-row">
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
          <p class="mute">Set these options in the game before you save. At the save prompt choose yes, then yes again at the overwrite prompt on the final cue.</p>
          <p class="mute small">The list changes when you tick another species, so check it again if you meet one later. The Identify tab works from the species you tick here and these options, so tick everything you met and set the options as shown.</p>
        </>
      ) : (
        <>
          {near ? (
            <>
              <table>
                <thead><tr><th>Nearest play time that works</th><th>Shift</th><th>Options to set</th><th>Time until cue</th></tr></thead>
                <tbody>
                  <tr class="sel" data-testid="reaim-row">
                    <td class="m">{formatPlayTime(near.frames)}</td>
                    <td class="m">{near.frames - P > 0 ? '+' : ''}{near.frames - P} {plural(near.frames - P, 'frame')}</td>
                    <td class="m">{nudgeRows(near.variant).map((r) => r.value).join(' · ')}</td>
                    <td class="m">{secs(targetForPlay(near.frames, id.frame, k) - elapsed)}</td>
                  </tr>
                </tbody>
              </table>
              <div class="row center">
                <button type="button" class="btn primary" disabled={!props.canChange} onClick={() => dispatch({ type: 'reaim', frames: near.frames, now: performance.now(), k, cues: props.cues })}>
                  Re-submit for {formatPlayTime(near.frames)}
                </button>
                <span class="mute small">Only offered if it is at least the cue span plus 3s ahead.</span>
              </div>
            </>
          ) : <p class="mute" data-testid="no-reaim">No later play time near this one reaches a shiny for these encounters in time.</p>}
        </>
      )}
      {prev ? (
        <div class="row center" data-testid="undo-row">
          <button type="button" class="btn" disabled={!props.canChange} onClick={() => dispatch({ type: 'undo', now: performance.now(), k, cues: props.cues })}>Undo</button>
          <span class="mute small">The aim was moved from <span class="mono">{formatPlayTime(prev.target)}</span>.</span>
        </div>
      ) : null}
    </div>
  );
}
