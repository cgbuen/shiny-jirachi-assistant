import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { MAX_FRAMES, formatPlayTime, hex4, type Clock, type Starter } from '../core/checksum';
import type { PlanConstants } from '../core/flowplan';
import { CLOCKS, STARTERS, needsAlternatives, rankOptions, spacedList, summarize, windowFor } from '../core/pathfinder';
import { DEFAULT_TECHNIQUE, type Technique } from '../core/planner';
import { RISK_NAME, faintByOutcome, pathRisk, riskLevel, withinRisk, type RiskLevel } from '../core/risk';
import { SCORE_GOOD, rankByRate, rowQualities, withQuality, type Quality } from '../core/score';
import { spreadOf } from '../core/jirachi';
import { natureNames, wantedSeeds } from '../core/desired';
import { SHINY_SEEDS } from '../core/shiny';
import { cueSpan, earliestReachable, reachability, RUN_MARGIN_MS } from '../core/scheduler';
import { runCharacter, type RunCues, type RunAction, type RunState } from '../state/run';
import type { ComboRows, PlanRunner } from '../worker/plan-job';
import { targetDropped } from './announce';
import { InfoTip, Segmented, pickable } from './controls';
import { Tip } from './tip';
import { formatStopwatch } from './stopwatch';
import { revealRow } from './scroll';
import { plural } from './plural';

const comboKey = (s: Starter, c: Clock) => `${s}|${c}`;
const secs = (ms: number) => `${(ms / 1000).toFixed(1)}s`;
const natures = (seeds: readonly number[]) => seeds.map((seed) => spreadOf(seed).nature).join(', ');
const NATURES_TIP = 'The nature of the Jirachi each shiny seed gives, in the same order as the seeds.';

const ABOUT = 'See the How it works tab.';
const RISK_TIP = `Chance this run goes wrong. Low is under 15%, Medium under 35%, High above. ${ABOUT}`;
const PICK_TIP = "Click a row, then Use it to change the Plan (the rival's starter follows). Name and gender are fixed, so only starter and clock are offered.";
const SHIFT_TIP = `How many likely wild grass encounter outcomes need a time shift (the Game Options card moves the target to a nearby play time) and how far the worst one moves it. "None needed" means this play time reaches a shiny frame for every likely outcome as it is. "no fix for 1" means no play time in the window works for one likely outcome. Outcomes under 1% likely are not counted. ${ABOUT}`;

const RISK_TAG: Record<RiskLevel, string> = { low: 'ok', medium: 'warn', high: 'high' };
const rivalName = (gender: 'Boy' | 'Girl') => (gender === 'Boy' ? 'May' : 'Brendan');

/** The Time shifts cell: how many outcomes need a time shift, the worst move in seconds, and any outcome with no way to a shiny. */
function reaimText(q: Quality): string {
  const parts: string[] = [];
  if (q.reaims > 0) parts.push(`${q.reaims} ${plural(q.reaims, 'time shift')}, up to ${secs((q.worstShift / 60) * 1000)}`);
  if (q.misses > 0) parts.push(`no fix for ${q.misses}`);
  return parts.length > 0 ? parts.join(' · ') : 'None needed';
}

/** A first cue further away than this is called out: a normal run is a window of play time (about 10 minutes by default) plus a little. */
const FAR_FRAME_MS = 30 * 60 * 1000; // a TID frame this much later than the timer reads is flagged

/** The Spacing choices: one target per this many seconds of play time (60 frames a second), or every target. Not saved. */
const SPACINGS = [{ value: '60', label: '1m', frames: 3600 }, { value: '30', label: '30s', frames: 1800 }, { value: '20', label: '20s', frames: 1200 }, { value: 'off', label: 'Off', frames: null }] as const;
const DEFAULT_SPACING = '30';
/**
 * Rows drawn before "Show all" at least. The list can hold thousands, and it redraws five times a second while the timer runs.
 * The spaced rows (and the too-close ones before them) are always all drawn: they are the ones to look at.
 */
const ROW_CAP = 50;
/**
 * A list is made for the time a little ahead: a target counts as usable in it only if it will still be usable this long from
 * now, about the time to pick a row and press Use and Arm. Without it a fresh list starts with rows at the edge that turn grey a
 * moment later. Rows still show their real state, and one inside this lead can still be picked by hand.
 */
const LIST_LEAD_MS = 10_000;

