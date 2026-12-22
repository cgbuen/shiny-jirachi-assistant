import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { MAX_FRAMES, formatPlayTime, hex4, type Clock, type Starter } from '../core/checksum';
import type { PlanConstants } from '../core/flowplan';
import { CLOCKS, STARTERS, rankOptions, summarize, visibleList, windowFor } from '../core/pathfinder';
import { rankTargets, type Technique } from '../core/planner';
import { spreadOf } from '../core/jirachi';
import { REPEAT_FRAMES, cueSpan, earliestReachable, nextRepeat, reachability, RUN_MARGIN_MS } from '../core/scheduler';
import { runCharacter, type RunCues, type RunAction, type RunState } from '../state/run';
import type { ComboRows, PlanRunner } from '../worker/plan-job';
import { InfoTip, pickable } from './controls';
import { Tip } from './tip';
import { formatStopwatch } from './stopwatch';

const comboKey = (s: Starter, c: Clock) => `${s}|${c}`;
const secs = (ms: number) => `${(ms / 1000).toFixed(1)}s`;
const natures = (seeds: readonly number[]) => seeds.map((seed) => spreadOf(seed).nature).join(', ');
const NATURES_TIP = 'The nature of the Jirachi each shiny seed gives, in the same order as the seeds.';

/** A first cue further away than this is called out: a normal run is a window of play time (up to about 15 minutes) plus a little. */
const FAR_CUE_MS = 30 * 60 * 1000;

