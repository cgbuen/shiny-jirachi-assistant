import { useEffect, useRef, useState } from 'preact/hooks';
import { revealRow } from './scroll';
import { formatPlayTime, hex4, type Character } from '../core/checksum';
import { type PlayTime } from '../core/identify';
import type { Berry } from '../core/jirachi';
import { NATURES } from '../core/natures';
import {
  MAX_APPROX_RANGE_MIN, MAX_OBSERVATIONS, RANGE_CHOICES, approxFrames, clearedIdentify, emptyObservation, isCleared, parseIdentify, parseLogged, setSix, typedAim, type IdentifyState, type LastAim, type ObsForm,
} from '../state/identify';
import type { TimesRunner } from '../worker/times-job';
import { readAll, writeSection, browserStore, type KeyValueStore } from '../state/persist';
import type { DerivedOutcome, Identification } from '../core/attemptlog';
import { Tip } from './tip';
import { biasHint, buildLogEntry } from '../state/identify-log';
import { BIAS_NAME, type CueMode } from '../cues/gating';
import { useCandidates, useNear, usePlayTimes } from './use-identify';
import { Card, Check, FieldGroup, InfoTip, NumberField, Segmented, TextField } from './controls';

const SECTION = 'identify';
const LOGGED_SECTION = 'identifyLogged';
const STAT_NAMES = ['HP', 'Atk', 'Def', 'SpA', 'SpD', 'Spe'] as const;
const SHOWN_TIMES = 3;
const NATURES_A_Z = [...NATURES].sort((a, b) => a.localeCompare(b));
/** A second observation starts at a level different from the first, so it separates the seeds. */
const SECOND_LEVEL = 10;

const signed = (n: number) => `${n > 0 ? '+' : ''}${n}`;

/** A play time, with its distance from the aimed time (when known) and its option changes. */
function timeLabel(t: PlayTime, aimFrames: number | null): string {
  const notes = [
    ...(aimFrames === null ? [] : [`${t.frames - aimFrames > 0 ? '+' : ''}${t.frames - aimFrames}`]),
    ...t.changes,
  ];
  return formatPlayTime(t.frames) + (notes.length ? ` (${notes.join(', ')})` : '');
}
type ObsPatch = Partial<ObsForm> | ((o: ObsForm) => Partial<ObsForm>);

