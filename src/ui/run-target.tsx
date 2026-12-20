import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { MAX_FRAMES, formatPlayTime, hex4, type Clock, type Starter } from '../core/checksum';
import type { PlanConstants } from '../core/flowplan';
import { CLOCKS, STARTERS, rankOptions, summarize, visibleList, windowFor } from '../core/pathfinder';
import { OUTCOMES, bestNudgeAt, rankTargets, type Technique } from '../core/planner';
import { REPEAT_FRAMES, cueSpan, earliestReachable, nextRepeat, reachability, targetForPlay, RUN_MARGIN_MS } from '../core/scheduler';
import { runCharacter, type RunCues, type RunAction, type RunState } from '../state/run';
import type { ComboRows, PlanRunner } from '../worker/plan-job';
import { pickable } from './controls';
import { formatStopwatch } from './stopwatch';

const CLOCK_LABEL: Record<Clock, string> = { 'XX:00': 'XX:00 (no change)', 'XX:01-59': 'XX:01-59 (nudge)', '00:00': '00:00' };
const comboKey = (s: Starter, c: Clock) => `${s}|${c}`;
const secs = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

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
    const running = props.runner({ character, technique: t, combos: missing, lo: win.lo, hi: win.hi }, (p) => setProgress(p));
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

  const nudges = useMemo(
    () => (selected === null ? null : OUTCOMES.map((o) => bestNudgeAt({ ...character, starter: s.plan.starter, clock: s.plan.clock }, o, t, selected))),
    [selected, character, s.plan.starter, s.plan.clock, t],
  );
  const reach = selected === null ? null : reachability(selected, id.frame, props.elapsedMs, interval, beeps, k);
  const coverage = nudges ? nudges.filter((n) => n !== null).length : 0;
  const worst = nudges ? Math.max(0, ...nudges.map((n) => n?.count ?? 0)) : 0;
  const next = selected === null ? null : nextRepeat(selected);

  const alternatives = needAll && STARTERS.every((st) => CLOCKS.every((c) => rows[comboKey(st, c)] !== undefined))
    ? rankOptions(STARTERS.flatMap((st) => CLOCKS.filter((c) => st !== s.plan.starter || c !== s.plan.clock).map((c) => summarize(st, c, rows[comboKey(st, c)]!, t, nb))))
    : null;

  return (
    <div class="stack">
      <p class="mute">Elapsed <span class="mono" data-testid="elapsed-target">{formatStopwatch(props.elapsedMs)}</span>. Targets closer than the cue span plus {RUN_MARGIN_MS / 1000}s ahead are greyed.</p>
      {error ? <p class="notice" role="alert">Planning failed: {error}</p> : null}
      {progress ? <progress max={progress.total} value={progress.done} aria-label="Planning progress" /> : null}

      {pref ? (
        <div class={`card path ${pref.meetsMinimum ? 'good' : 'bad'}`} data-testid="path-banner">
          <b>Path for {s.plan.starter} · {s.plan.clock}</b>
          {pref.meetsMinimum
            ? <><span class="tag ok">good path</span>
            <span class="mute small">best reachable target covers {pref.coverage} of 8 encounter outcomes, worst case {pref.worst} option {pref.worst === 1 ? 'change' : 'changes'}. Window {t.windowMinutes[0]}–{t.windowMinutes[1]} min.</span></>
            : <><span class="tag warn">no good path</span>
            <span class="mute small">no reachable target reaches the minimum coverage of {t.minCoverage} of 8 in {t.windowMinutes[0]}–{t.windowMinutes[1]} min. Name and gender are fixed, so only starter and clock are offered:</span></>}
        </div>
      ) : null}

      {needAll && alternatives === null && !error ? <p class="mute">Scoring the other starter and clock combinations…</p> : null}
      {alternatives ? (
        <div class="table-wrap alt-wrap" tabIndex={0} aria-label="Alternatives">
          <table data-testid="alternatives">
            <thead><tr><th>Starter</th><th>Clock</th><th class="m">Best coverage</th><th class="m">Worst</th><th class="m">Best target</th><th>Note</th><th /></tr></thead>
            <tbody>
              {alternatives.map((o) => (
                <tr key={comboKey(o.starter, o.clock)}>
                  <td>{o.starter}</td><td>{CLOCK_LABEL[o.clock]}</td>
                  <td class="m">{o.coverage} / 8</td><td class="m">{o.coverage === 0 ? '-' : o.worst}</td>
                  <td class="m">{o.best ? formatPlayTime(o.best.frames) : '-'}</td>
                  <td>{[o.hardClock ? 'hard to set exactly' : '', o.meetsMinimum ? '' : 'below minimum coverage', o.starter === 'Torchic' ? 'mash A' : ''].filter(Boolean).join(', ')}</td>
                  <td><button type="button" class="btn link" onClick={() => dispatch({ type: 'plan', patch: { starter: o.starter, clock: o.clock } })}>Use</button></td>
                </tr>
              ))}
            </tbody>
          </table>
          <p class="mute small">Using an alternative updates the Plan (the rival's starter follows). Your preference was {s.plan.starter} · {CLOCK_LABEL[s.plan.clock]}. The list below is for the current choice.</p>
        </div>
      ) : null}

      {prefRows ? (
        list.length === 0 ? <p class="notice" role="status">No reachable play time has a nudge for this starter and clock in the window.</p> : (
          <div class="table-wrap" tabIndex={0} aria-label="Targets">
            <table data-testid="targets">
              <thead><tr><th>Play time</th><th class="m" title="The distinct shiny seeds the nudges land on across the 8 encounter outcomes at that play time.">Shiny seeds reached</th><th class="m">Coverage</th><th class="m">Worst</th><th class="m">Timer target</th><th class="m">From now</th><th>Status</th></tr></thead>
              <tbody>
                {list.map(({ row, reachable }) => {
                  const target = targetForPlay(row.frames, id.frame, k);
                  const r = reachability(row.frames, id.frame, props.elapsedMs, interval, beeps, k);
                  return (
                    <tr key={row.frames} class={[reachable ? '' : 'grey', selected === row.frames ? 'sel' : ''].join(' ').trim()}
                      {...pickable(() => setPicked(row.frames))} aria-selected={selected === row.frames}>
                      <td class="m">{formatPlayTime(row.frames)}</td><td class="m">{row.seeds.map(hex4).join(', ')}</td><td class="m">{row.coverage} / 8</td><td class="m">{row.worst}</td>
                      <td class="m">{formatStopwatch(target)}</td><td class="m">{secs(r.leadMs)}</td>
                      <td>{reachable ? <span class="tag ok">reachable</span> : <><span class="tag bad">too close</span> needs {secs(r.neededMs)} (span {secs(span)} + {secs(RUN_MARGIN_MS)})</>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )
      ) : null}

      {selected !== null && nudges ? (
        <div class="card" data-testid="detail">
          <h3>Selected {formatPlayTime(selected)}: what you would set for each outcome
            <span class="mute small"> · covers {coverage} of 8, worst {worst}</span></h3>
          <p class="mute small">Baseline: {t.baseline.textSpeed} · {t.baseline.battleScene} · {t.baseline.battleStyle} · {t.baseline.sound} · {t.baseline.buttonMode} · frame {t.baseline.frameType}</p>
          <table>
            <thead><tr><th>Encounters seen</th><th>Option changes from baseline</th></tr></thead>
            <tbody>
              {OUTCOMES.map((o, i) => {
                const n = nudges[i];
                return <tr key={o.label} class={n ? '' : 'grey'}><td>{o.label}</td><td>{n === null || n === undefined ? 'no nudge' : n.changes.length === 0 ? 'none' : n.changes.join(', ')}</td></tr>;
              })}
            </tbody>
          </table>
          <div class="row table-actions">
            <button type="button" class="btn" disabled={next === null} onClick={() => next !== null && setPicked(next)}>Next target (+{REPEAT_FRAMES} frames)</button>
            <button type="button" class="btn primary" disabled={!reach?.ok} onClick={() => dispatch({ type: 'pickTarget', frames: selected })}>Use this target</button>
            {reach && !reach.ok ? <span class="mute small">Too close: {secs(reach.shortByMs)} short of the {secs(reach.neededMs)} needed.</span> : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