/** The Target step: a coverage-ranked list for the current starter and clock, or alternatives when there is no good path. */
export function TargetStep(props: {
  state: RunState; dispatch: (a: RunAction) => void; runner: PlanRunner; technique: Technique; plan: PlanConstants; cues: RunCues; elapsedMs: number;
}) {
  const { state: s, dispatch, technique: t, plan: k } = props;
  const id = s.id!;
  // Starter and clock are set per combination below, so they are not part of this base (or its identity).
  const character = useMemo(() => ({ ...runCharacter(s), starter: 'Torchic' as Starter, clock: 'XX:00' as Clock }), [s.plan.name, s.plan.gender, s.id?.tid, s.id?.sid]);
  const { interval, beeps } = props.cues;
  const span = cueSpan(interval, beeps);
  const win = useMemo(() => windowFor(t), [t]);
  const identity = JSON.stringify([character, t, win.lo, win.hi]);

  // Scores per starter and clock, kept while the character and technique stay the same.
  const [scores, setScores] = useState<{ identity: string; rows: Record<string, ComboRows['rows']> }>({ identity, rows: {} });
  const rows = scores.identity === identity ? scores.rows : {};
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const job = useRef<{ cancel(): void } | null>(null);

  const prefKey = comboKey(s.plan.starter, s.plan.clock);
  const nb = earliestReachable(id.frame, props.elapsedMs, interval, beeps, k) ?? MAX_FRAMES + 1;
  const prefRows = rows[prefKey];
  const pref = prefRows ? summarize(s.plan.starter, s.plan.clock, prefRows, t, nb) : null;
  const needAll = pref !== null && !pref.meetsMinimum;

  const missing = STARTERS.flatMap((st) => CLOCKS.map((c) => ({ starter: st, clock: c })))
    .filter((x) => (needAll || comboKey(x.starter, x.clock) === prefKey) && rows[comboKey(x.starter, x.clock)] === undefined);
  const missingKey = missing.map((x) => comboKey(x.starter, x.clock)).join(',');

  useEffect(() => {
    if (missing.length === 0) return;
    setError(null);
    setProgress({ done: 0, total: 1 });
    const running = props.runner({ character, combos: missing, lo: win.lo, hi: win.hi }, (p) => setProgress(p));
    job.current = running;
    running.done.then(
      (result) => {
        job.current = null;
        if (result === null) return;
        setProgress(null);
        setScores((prev) => {
          const base = prev.identity === identity ? prev.rows : {};
          const next = { ...base };
          for (const r of result) next[comboKey(r.starter, r.clock)] = r.rows;
          return { identity, rows: next };
        });
      },
      (e: unknown) => { job.current = null; setProgress(null); setError(e instanceof Error ? e.message : String(e)); },
    );
    return () => { job.current?.cancel(); job.current = null; };
  }, [identity, missingKey]);

  // The list for the current starter and clock.
  const ranked = useMemo(() => (prefRows ? rankTargets(prefRows, pref?.meetsMinimum ? t.minCoverage : 1) : []), [prefRows, pref?.meetsMinimum, t.minCoverage]);
  const list = visibleList(ranked, nb);
  const [picked, setPicked] = useState<number | null>(null);
  const firstReachable = list.find((e) => e.reachable)?.row.frames ?? null;
  const selected = picked ?? firstReachable;
  useEffect(() => { setPicked(null); }, [prefKey]);

  const reach = selected === null ? null : reachability(selected, id.frame, props.elapsedMs, interval, beeps, k);
  const next = selected === null ? null : nextRepeat(selected);
  // A first cue far beyond a normal run usually means the TID frame is wrong (for instance later than the timer).
  const firstLead = firstReachable === null ? null : reachability(firstReachable, id.frame, props.elapsedMs, interval, beeps, k).leadMs;
  const farCue = firstLead !== null && firstLead > FAR_CUE_MS;

  const alternatives = needAll && STARTERS.every((st) => CLOCKS.every((c) => rows[comboKey(st, c)] !== undefined))
    ? rankOptions(STARTERS.flatMap((st) => CLOCKS.map((c) => summarize(st, c, rows[comboKey(st, c)]!, t, nb))))
    : null;

  return (
    <div class="stack">
      <p class="mute">Elapsed <span class="mono" data-testid="elapsed-target">{formatStopwatch(props.elapsedMs)}</span>. Targets closer than the cue span plus {RUN_MARGIN_MS / 1000}s ahead are greyed. Play times here are the save's clock (the {t.windowMinutes[0]}–{t.windowMinutes[1]}min window is for it), not time since power-on.</p>
      {farCue ? (
        <p class="notice" role="status" data-testid="far-cue">
          The first cue is {formatStopwatch(firstLead)} away, far longer than a normal run. The TID frame may be wrong: frame {id.frame} is {formatStopwatch((id.frame / k.fps) * 1000)} after power-on and the timer reads {formatStopwatch(props.elapsedMs)}. Use "change" on the TID step to check it.
        </p>
      ) : null}
      {error ? <p class="notice" role="alert">Planning failed: {error}</p> : null}
      {progress ? <progress max={progress.total} value={progress.done} aria-label="Planning progress" /> : null}

      {pref ? (
        <div class={`card path ${pref.meetsMinimum ? 'good' : 'bad'}`} data-testid="path-banner">
          <b>Paths for {s.plan.starter} · {s.plan.clock}</b>
          {pref.meetsMinimum
            ? <><span class="tag ok">good paths</span>
            <span class="mute small">best reachable target covers {pref.coverage} of 8 encounter outcomes. Window {t.windowMinutes[0]}–{t.windowMinutes[1]}min.</span></>
            : <><span class="tag warn">no good path</span>
            <span class="mute small">no reachable target reaches the minimum encounter coverage of {t.minCoverage} of 8 in {t.windowMinutes[0]}–{t.windowMinutes[1]}min. Name and gender are fixed, so only starter and clock are offered:</span></>}
        </div>
      ) : null}

      {needAll && alternatives === null && !error ? <p class="mute">Scoring the other starter and clock combinations…</p> : null}
      {alternatives ? (
        <div class="table-wrap alt-wrap" tabIndex={0} aria-label="Starter and clock options">
          <table class="fit-cols" data-testid="alternatives">
            <thead><tr><th class="m">Best play time</th><th class="m c">Shiny seeds</th><th class="c">Natures<InfoTip text={NATURES_TIP} /></th><th class="m c">Best coverage<InfoTip text="How many of the 8 encounter outcomes (the Zigzagoon, Wurmple and Wingull combinations you might meet) have a shiny nudge at the best play time for this starter and clock." /></th><th>Starter</th><th>Clock</th><th class="grow">Note</th><th /></tr></thead>
            <tbody>
              {alternatives.map((o) => ({ o, current: o.starter === s.plan.starter && o.clock === s.plan.clock }))
                .filter(({ o, current }) => o.coverage > 0 || current) // a combination with no nudge at all is no option
                .map(({ o, current }) => {
                return (
                <tr key={comboKey(o.starter, o.clock)} class={current ? 'sel' : ''} aria-current={current ? 'true' : undefined}>
                  <td class="m">{o.best ? formatPlayTime(o.best.frames) : '-'}</td>
                  <td class="m c">{o.best ? o.best.seeds.map(hex4).join(', ') : '-'}</td>
                  <td class="c">{o.best ? natures(o.best.seeds) : '-'}</td>
                  <td class="m c">{o.coverage} / 8</td>
                  <td>{o.starter}</td><td>{o.clock}</td>
                  <td class="grow">{o.meetsMinimum ? '' : 'below minimum encounter coverage'}</td>
                  <td>{current ? <span class="btn link spacer" aria-hidden="true">Use</span> : <button type="button" class="btn link" onClick={() => dispatch({ type: 'plan', patch: { starter: o.starter, clock: o.clock } })}>Use</button>}</td>
                </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}
      {alternatives ? <p class="mute small">The highlighted row is your current choice, and the list below is for it. Using another row updates the Plan (the rival's starter follows).</p> : null}

      {prefRows ? (
        list.length === 0 ? <p class="notice" role="status">No reachable play time has a nudge for this starter and clock in the window.</p> : (
          <div class="table-wrap" tabIndex={0} aria-label="Targets">
            <table class="fit-cols" data-testid="targets">
              <thead><tr><th>Play time</th><th class="m c">Shiny seeds<InfoTip text="The distinct shiny seeds the nudges land on across the 8 encounter outcomes at that play time." /></th><th class="c">Natures<InfoTip text={NATURES_TIP} /></th><th class="m c">Coverage<InfoTip text="How many of the 8 encounter outcomes (the Zigzagoon, Wurmple and Wingull combinations you might meet) have a shiny nudge at this play time. Higher means more of them end in a shiny." /></th><th class="m">Time until cue<InfoTip text="How long from the stopwatch now until the final cue for this play time. It includes the ID frame and your bias settings, so it is not the play time." /></th><th class="grow" aria-hidden="true" /></tr></thead>
              <tbody>
                {list.map(({ row, reachable }) => {
                  const r = reachability(row.frames, id.frame, props.elapsedMs, interval, beeps, k);
                  return (
                    <tr key={row.frames} class={[reachable ? '' : 'grey', selected === row.frames ? 'sel' : ''].join(' ').trim()}
                      {...pickable(() => setPicked(row.frames))} aria-selected={selected === row.frames}>
                      <td class="m">{formatPlayTime(row.frames)}</td><td class="m c">{row.seeds.map(hex4).join(', ')}</td><td class="c">{natures(row.seeds)}</td><td class="m c">{row.coverage} / 8</td>
                      <td class="m">{secs(r.leadMs)}{reachable ? null : <> <Tip text={`Too close: needs ${secs(r.neededMs)} (span ${secs(span)} + ${secs(RUN_MARGIN_MS)})`}><span class="tag bad">too close</span></Tip></>}</td><td class="grow" aria-hidden="true" />
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )
      ) : null}

      {selected !== null ? (
        <div class="row table-actions" data-testid="target-actions">
          <span class="mute small" data-testid="selected-target">Selected <span class="mono">{formatPlayTime(selected)}</span></span>
          <button type="button" class="btn" disabled={next === null} onClick={() => next !== null && setPicked(next)}>Next target (+{REPEAT_FRAMES} frames)</button>
          <button type="button" class="btn primary" disabled={!reach?.ok} onClick={() => dispatch({ type: 'pickTarget', frames: selected })}>Use this target</button>
          {reach && !reach.ok ? <span class="mute small">Too close: {secs(reach.shortByMs)} short of the {secs(reach.neededMs)} needed.</span> : null}
        </div>
      ) : null}
    </div>
  );
}