function ObservationCard(props: { n: number; value: ObsForm; onChange: (patch: ObsPatch) => void; onRemove?: () => void; onAdd?: () => void }) {
  const o = props.value;
  const id = `obs${props.n}`;
  // Built from the latest values, so two edits in a row (before a redraw) both stay.
  const setAt = (key: 'stats' | 'evs', i: number, v: number) => props.onChange((cur) => ({ [key]: setSix(cur[key], i, v) }));
  return (
    <fieldset class="card obs" aria-label={`Observation ${props.n}`}>
      <h3>Observation {props.n}{props.onRemove ? <button type="button" class="btn link" onClick={props.onRemove}>remove</button> : null}</h3>
      <FieldGroup id={`${id}-top`}>
        <NumberField label="Level" id={`${id}-level`} narrow value={o.level} min={1} max={100} onChange={(level) => props.onChange({ level })} />
        <div class="field">
          <label for={`${id}-nature`}>Nature</label>
          <select id={`${id}-nature`} class="input" value={o.nature} onChange={(e) => props.onChange({ nature: e.currentTarget.value })}>
            <option value="" disabled>Choose…</option>
            {NATURES_A_Z.map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </div>
      </FieldGroup>
      <div class="group-title">Stats</div>
      <FieldGroup id={`${id}-stats`}>
        {STAT_NAMES.map((s, i) => <NumberField key={s} label={s} id={`${id}-stat-${s}`} narrow blankZero value={o.stats[i]!} min={0} max={999} onChange={(v) => setAt('stats', i, v)} />)}
      </FieldGroup>
      <details class="evs" open={o.evs.some((v) => v !== 0)}>
        <summary class="group-title">EVs <span class="mute">optional, 0 if you never battled or used vitamins</span></summary>
        <FieldGroup id={`${id}-evs`}>
          {STAT_NAMES.map((s, i) => <NumberField key={s} label={`${s} EV`} id={`${id}-ev-${s}`} narrow value={o.evs[i]!} min={0} max={255} onChange={(v) => setAt('evs', i, v)} />)}
        </FieldGroup>
      </details>
      {props.onAdd ? <button type="button" class="btn" onClick={props.onAdd}>+ add a second observation (same Jirachi, another level)</button> : null}
    </fieldset>
  );
}

/** The Identify tab: which seeds could have produced this Jirachi, and does the aimed seed fit. */
export function Identify(props: {
  store?: KeyValueStore | undefined; character: Character; hasIds: boolean; lastAim: LastAim | null;
  /** Computes the play times. Tests pass the sliced runner. */
  timesRunner?: TimesRunner;
  /** The Bias of each cue type, and a way to set one: for the suggested Bias under the near result. */
  bias?: { byMode: Record<CueMode, number>; apply: (mode: CueMode, frames: number) => void };
  /** Adds the result to the attempt log. `aim` is the Run's last aim when that is what was used. */
  /** Goes to the Log tab, offered once something has been logged. */
  onOpenLog?: () => void;
  /** Changes with each Run (its start), so the "Added to the log" note and Open the Log button of an earlier Run do not carry over. */
  runKey?: number | null;
  /** Set to the Run's start once its timer has run out: the save is made, so there may be a new Jirachi and the inputs are cleared. */
  finishedRun?: number | null;
  onAddLog?: (found: Identification, aim: LastAim | null, derived: DerivedOutcome) => { attached: boolean; id?: string };
  /** Whether the log still holds an entry by id. */
  inLog?: (id: string) => boolean;
}) {
  const store = props.store ?? browserStore();
  const [s, setS] = useState<IdentifyState>(() => parseIdentify(readAll(store).data[SECTION]));
  useEffect(() => { writeSection(store, SECTION, s); }, [s, store]);
  const set = (patch: Partial<IdentifyState>) => setS((x) => ({ ...x, ...patch }));
  const setObs = (i: number, patch: ObsPatch) =>
    setS((x) => ({ ...x, observations: x.observations.map((o, j) => (j === i ? { ...o, ...(typeof patch === 'function' ? patch(o) : patch) } : o)) }));
  const [note, setNote] = useState('');
  // What has been logged in this identification: the stats, berry and candidate of each click, with the entry it went to. The aim is
  // not part of it, and only clearing forgets it: a new Run, a new aim or a reload does not make it another Jirachi.
  const [logged, setLogged] = useState<ReadonlyMap<string, string | undefined>>(() => parseLogged(readAll(store).data[LOGGED_SECTION]));
  useEffect(() => { writeSection(store, LOGGED_SECTION, [...logged]); }, [logged, store]);
  useEffect(() => { setNote(''); }, [props.lastAim, props.runKey]); // the Open the Log button of an earlier Run does not carry over
  // The row chosen for Log candidate. Until one is clicked it is the candidate nearest the aimed time (undefined). It is not saved and
  // does not change any result.
  const [marked, setMarked] = useState<number | undefined>(undefined);

  const clear = () => { setS(clearedIdentify); setMarked(undefined); setNote(''); setLogged(new Map()); };
  useEffect(() => { if (props.finishedRun != null) clear(); }, [props.finishedRun]);

  const { entered, all, listed, problemShown, catchingUp } = useCandidates(s);

  const aim = typedAim(s.aim) ?? props.lastAim?.seed ?? null;
  const aimBad = /[^0-9A-F]/i.test(s.aim.trim());
  const aimFromRun = typedAim(s.aim) === null && props.lastAim !== null;
  // The aimed time is only known for the seed that was armed. A typed seed has none.
  const aimFrames = props.lastAim !== null && aim === props.lastAim.seed ? props.lastAim.frames : null;

  // The aimed seed goes with the character and ids it was aimed for, even if a later unfinished Run has read new ones.
  const who = aimFrames !== null ? props.lastAim?.who : undefined;
  const character = who
    ? { ...props.character, name: who.name, gender: who.gender, starter: who.starter, clock: who.clock, tid: who.tid, sid: who.sid }
    : props.character;
  const hasIds = who !== undefined || props.hasIds;

  // With no aimed time (a typed seed, or no Run) an approximate save time can stand in for it: the play times nearest it come first and
  // the range keeps only those within a few minutes of it. It does not make a near-miss check, since it is only a guess.
  const approx = aimFrames === null ? approxFrames(s.approx) : null;
  const anchor = aimFrames ?? approx;
  // Not an error while it is still being typed ("8:", "8:0").
  const approxBad = s.approx.trim() !== '' && approxFrames(s.approx) === null && !/^\d{0,2}:?\d?$/.test(s.approx.trim());
  // Play times need the Run's TID and SID. The options stay as set; "every option" can take a few seconds.
  const { times, timesError, timesProgress, timesBySeed, playTimesIn } = usePlayTimes({
    character, hasIds, tune: s.tune, aimFrames: anchor, listed, runner: props.timesRunner,
  });
  const { near, checking } = useNear({ aim, aimFrames, listed, hasIds, timesError, playTimesIn, timesBySeed });
  // Add to log needs the play times (a typed aim records them too) and a list that matches what is typed.
  const scanning = hasIds && timesError === null && !playTimesIn && listed.length > 0;
  const addBlocked = catchingUp ? 'Wait a moment: the list is catching up with what you typed.'
    : checking || scanning ? 'Wait for the play times: they say how near each candidate is.' : undefined;

  // Once every play time is in, candidates that no save gives for this character are left out (a tooltip counts them). The rest
  // always stay, so the table does not change height: the range only greys out and moves down those with no time near the aim.
  const timesReady = hasIds && timesError === null && times !== null && listed.every((c) => times.seeds.has(c.seed));
  const rangeFrames = aimFrames !== null ? (s.range > 0 ? s.range * 60 : null) : approx !== null ? s.approxRange * 3600 : null;
  const inRange = (c: (typeof listed)[number]) => (timesBySeed.get(c.seed) ?? []).filter((t) => rangeFrames === null || Math.abs(t.frames - anchor!) <= rangeFrames);
  const withTimes = timesReady ? listed.filter((c) => (timesBySeed.get(c.seed) ?? []).length > 0) : listed;
  const nearRows = withTimes.filter((c) => !timesReady || inRange(c).length > 0);
  const rowsShown = [...nearRows, ...withTimes.filter((c) => !nearRows.includes(c))];
  const nearestSeed = near?.nearest?.spread.seed ?? null;
  const chosenSeed = marked ?? nearestSeed;
  const markedShown = chosenSeed !== null && rowsShown.some((c) => c.seed === chosenSeed); // the row chosen for Log candidate, only while it is listed
  const clickedShown = typeof marked === 'number' && rowsShown.some((c) => c.seed === marked); // clicked by the player, not just the nearest
  const hidden = listed.length - withTimes.length;
  // The nearest candidate is chosen without a click, so bring it into view when it first appears or changes (never after a click).
  const candBox = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (marked === undefined && chosenSeed !== null) revealRow(candBox.current, 'tr[aria-selected="true"]');
  }, [chosenSeed]);
  const rangeLabel = aimFrames === null ? `${s.approxRange}m` : s.range === 60 ? '1m' : `${s.range}s`;

  // The Bias this attempt's shift suggests, while it is still different from the Bias in Settings.
  // It follows a row the player clicked, never the nearest one that is chosen by default. With no row clicked the line only asks for one.
  const canHint = near !== null && !checking && props.bias !== undefined && aimFrames !== null && props.lastAim?.bias !== undefined;
  const hint = canHint && clickedShown ? biasHint({ listed, timesBySeed, aimFrames, pickedSeed: marked }, props.lastAim) : null;

  // A button that has logged just this says so and is held, so a second click cannot add the same entry again.
  const logKey = (pickedSeed: number | null) => JSON.stringify([s.observations, s.berry, pickedSeed]);
  const isLogged = (pickedSeed: number | null) => {
    const key = logKey(pickedSeed);
    if (!logged.has(key)) return false;
    const id = logged.get(key);
    return id === undefined || props.inLog === undefined || props.inLog(id); // a deleted entry can be logged again
  };
  const candidateLogged = markedShown && chosenSeed !== null && isLogged(chosenSeed);
  const countsLogged = isLogged(null);

  /** Logs the attempt with the clicked candidate, or with no candidate (only the counts). */
  const addToLog = (pickedSeed: number | null) => {
    if (!props.onAddLog) return;
    const { found, derived } = buildLogEntry({ listed, first: entered[0], near, pickedSeed, timesBySeed, aimFrames, berryFilter: s.berry });
    const r = props.onAddLog(found, aimFrames !== null ? props.lastAim : null, derived);
    setLogged((m) => new Map(m).set(logKey(pickedSeed), r.id));
    setNote(r.attached ? 'Added to the attempt with this aim.' : 'Added to the log as a new entry.');
  };

  return (
    <>
    <p class="mute" data-testid="identify-intro">Enter the stats of the Jirachi you got to list the seeds that could have made it, when you could have saved to get each one, and whether any is near the seed you aimed at.</p>
    <div class="row"><button type="button" class="btn" disabled={isCleared(s) && marked === undefined} onClick={clear}>Clear</button></div>
    <div class="two even">
      <div>
        {s.observations.map((o, i) => (
          <ObservationCard key={i} n={i + 1} value={o} onChange={(p) => setObs(i, p)}
            {...(i > 0 ? { onRemove: () => set({ observations: s.observations.filter((_, j) => j !== i) }) } : {})}
            {...(i === 0 && s.observations.length < MAX_OBSERVATIONS
              ? { onAdd: () => set({ observations: [...s.observations, { ...emptyObservation(), level: SECOND_LEVEL, nature: s.observations[0]?.nature ?? '' }] }) } : {})} />
        ))}
      </div>
      <div>
        <Card title="Held berry">
          <Segmented<'any' | Berry> label="" name="id-berry" value={s.berry} onChange={(berry) => set({ berry })}
            options={[{ value: 'any', label: 'Any' }, { value: 'Salac', label: 'Salac' }, { value: 'Ganlon', label: 'Ganlon' }]} />
        </Card>
        <Card title="Aimed seed">
          <FieldGroup id="id-aimrow">
            <TextField id="id-aim" label="Seed (hex)" class="narrow" maxLength={4} placeholder={props.lastAim ? hex4(props.lastAim.seed) : ''} value={s.aim}
              error={aimBad ? 'A seed is 4 hex digits, 0 to 9 and A to F.' : null} errorLabel=""
              onInput={(v) => set({ aim: v.toUpperCase() })} />
          </FieldGroup>
          <p class="mute small" data-testid="aim-source">
            {aim === null ? 'No aimed seed yet. Commit to a target in the Run tab, or type the seed you aimed at to check for a near miss.'
              : aimFromRun ? `Using ${hex4(aim)}, the last finished target${props.lastAim ? ` (${formatPlayTime(props.lastAim.frames)})` : ''}. Type a seed to use another.`
                : `Using ${hex4(aim)} (typed).`}
          </p>
        </Card>
      </div>
    </div>
    {entered.length === 0 && !problemShown ? null : <div>
      <Card title="Candidates">
        {problemShown ? <p class="notice" role="alert">{problemShown}</p> : null}
        {entered.length > 0 && !problemShown && all.length === 0 ? <p class="notice" role="status" data-testid="none">No seed gives these stats. Check each number, the level, and the EVs.</p> : null}
        {entered.length > 0 && !problemShown && all.length > 0 ? (
          <>
            {checking || near || hint ? (
              <div class="stack">
              {checking ? <p class="mute" data-testid="near-status">Checking play times to see how near the aimed time they are...</p> : null}
              {hint && props.bias ? (
                <p class={props.bias.byMode[hint.mode] === hint.suggested ? 'mute' : ''} data-testid="bias-hint">
                  The candidate you picked was {Math.abs(hint.shift)} {Math.abs(hint.shift) === 1 ? 'frame' : 'frames'} {hint.shift < 0 ? 'early' : 'late'}.
                  {' '}{props.bias.byMode[hint.mode] === hint.suggested
                    ? <>No Bias change needed: your {BIAS_NAME[hint.mode]} Bias is already {signed(hint.suggested)}.</>
                    : <button type="button" class="textlink" title={`It was ${signed(hint.used)} for this attempt`}
                        onClick={() => props.bias!.apply(hint.mode, hint.suggested)}>Set {BIAS_NAME[hint.mode]} Bias to {signed(hint.suggested)}</button>}
                </p>
              ) : canHint ? <p class="mute" data-testid="bias-hint-ask">{clickedShown ? 'The candidate you picked was on the aimed time, so no Bias change is needed.' : 'Click a row for a Bias suggestion.'}</p> : null}
              </div>
            ) : null}
            <div class="row range-row">
              <div class="row hit-row">
                {hasIds && aimFrames !== null ? (
                  <Segmented<string> label="Show play times within" name="identify-range" value={String(s.range)} onChange={(v) => set({ range: Number(v) })}
                    options={RANGE_CHOICES.map((v) => ({ value: String(v), label: v === 0 ? 'All' : v === 60 ? '1m' : `${v}s` }))} />
                ) : null}
                {hasIds && aimFrames === null ? (
                  <FieldGroup id="id-approx-row">
                    <TextField id="id-approx" label="Approximate save time" class="narrow" maxLength={5} placeholder="8:02" value={s.approx}
                      error={approxBad ? 'Use minutes or minutes:seconds, like 8 or 8:02.' : null} errorLabel=""
                      tip="About when you saved the Jirachi, as minutes or minutes:seconds of play time (8 or 8:02). Play times near it are listed first, and the range keeps only those close to it. Leave it empty to see every play time."
                      onInput={(approx) => set({ approx })} />
                    <NumberField label="Range (minutes either side)" id="id-approx-range" narrow value={s.approxRange} min={1} max={MAX_APPROX_RANGE_MIN} onChange={(approxRange) => set({ approxRange })} />
                  </FieldGroup>
                ) : null}
              </div>
              <span class="mute small" data-testid="candidate-count">
                {nearRows.length < withTimes.length ? `${nearRows.length} of ` : ''}{withTimes.length} {withTimes.length === 1 ? 'candidate' : 'candidates'}
                {timesReady && hidden > 0 ? <>{' '}<span data-testid="hidden-tip"><InfoTip text={`${hidden} more ${hidden === 1 ? 'candidate matches' : 'candidates match'} these stats, but no save time gives ${hidden === 1 ? 'it' : 'them'} for this character.`} /></span></> : null}
              </span>
            </div>
            {!hasIds ? <p class="mute small" data-testid="needs-tid">Play times need the TID. Look it up in the Run tab first, and they appear here.</p> : null}
            {timesReady && withTimes.length === 0 ? (
              <p class="mute" data-testid="none-in-range">No save time gives any of these candidates for this character.</p>
            ) : (
            <>
            <div class="table-wrap" tabIndex={0} role="region" aria-label="Candidates" ref={candBox}>
              <table data-testid="candidates">
                <thead>
                  <tr><th>Seed</th><th>Nature</th><th>Berry</th><th>Shiny</th><th>IVs</th>{hasIds ? <th>Play time for this character</th> : null}</tr>
                </thead>
                <tbody>
                  {rowsShown.map((c) => {
                    const all_ = timesBySeed.get(c.seed) ?? [];
                    const near_ = inRange(c);
                    const far = timesReady && near_.length === 0;
                    const ts = far ? all_ : near_;
                    const outside = far ? 0 : all_.length - ts.length;
                    return (
                      <tr key={c.seed} data-testid={`row-${hex4(c.seed)}`} onClick={() => setMarked(c.seed)}
                        class={['pick', far ? 'far' : '', chosenSeed === c.seed ? 'sel' : ''].filter(Boolean).join(' ')} aria-selected={chosenSeed === c.seed}>
                        <td class="m">{hex4(c.seed)}</td><td>{c.nature}</td><td>{c.berry}</td><td>{c.shiny ? 'yes' : '-'}</td>
                        <td class="m">{c.ivs.join('/')}</td>
                        {hasIds ? <td class="m">
                          {timesError !== null ? <Tip text={timesError}><span class="mute">failed</span></Tip> : times === null || !times.seeds.has(c.seed) ? <span class="mute">{s.tune && timesProgress > 0 ? `${Math.floor(timesProgress * 100)}%` : '...'}</span>
                            : ts.length === 0 ? <span class="mute">none</span>
                              : <>{ts.slice(0, SHOWN_TIMES).map((t) => timeLabel(t, aimFrames)).join(', ')}{ts.length > SHOWN_TIMES ? ` +${ts.length - SHOWN_TIMES} more` : ''}{outside > 0 ? <span class="mute"> · {outside} outside {rangeLabel}</span> : null}</>}
                        </td> : null}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            </>
            )}
            {props.onAddLog ? (
              <div class="row table-actions sticky-bar" data-testid="log-actions">
                <button type="button" class="btn primary" data-testid="log-candidate" disabled={addBlocked !== undefined || !markedShown || candidateLogged}
                  title={addBlocked ?? (candidateLogged ? 'Already in the log' : markedShown ? 'Add this attempt to the log with this candidate' : 'Click a candidate row first')}
                  onClick={() => markedShown && chosenSeed !== null && addToLog(chosenSeed)}>
                  {candidateLogged ? 'Added ✓' : markedShown && chosenSeed !== null ? <>Log candidate <span class="mono">{hex4(chosenSeed)}</span></> : 'Log candidate'}
                </button>
                <button type="button" class="btn" disabled={addBlocked !== undefined || countsLogged} title={addBlocked ?? (countsLogged ? 'Already in the log' : 'Only the counts are logged')} onClick={() => addToLog(null)}>{countsLogged ? 'Added ✓' : 'Log without a candidate'}</button>
                {note ? <span class="sr-only" role="status">{note}</span> : null}
                {note && props.onOpenLog ? <button type="button" class="btn" data-testid="open-log" onClick={props.onOpenLog}>Open the Log →</button> : null}
              </div>
            ) : null}
            {hasIds ? (
              <details open={s.tune}>
                <summary class="mute small">Play time options</summary>
                <div class="stack">
                  <Check label="Play times with option changes (a few seconds)" checked={s.tune} onChange={(tune) => set({ tune })} />
                  <p class="mute small">Play times are for the Run tab's character ({props.character.name || 'no name'}, {props.character.starter}, {props.character.clock}, TID {props.character.tid} SID {props.character.sid}).</p>
                  <ul class="mute small">
                    {s.observations.length < MAX_OBSERVATIONS ? <li>Several seeds can share the same stats. A second observation at another level separates them.</li> : null}
                    <li>Candidates with no save time for this character are not listed (the count's tooltip says how many). Rows with no time near the aim are greyed and moved down.</li>
                    <li>They show when a save would give each seed, so a candidate can be compared with when the save was really made.</li>
                    <li>They use the options and encounters of the last finished target. With no finished Run they assume the usual starting options and no encounters, so tick the encounters you met in the Run tab's Game Options panel before the Run ends.</li>
                    {aimFrames !== null ? <li>The times nearest the aimed time come first, each with how many frames it is from it.</li> : null}
                    {approx !== null ? <li>The times nearest your approximate save time come first, and only those within the range of it are listed. The others stay greyed out below.</li> : null}
                    {aimFrames !== null ? <li>The near check uses the time with the fewest option changes, because a plan that was followed needs none.</li> : null}
                  </ul>
                </div>
              </details>
            ) : null}
          </>
        ) : null}
      </Card>
    </div>}
    </>
  );
}
