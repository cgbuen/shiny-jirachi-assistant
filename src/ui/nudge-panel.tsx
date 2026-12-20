import { useMemo } from 'preact/hooks';
import { formatPlayTime } from '../core/checksum';
import { describeKey, nudgeItems, outcomeFor } from '../core/nudge';
import { bestNudgeAt, nearestNudgeTime, type Technique } from '../core/planner';
import type { PlanConstants } from '../core/flowplan';
import { earliestReachable, targetForPlay } from '../core/scheduler';
import { runCharacter, type RunAction, type RunCues, type RunState } from '../state/run';
import { Check } from './controls';
import { formatStopwatch } from './stopwatch';

/** How far from the planned play time the re-aim looks, in frames (keeps the page responsive). */
const REAIM_RADIUS = 20_000;
const secs = (ms: number) => `${(ms / 1000).toFixed(0)} s`;

/**
 * The Nudge panel (SPEC 5.4a): tick the species you met, set the listed options in the game, or re-aim at a
 * nearby play time when this one has no nudge for what you met. One line while the cue span is running.
 */
export function NudgePanel(props: {
  state: RunState; dispatch: (a: RunAction) => void; technique: Technique; plan: PlanConstants; cues: RunCues; collapsed: boolean; canChange: boolean;
}) {
  const { state: s, dispatch, technique: t, plan: k } = props;
  const engine = s.engine!;
  const id = s.id!;
  const P = s.target! + engine.adjusted;
  const outcome = outcomeFor(s.seen);
  const character = useMemo(() => runCharacter(s), [s.plan, s.id]);
  const nudge = useMemo(() => bestNudgeAt(character, outcome, t, P), [character, outcome, t, P]);
  const items = nudge ? nudgeItems(t.baseline, nudge.variant) : [];
  // Nearest play time with a nudge, only when this one has none. Recomputed when a re-aim is refused (the clock moved).
  const near = useMemo(() => {
    if (nudge !== null || s.startedAt === null) return null;
    const notBefore = earliestReachable(id.frame, performance.now() - s.startedAt, props.cues.interval, props.cues.beeps, k);
    return notBefore === null ? null : nearestNudgeTime(character, outcome, t, P, notBefore, t.nudgeLimit, REAIM_RADIUS);
  }, [nudge, character, outcome, t, P, s.armError]);
  const allDone = items.every((i) => s.doneItems.includes(i.key));
  const stale = s.doneItems.filter((key) => !items.some((i) => i.key === key));

  if (props.collapsed) {
    return (
      <p class={`pill nudge-line ${nudge && allDone && stale.length === 0 ? '' : 'warn'}`} data-testid="nudge-line">
        {nudge === null ? 'Nudge: none for what you met' : items.length === 0 ? 'Nudge: no changes needed'
          : `Nudge: ${items.map((i) => `${i.option} ${i.from} → ${i.to}`).join(', ')} · ${allDone ? 'set ✓' : 'NOT SET'}`}
      </p>
    );
  }

  const elapsed = s.startedAt === null ? 0 : performance.now() - s.startedAt;
  return (
    <div class={`card nudge ${nudge === null ? 'bad' : ''}`} data-testid="nudge-panel">
      <h3 style={{ marginTop: 0 }}>Nudge <span class="mute small">enter the wild encounters you actually met, after the rival battle</span></h3>
      <div class="row" style={{ marginBottom: 8 }}>
        <Check label="Zigzagoon" checked={s.seen.zigzagoon} onChange={(v) => dispatch({ type: 'seen', patch: { zigzagoon: v } })} />
        <Check label="Wurmple" checked={s.seen.wurmple} onChange={(v) => dispatch({ type: 'seen', patch: { wurmple: v } })} />
        <Check label="Wingull" checked={s.seen.wingull} onChange={(v) => dispatch({ type: 'seen', patch: { wingull: v } })} />
        <span class="mute small">Poochyena and the rival's starter are always seen, so they are not listed.</span>
      </div>

      {nudge ? (
        <>
          <span class="tag ok" data-testid="nudge-status">nudge exists at {formatPlayTime(P)} · {nudge.count} {nudge.count === 1 ? 'change' : 'changes'}</span>
          {items.length === 0 ? <p>No option changes needed: the baseline already lands on a shiny seed.</p> : (
            <table>
              <thead><tr><th>Set in the game's options</th><th class="m">From</th><th class="m">To</th><th>Done</th></tr></thead>
              <tbody>
                {items.map((i) => (
                  <tr key={i.key}>
                    <td>{i.option}</td><td class="m">{i.from}</td><td class="m">{i.to}</td>
                    <td><input type="checkbox" aria-label={`${i.option} set in the game`} checked={s.doneItems.includes(i.key)} onChange={(e) => dispatch({ type: 'markDone', key: i.key, done: e.currentTarget.checked })} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p class="mute small" style={{ marginBottom: 0 }}>Everything else stays at the baseline: {t.baseline.textSpeed} · scene {t.baseline.battleScene} · {t.baseline.battleStyle} · {t.baseline.sound} · {t.baseline.buttonMode}. If you meet another species later, this list changes.</p>
        </>
      ) : (
        <>
          <span class="tag warn" data-testid="nudge-status">no nudge at {formatPlayTime(P)} for these encounters</span>
          {near ? (
            <>
              <table>
                <thead><tr><th>Nearest play time that works</th><th class="m">Shift</th><th>Option changes</th><th class="m">Timer target</th><th class="m">From now</th></tr></thead>
                <tbody>
                  <tr class="sel" data-testid="reaim-row">
                    <td class="m">{formatPlayTime(near.frames)}</td>
                    <td class="m">{near.frames - P > 0 ? '+' : ''}{near.frames - P} frames</td>
                    <td>{near.changes.length === 0 ? 'none' : near.changes.join(', ')}</td>
                    <td class="m">{formatStopwatch(targetForPlay(near.frames, id.frame, k), true)}</td>
                    <td class="m">{secs(targetForPlay(near.frames, id.frame, k) - elapsed)}</td>
                  </tr>
                </tbody>
              </table>
              <div class="row" style={{ marginTop: 10, alignItems: 'center' }}>
                <button type="button" class="btn primary" disabled={!props.canChange} onClick={() => dispatch({ type: 'reaim', frames: near.frames, now: performance.now(), k, cues: props.cues })}>
                  Re-submit for {formatPlayTime(near.frames)}
                </button>
                <span class="mute small">Only offered if it is at least the cue span plus 3 s ahead. Undo goes back.</span>
              </div>
            </>
          ) : <p class="mute" data-testid="no-reaim">No later play time near this one has a nudge for these encounters that you can still reach.</p>}
        </>
      )}

      {stale.length > 0 ? (
        <p class="notice" role="alert" data-testid="stale-warning">
          You already marked {stale.map(describeKey).join(', ')} as set, but this list no longer asks for it. Set {stale.length === 1 ? 'it' : 'them'} back to the baseline in the game.
        </p>
      ) : null}
    </div>
  );
}