/**
 * "Update list": always drawn, invisible until something is stale, so it appearing or going away never moves the page
 * (the button is taller than a line of text). While invisible it cannot be focused and screen readers skip it.
 */
function UpdateList(props: { stale: boolean; testId: string; onClick: () => void; sep: string }) {
  return (
    <>
      <span {...(props.stale ? {} : { style: { visibility: 'hidden' }, 'aria-hidden': true })}>{props.sep}</span>
      <button type="button" class={props.stale ? 'btn link' : 'btn link spacer'} data-testid={props.testId} onClick={props.onClick}
        {...(props.stale ? {} : { tabIndex: -1, 'aria-hidden': true, disabled: true })}>Update list</button>
    </>
  );
}

/** The Target step: a score-ranked list for the current starter and clock, or alternatives when its best target does not score Great. */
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
  const wanted = wantedSeeds(s.plan.natures); // undefined: any nature
  const noNatures = s.plan.natures.length === 0;
  const identity = JSON.stringify([character, t, win.lo, win.hi, wanted ?? null]);

  // Scores per starter and clock, kept while the character and technique stay the same.
  const [scores, setScores] = useState<{ identity: string; rows: Record<string, ComboRows['rows']> }>({ identity, rows: {} });
  const rows = scores.identity === identity ? scores.rows : {};
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const job = useRef<{ cancel(): void } | null>(null);

  const prefKey = comboKey(s.plan.starter, s.plan.clock);
  const nb = earliestReachable(id.frame, props.elapsedMs + LIST_LEAD_MS, interval, beeps, k) ?? MAX_FRAMES + 1; // for making a list
  const nbNow = earliestReachable(id.frame, props.elapsedMs, interval, beeps, k) ?? MAX_FRAMES + 1; // what is usable right now
  const prefRows = rows[prefKey];
  const [spacing, setSpacing] = useState<string>(DEFAULT_SPACING);
  const spacingChoice = SPACINGS.find((x) => x.value === spacing) ?? SPACINGS[1];
  // Which view of this step: the starter and clock options, or the targets for the current choice. Not set (null) it follows
  // the result: options when the best target does not score Great, targets otherwise. Use and Keep go to the targets, Back to the options.
  // Both are tied to the TID row and the starter and clock, so changing the starter or clock (the Plan step's change) starts a fresh look at the new combination.
  const viewKey = `${identity}|${prefKey}`;
  const [viewPick, setViewPick] = useState<{ key: string; view: 'options' | 'targets' } | null>(null);
  const chosenView = viewPick !== null && viewPick.key === viewKey ? viewPick.view : null;
  const setView = (view: 'options' | 'targets', key: string = viewKey) => setViewPick({ key, view });
  const [auto, setAuto] = useState<{ key: string; view: 'options' | 'targets' } | null>(null); // the first result, kept so the view does not flip as the timer runs
  const autoView = auto !== null && auto.key === viewKey ? auto.view : null;
  // Which rows are listed, and in what order, is fixed when the list is made (opening the step, or changing the starter, clock,
  // spacing or view) so rows do not move or swap while the timer runs. Each row still turns "too close" or "too late" where it
  // stands. "Update list" makes the list again from the current time.
  // The nature wanted, as its shiny seed (null: any). Offered only when two or more natures each score Good or better alone.
  const [nature, setNature] = useState<number | null>(s.want);
  const natureFor = useRef(`${prefKey}|${identity}`); // not on the first render, which may restore the choice
  useEffect(() => {
    if (natureFor.current === `${prefKey}|${identity}`) return;
    natureFor.current = `${prefKey}|${identity}`;
    setNature(null);
  }, [prefKey, identity]);
  const allScored = STARTERS.every((st) => CLOCKS.every((c) => rows[comboKey(st, c)] !== undefined));
  const snapKey = `${identity}|${prefKey}|${spacing}|${chosenView ?? ''}|${nature ?? ''}|${prefRows ? 'scored' : ''}|${allScored ? 'all' : ''}`;
  const [snap, setSnap] = useState<{ key: string; nb: number } | null>(null);
  const listNb = snap !== null && snap.key === snapKey ? snap.nb : nb;
  useEffect(() => { if (prefRows && (snap === null || snap.key !== snapKey)) setSnap({ key: snapKey, nb }); }, [snapKey]);
  const pref = prefRows ? summarize(s.plan.starter, s.plan.clock, prefRows, listNb, s.plan.gender) : null;
  const needAll = (pref !== null && needsAlternatives(pref)) || chosenView === 'options'; // the link to the other combinations is always there, so asking for them scores them
  useEffect(() => { if (autoView === null && pref !== null) setAuto({ key: viewKey, view: needAll && !s.settled ? 'options' : 'targets' }); }, [pref !== null, viewKey]);

  const missing = STARTERS.flatMap((st) => CLOCKS.map((c) => ({ starter: st, clock: c })))
    .filter(() => !noNatures)
    .filter((x) => (needAll || comboKey(x.starter, x.clock) === prefKey) && rows[comboKey(x.starter, x.clock)] === undefined);
  const missingKey = missing.map((x) => comboKey(x.starter, x.clock)).join(',');

  useEffect(() => {
    if (missing.length === 0) return;
    setError(null);
    setProgress({ done: 0, total: 1 });
    const running = props.runner({ character, combos: missing, lo: win.lo, hi: win.hi, ...(wanted ? { want: wanted } : {}) }, (p) => setProgress(p));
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
  // The shiny seeds whose best target scores Good or better by itself (a re-aim to that seed counts), so a nature can be asked for. Only when the path is Great.
  const qualifying = useMemo(() => (prefRows && pref?.great
    ? SHINY_SEEDS.filter((_, i) => {
      const q = rowQualities(prefRows, i, listNb);
      return prefRows.some((r, j) => r.frames >= listNb && q[j]!.score >= SCORE_GOOD);
    })
    : []), [prefRows, pref?.great, listNb]);
  const natureChoices = qualifying.length >= 2 ? [...qualifying].sort((a, b) => spreadOf(a).nature.localeCompare(spreadOf(b).nature)) : [];
  const wantSeed = nature !== null && natureChoices.includes(nature) ? nature : null;
  // With a nature asked for, a row is scored for that seed alone (not any shiny seed). Rows under the minimum score are left out, unless that is all of them.
  const { ranked, overLimit } = useMemo(() => {
    if (!prefRows) return { ranked: [], overLimit: false };
    const at = wantSeed === null ? null : SHINY_SEEDS.indexOf(wantSeed);
    // With a nature asked for only the play times that reach it directly are listed (a re-aim can still make up the other outcomes).
    const bit = at === null ? 0 : 1 << at;
    const scored = withQuality(at === null ? prefRows : prefRows.filter((r) => r.masks.some((m) => (m & bit) !== 0)), at, listNb, faintByOutcome(s.plan.gender, s.plan.starter))
      .map((r) => (wantSeed === null ? r : { ...r, seeds: [wantSeed] }));
    // The limit is judged on the play times still reachable: one that has passed must not hide all the later ones.
    const kept = rankByRate(scored.filter((r) => withinRisk(r.success, t.maxRisk)));
    const over = scored.some((r) => r.frames >= listNb) && !kept.some((r) => r.frames >= listNb);
    return over || kept.length === 0 ? { ranked: rankByRate(scored), overLimit: over } : { ranked: kept, overLimit: false };
  }, [prefRows, t.maxRisk, wantSeed, listNb, s.plan.gender, s.plan.starter]);
  // Coming back with a target already picked keeps it selected, if it can still be reached.
  const [picked, setPicked] = useState<number | null>(() => (s.target !== null && reachability(s.target, id.frame, props.elapsedMs, interval, beeps, k).ok ? s.target : null));
  const list = spacedList(ranked, listNb, spacingChoice.frames);
  // The caption compares the targets that could be used when the list was made with how many of them come first.
  const reachableTotal = ranked.filter((r) => r.frames >= listNb).length;
  const reachableShown = list.filter((e) => e.spaced).length;
  const stale = list.some((e) => e.reachable && e.row.frames < nbNow); // a listed target has passed since the list was made
  const usable = (frames: number) => reachability(frames, id.frame, props.elapsedMs, interval, beeps, k).ok;
  const firstReachable = list.find((e) => e.reachable && usable(e.row.frames))?.row.frames ?? list.find((e) => usable(e.row.frames))?.row.frames ?? null; // the default pick is one with the lead to spare, else any usable row
  const selected = picked ?? firstReachable;
  // Until "Show all", the spaced rows and the too-close rows before them are drawn (but with Off every row is spaced, so then
  // only ROW_CAP), and the rest of the dimmed rows fill up to ROW_CAP. All are drawn when the selected row lies beyond.
  const [expanded, setExpanded] = useState(false);
  const [altPick, setAltPick] = useState<string | null>(null); // the highlighted row of the options table, the current choice until another is clicked
  const bestCount = spacingChoice.frames === null ? 0 : list.filter((e) => e.spaced || !e.reachable).length;
  const cap = Math.max(ROW_CAP, bestCount);
  const selectedAt = selected === null ? -1 : list.findIndex((e) => e.row.frames === selected);
  const drawAll = expanded || selectedAt >= cap;
  const drawn = drawAll ? list : list.slice(0, cap);
  const drawnReachable = drawn.filter((e) => e.reachable).length;
  const pickedFor = useRef(`${prefKey}|${spacing}`);
  useEffect(() => {
    if (pickedFor.current === `${prefKey}|${spacing}`) return;
    pickedFor.current = `${prefKey}|${spacing}`;
    setPicked(null); setExpanded(false); setAltPick(null);
  }, [prefKey, spacing]);
  // Keep the selected row in view. When the list is made or refreshed (opening the step, Update list, spacing, view, starter or clock)
  // it always may; when only the default pick moves on as rows turn grey, it does not once the player has scrolled the list by hand
  // or clicked a row. Never on the first render, and never while the box has keyboard focus (revealRow).
  const targetsBox = useRef<HTMLDivElement>(null);
  const listKey = `${snapKey}|${listNb}`;
  const lastList = useRef<string | null>(null);
  const byHand = useRef(false);
  const ours = useRef(false); // the next scroll event is ours
  useEffect(() => {
    const first = lastList.current === null;
    const refreshed = lastList.current !== listKey;
    lastList.current = listKey;
    if (first) return;
    if (!refreshed && (picked !== null || byHand.current)) return;
    if (refreshed) byHand.current = false;
    if (revealRow(targetsBox.current, 'tr[aria-selected="true"]')) ours.current = true;
  }, [listKey, selected]);
  // Caption: "N best of M" when the spacing dims some targets, "Showing N of M" when only the row limit hides some, else just the total.
  const dimmed = reachableShown < reachableTotal;
  const trimmed = drawn.length < list.length;
  const countText = dimmed ? `${reachableShown} best of ${reachableTotal} targets`
    : trimmed ? `Showing ${drawnReachable} of ${reachableTotal} targets`
    : `${reachableTotal} ${reachableTotal === 1 ? 'target' : 'targets'}`;
  const countTip = [
    trimmed ? `The list shows the first ${drawnReachable} to keep the page smooth. Choose Show all under the table to see the rest.` : '',
  ].filter(Boolean).join(' ');

  const reach = selected === null ? null : reachability(selected, id.frame, props.elapsedMs, interval, beeps, k);
  // A TID frame far later than the timer reads cannot be right (the TID is read after it appears), and the cues would be that far off.
  // This is judged on the frame itself: the first cue's distance also includes the window's play time, so it says nothing alone.
  const frameMs = (id.frame / k.fps) * 1000;
  const farCue = frameMs - props.elapsedMs > FAR_FRAME_MS;

  // Every play time in the window is already behind the stopwatch (a long wait, for instance): there is nothing to list, and the way on is to start over.
  const windowPassed = nbNow > win.hi;
  const view: 'options' | 'targets' | 'none' = windowPassed ? 'none' : chosenView ?? autoView ?? (needAll && !s.settled ? 'options' : 'targets');
  // The options are made from the same snapshot as the list, so they do not reorder or change their best time as the timer runs.
  const alternatives = allScored
    ? rankOptions(STARTERS.flatMap((st) => CLOCKS.map((c) => summarize(st, c, rows[comboKey(st, c)]!, listNb, s.plan.gender))))
    : null;
  const passed = (o: { best: { frames: number } | null }) => o.best !== null && !usable(o.best.frames); // its best target has gone since the snapshot
  const staleOptions = alternatives?.some(passed) ?? false;
  const sameWindow = t.windowMinutes[0] === DEFAULT_TECHNIQUE.windowMinutes[0] && t.windowMinutes[1] === DEFAULT_TECHNIQUE.windowMinutes[1];

  // Every combination is scored and none has a target for the desired natures.
  const noneDesired = wanted !== undefined && !noNatures && alternatives !== null && alternatives.every((o) => o.best === null);

  // The current starter and clock have no target but another combination has. The app cannot know what is already chosen in the game.
  const currentDead = !noNatures && pref !== null && pref.best === null && (alternatives?.some((o) => o.best !== null) ?? false);

  return (
    <div class="stack">
      <p class="mute">Play times here are for your game save's clock (using {sameWindow ? 'the default' : 'your'} {t.windowMinutes[0]}–{t.windowMinutes[1]}min window in Settings), not time since power-on.</p>
      {s.dropped ? <p class="notice" data-testid="target-dropped">{targetDropped(s.dropped)}</p> : null}
      {wanted && !noNatures ? <p data-testid="desired-line">Showing targets for {natureNames(wanted)} only.</p> : null}
      {noNatures ? <p class="notice" role="status">No desired natures are ticked. Tick at least one in the Plan step.</p> : null}
      {farCue ? (
        <p class="notice" role="status" data-testid="far-cue">
          The TID frame may be wrong: frame {id.frame} is <span class="mono">{formatStopwatch(frameMs)}</span> after power-on, far later than the timer reads. Use "change" on the TID step to check the TID and SID.
        </p>
      ) : null}
      {error ? <p class="notice" role="alert">Planning failed: {error}</p> : null}
      {progress ? <progress max={progress.total} value={progress.done} aria-label="Planning progress" /> : null}

      {windowPassed ? (
        <div class="notice stack" role="status" data-testid="window-passed">
          <p>The play time window ({t.windowMinutes[0]}–{t.windowMinutes[1]}min) has passed: its last cue time went by <span class="mono">{formatStopwatch(-reachability(win.hi, id.frame, props.elapsedMs, interval, beeps, k).leadMs)}</span> ago, so none of its targets can be reached.</p>
          <p>Restart the console to start over again. To plan later play times, widen the window in Settings once you have started over. A longer window means a longer wait.</p>
          <div class="row"><button type="button" class="btn primary" data-testid="window-start-over" onClick={() => dispatch({ type: 'reset' })}>Start over</button></div>
        </div>
      ) : null}

      {!windowPassed && noneDesired ? (
        <div class="notice stack" role="status" data-testid="no-desired">
          <p>No starter and clock can reach {natureNames(wanted!)} with this TID in the time left.</p>
          <p>Change the desired natures in the Plan step, or start over for a new TID.</p>
          <div class="row"><button type="button" class="btn primary" onClick={() => dispatch({ type: 'reset' })}>Start over</button></div>
        </div>
      ) : null}

      {!windowPassed && !noNatures && pref ? (
        <div class="card capped">
        <div class="path-title" data-testid="path-banner">
          <b>{s.plan.starter} · {s.plan.clock}</b>
          {pref.best === null
            ? <><span class="tag high">No target</span>
            <span class="mute small">No reachable play time reaches {wanted ? 'a desired nature' : 'a shiny'} in {t.windowMinutes[0]}–{t.windowMinutes[1]}min.</span></>
            : <><span class={`tag ${RISK_TAG[riskLevel(1 - pref.success)]}`.trim()}>{RISK_NAME[riskLevel(1 - pref.success)]} risk</span><InfoTip text={RISK_TIP} />
            <span class="mute small">Path risk {RISK_NAME[pathRisk(pref.score)]}. Faint risk {RISK_NAME[riskLevel(pref.faint)]} (against {rivalName(s.plan.gender)}'s {pref.rival}).</span></>}
          {view === 'targets'
            ? <button type="button" class="btn link banner-action" data-testid="back-to-options" onClick={() => setView('options')}>← Other starters and clocks</button>
            : <button type="button" class="btn link banner-action spacer" tabIndex={-1} aria-hidden="true" disabled>← Other starters and clocks</button> /* keeps the row the same height in both views */}
        </div>
        </div>
      ) : null}

      {!windowPassed && currentDead ? (
        <div class="notice stack" role="status" data-testid="current-dead">
          <p>{s.plan.starter} · {s.plan.clock} can't reach {wanted ? natureNames(wanted) : 'a shiny'} in the time left. Only switch if you haven't chosen these in the game yet. If you have, {wanted ? 'start over, or add more desired natures' : 'start over'}.</p>
          <div class="row"><button type="button" class="btn" onClick={() => dispatch({ type: 'reset' })}>Start over</button></div>
        </div>
      ) : null}

      {view === 'options' && needAll && alternatives === null && !error ? <p class="mute">Scoring the other starter and clock combinations…</p> : null}
      {view === 'options' && alternatives && !noneDesired && !noNatures ? (() => {
        const shown = alternatives.filter((o) => o.best !== null || (o.starter === s.plan.starter && o.clock === s.plan.clock)); // a combination with no way to a shiny seed at all is no option
        // With no target for the current choice, the best one that has a target (they are ranked) is picked to start with.
        const fallback = currentDead ? shown.find((o) => o.best !== null) : undefined;
        const chosen = shown.find((o) => comboKey(o.starter, o.clock) === (altPick ?? (fallback ? comboKey(fallback.starter, fallback.clock) : prefKey))) ?? null;
        const chosenIsCurrent = chosen !== null && chosen.starter === s.plan.starter && chosen.clock === s.plan.clock;
        return (
        <>
        <div class="row note-row list-head capped">
          <div class="list-title"><h3>Other starters and clocks<InfoTip text={PICK_TIP} /></h3></div>
          <UpdateList sep="" stale={staleOptions} testId="update-options" onClick={() => setSnap({ key: snapKey, nb })} />
        </div>
        <div class="table-wrap alt-wrap capped" tabIndex={0} aria-label="Starter and clock options">
          <table class="fit-cols" data-testid="alternatives">
            <thead><tr><th>Starter</th><th>Clock</th><th class="c">Overall risk</th><th>Best play time</th><th class="c">Shiny seeds</th><th class="c">Natures<InfoTip text={NATURES_TIP} /></th><th class="grow">Note</th></tr></thead>
            <tbody>
              {shown.map((o) => {
                const key = comboKey(o.starter, o.clock), current = key === prefKey;
                const cause = o.best !== null && riskLevel(1 - o.success) !== 'low' ? `path risk ${RISK_NAME[pathRisk(o.score)]}, faint risk ${RISK_NAME[riskLevel(o.faint)]}` : '';
                const note = [current ? 'current choice' : '', passed(o) ? 'best target has passed' : '', cause].filter(Boolean).join(' · ');
                return (
                <tr key={key} class={[chosen === o ? 'sel' : '', passed(o) ? 'dim' : ''].join(' ').trim()} aria-current={current ? 'true' : undefined}
                  {...pickable(() => setAltPick(key))} aria-selected={chosen === o}>
                  <td>{o.starter}</td><td>{o.clock}</td>
                  <td class="c">{o.best ? RISK_NAME[riskLevel(1 - o.success)] : '-'}</td>
                  <td class="m">{o.best ? formatPlayTime(o.best.frames) : '-'}</td>
                  <td class="m c">{o.best ? o.best.seeds.map(hex4).join(', ') : '-'}</td>
                  <td class="c">{o.best ? natures(o.best.seeds) : '-'}</td>
                  <td class="grow">{note}</td>
                </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div class="stack capped sticky-bar" data-testid="option-actions">
          <div class="row table-actions">
            <button type="button" class="btn primary" data-testid="use-option" disabled={chosen === null}
              onClick={() => { if (chosen === null) return; if (!chosenIsCurrent) dispatch({ type: 'plan', patch: { starter: chosen.starter, clock: chosen.clock } }); setView('targets', `${identity}|${comboKey(chosen.starter, chosen.clock)}`); }}>
              {chosen === null ? 'Use' : `${chosenIsCurrent ? 'Keep' : 'Use'} ${chosen.starter} · ${chosen.clock}`}
            </button>
          </div>
        </div>
        </>
        );
      })() : null}

      {view === 'targets' && prefRows && !noneDesired && !noNatures ? (
        list.length === 0 ? <p class="notice" role="status">No reachable play time reaches {wanted ? natureNames(wanted) : 'a shiny'} for this starter and clock in the window.</p> : (
          <div class="capped stack">
          <div class="row note-row list-head">
            <div class="list-title">
              <h3>Targets</h3>
              <span class="mute small">
                <span data-testid="target-count">{countText}</span>
                {countTip ? <InfoTip text={countTip} /> : null}
              </span>
            </div>
            <div class="row list-controls">
            <span class="update-slot">
              {stale ? <button type="button" class="btn link" data-testid="update-list" onClick={() => setSnap({ key: snapKey, nb })}>Update list</button> : null}
            </span>
            <Segmented<string> inline label="Best target per" name="target-spacing" value={spacing} onChange={setSpacing}
              tip={`The top-ranked target (see the Risk column) in each ${spacingChoice.label === 'Off' ? 'stretch' : spacingChoice.label} of play time comes first, so the list is spread across the window instead of consecutive frames of the same seconds. The rest are dimmed below it and can still be picked. A stretch with no bright row has no target in it. Off dims none.`}
              options={SPACINGS.map((x) => ({ value: x.value, label: x.label }))} />
            {natureChoices.length >= 2 ? (
              <div class="field inline">
                <label for="target-nature">Nature</label>
                <select id="target-nature" class="input" value={wantSeed === null ? '' : String(wantSeed)} onChange={(e) => setNature(e.currentTarget.value === '' ? null : Number(e.currentTarget.value))}>
                  <option value="">Any</option>
                  {natureChoices.map((sd) => <option key={sd} value={String(sd)}>{spreadOf(sd).nature}</option>)}
                </select>
              </div>
            ) : null}
            </div>
          </div>
          {overLimit ? <p class="mute small" data-testid="over-risk">No target is within your {RISK_NAME[t.maxRisk]} risk limit, so all are listed.</p> : null}
          <div class="table-wrap targets" tabIndex={0} aria-label="Targets" ref={targetsBox} onScroll={() => { if (ours.current) ours.current = false; else byHand.current = true; }}>
            <table class="spread" data-testid="targets">
              <thead><tr><th>Play time</th><th class="c">Shiny seeds</th><th class="c">Natures<InfoTip text={NATURES_TIP} /></th><th class="c">Risk</th><th>Time shifts<InfoTip text={SHIFT_TIP} /></th><th>Time until cue<InfoTip text="How long from the stopwatch now until the final cue for this play time. It includes the ID frame and your bias settings, so it is not the play time." /></th></tr></thead>
              <tbody>
                {drawn.map(({ row, spaced }) => {
                  const r = reachability(row.frames, id.frame, props.elapsedMs, interval, beeps, k);
                  const reachable = r.ok, late = r.leadMs < 0;
                  return (
                    <tr key={row.frames} class={[reachable ? '' : 'grey', reachable && !spaced ? 'dim' : '', selected === row.frames ? 'sel' : ''].join(' ').trim()}
                      {...pickable(() => setPicked(row.frames))} aria-selected={selected === row.frames}>
                      <td class="m">{formatPlayTime(row.frames)}</td><td class="m c">{row.seeds.map(hex4).join(', ')}</td><td class="c">{natures(row.seeds)}</td><td class="c">{RISK_NAME[riskLevel(1 - row.success)]}</td><td class="small">{reaimText(row)}</td>
                      <td class="m">{secs(r.leadMs)}{reachable ? null : <> <Tip text={late ? `Too late: the cue time passed ${secs(-r.leadMs)} ago` : `Too close: needs ${secs(r.neededMs)} (span ${secs(span)} + ${secs(RUN_MARGIN_MS)})`}><span class="tag bad">{late ? 'too late' : 'too close'}</span></Tip></>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          </div>
        )
      ) : null}

      {view === 'targets' && prefRows && list.length > 0 ? (
        <div class="stack capped sticky-bar" data-testid="target-actions">
          <div class="row table-actions">
            <button type="button" class="btn primary" data-testid="use-target" disabled={selected === null || !reach?.ok}
              onClick={() => selected !== null && dispatch({ type: 'pickTarget', frames: selected, ...(wantSeed !== null ? { seed: wantSeed } : {}) })}>
              {selected === null ? 'Use this target' : <>Use <span class="mono btn-time">{formatPlayTime(selected)}</span></>}
            </button>
            {selected !== null ? <span class="sr-only" data-testid="selected-target">Selected <span class="mono">{formatPlayTime(selected)}</span></span> : null}
            {drawn.length < list.length ? <button type="button" class="btn" data-testid="show-all-targets" onClick={() => setExpanded(true)}>Show all {list.length} targets</button> : null}
          </div>
          {reach && !reach.ok ? <span class="mute small">{reach.leadMs < 0 ? <>Too late: the cue time passed <span class="mono">{secs(-reach.leadMs)}</span> ago.</> : <>Too close: <span class="mono">{secs(reach.shortByMs)}</span> short of the <span class="mono">{secs(reach.neededMs)}</span> needed.</>}</span> : null}
        </div>
      ) : null}
    </div>
  );
}
