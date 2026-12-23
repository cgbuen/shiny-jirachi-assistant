import { useEffect, useState } from 'preact/hooks';
import { formatPlayTime, hex4, type Character } from '../core/checksum';
import { SUPPORT_LUCK, widestSupportedWindow, type PlayTime } from '../core/identify';
import type { Berry } from '../core/jirachi';
import { NATURES } from '../core/natures';
import {
  MAX_OBSERVATIONS, MAX_WINDOW, RANGE_CHOICES, emptyObservation, parseIdentify, setSix, typedAim, type IdentifyState, type LastAim, type ObsForm,
} from '../state/identify';
import type { TimesRunner } from '../worker/times-job';
import { readAll, writeSection, browserStore, type KeyValueStore } from '../state/persist';
import type { DerivedOutcome, Identification } from '../core/attemptlog';
import { Tip } from './tip';
import { biasHint, buildLogEntry } from '../state/identify-log';
import { MODE_LABEL, type CueMode } from '../cues/gating';
import { useCandidates, useNear, usePlayTimes } from './use-identify';
import { Card, Check, FieldGroup, InfoTip, NumberField, Segmented, TextField } from './controls';

const SECTION = 'identify';
const STAT_NAMES = ['HP', 'Atk', 'Def', 'SpA', 'SpD', 'Spe'] as const;
const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
const SHOWN_TIMES = 3;
const NATURES_A_Z = [...NATURES].sort((a, b) => a.localeCompare(b));
/** A second observation starts at a level different from the first, so it separates the seeds. */
const SECOND_LEVEL = 10;

const signed = (n: number) => `${n > 0 ? '+' : ''}${n}`;

function windowTip(byTime: boolean): string {
  return `A hit is a candidate whose play time is within this many ${byTime ? 'frames' : 'seed steps'} of your aim. It decides the verdict and the luck check. "Show play times within" only decides how far from the aim the table shows times, and does not change the verdict.`;
}

/** The tooltip after the near status: the luck figure, and what would make a hit in the window count as support. */
function luckText(near: { luck: number; window: number; supported: boolean; within: readonly unknown[]; unit: 'seed steps' | 'frames' }, candidates: number): string {
  const base = `Chance that a miss lands on one of the ${candidates} candidates by luck: ${pct(near.luck)} (${candidates} × ${2 * near.window + 1} / 65,536). Support needs this under ${pct(SUPPORT_LUCK)}.`;
  if (near.supported || near.within.length === 0) return base;
  const w = widestSupportedWindow(candidates);
  return `${base} Too many candidates for this window to count as support: ${w < 0 ? 'no window is narrow enough with this many candidates' : `a window of ${w} ${near.unit} or fewer would count`}.`;
}

/** "frames of the aimed time (08m 02s 03F)" or "seed steps of ECDD". */
const nearWhere = (near: { unit: 'seed steps' | 'frames' }, aim: number, aimFrames: number | null): string =>
  near.unit === 'frames' ? `frames of ${formatPlayTime(aimFrames!)}` : `seed steps of ${hex4(aim)}`;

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
        {STAT_NAMES.map((s, i) => <NumberField key={s} label={s} id={`${id}-stat-${s}`} narrow value={o.stats[i]!} min={0} max={999} onChange={(v) => setAt('stats', i, v)} />)}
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
  onAddLog?: (found: Identification, aim: LastAim | null, derived: DerivedOutcome) => { attached: boolean };
}) {
  const store = props.store ?? browserStore();
  const [s, setS] = useState<IdentifyState>(() => parseIdentify(readAll(store).data[SECTION]));
  useEffect(() => { writeSection(store, SECTION, s); }, [s, store]);
  const set = (patch: Partial<IdentifyState>) => setS((x) => ({ ...x, ...patch }));
  const setObs = (i: number, patch: ObsPatch) =>
    setS((x) => ({ ...x, observations: x.observations.map((o, j) => (j === i ? { ...o, ...(typeof patch === 'function' ? patch(o) : patch) } : o)) }));
  const [note, setNote] = useState('');
  // The row last clicked, only highlighted to show which Log button goes with it. It is not saved and does not change any result.
  const [marked, setMarked] = useState<number | null>(null);

  const { entered, all, listed, problemShown, catchingUp } = useCandidates(s);

  const aim = typedAim(s.aim) ?? props.lastAim?.seed ?? null;
  const aimBad = /[^0-9A-F]/i.test(s.aim.trim());
  const aimFromRun = typedAim(s.aim) === null && props.lastAim !== null;
  // The aimed time is only known for the seed that was armed. A typed seed has none.
  const aimFrames = props.lastAim !== null && aim === props.lastAim.seed ? props.lastAim.frames : null;

  // Play times need the Run's TID and SID. The options stay as set; "every option" can take a few seconds.
  const { times, timesError, timesProgress, timesBySeed, playTimesIn } = usePlayTimes({
    character: props.character, hasIds: props.hasIds, tune: s.tune, aimFrames, listed, runner: props.timesRunner,
  });
  const { near, byTime, checking } = useNear({ aim, aimFrames, listed, window: s.window, hasIds: props.hasIds, timesError, playTimesIn, timesBySeed });
  // Add to log needs the play times (a typed aim records them too) and a list that matches what is typed.
  const scanning = props.hasIds && timesError === null && !playTimesIn && listed.length > 0;
  const addBlocked = catchingUp ? 'Wait a moment: the list is catching up with what you typed.'
    : checking || scanning ? 'Wait for the play times: they say how near each candidate is.' : undefined;

  // Once every play time is in, candidates that no save gives for this character are left out (a tooltip counts them). The rest
  // always stay, so the table does not change height: the range only greys out and moves down those with no time near the aim.
  const timesReady = props.hasIds && timesError === null && times !== null && listed.every((c) => times.seeds.has(c.seed));
  const rangeFrames = aimFrames !== null && s.range > 0 ? s.range * 60 : null;
  const inRange = (c: (typeof listed)[number]) => (timesBySeed.get(c.seed) ?? []).filter((t) => rangeFrames === null || Math.abs(t.frames - aimFrames!) <= rangeFrames);
  const withTimes = timesReady ? listed.filter((c) => (timesBySeed.get(c.seed) ?? []).length > 0) : listed;
  const nearRows = withTimes.filter((c) => !timesReady || inRange(c).length > 0);
  const rowsShown = [...nearRows, ...withTimes.filter((c) => !nearRows.includes(c))];
  const markedShown = marked !== null && rowsShown.some((c) => c.seed === marked); // the row clicked for Log candidate, only while it is listed
  const hidden = listed.length - withTimes.length;
  const rangeLabel = s.range === 60 ? '1m' : `${s.range}s`;

  // The Bias this attempt's shift suggests, while it is still different from the Bias in Settings.
  const hint = near && !checking && props.bias ? biasHint({ listed, timesBySeed, aimFrames, near, pickedSeed: null, window: s.window }, props.lastAim) : null;

  /** Logs the attempt with the clicked candidate, or with no candidate (only the counts). */
  const addToLog = (pickedSeed: number | null) => {
    if (!props.onAddLog) return;
    const { found, derived } = buildLogEntry({ listed, first: entered[0], window: s.window, near, pickedSeed, timesBySeed, aimFrames, berryFilter: s.berry });
    const r = props.onAddLog(found, aimFrames !== null ? props.lastAim : null, derived);
    setNote(r.attached ? 'Added to the attempt with this aim. See the Log tab.' : 'Added to the log as a new entry. See the Log tab.');
  };

  return (
    <>
    <p class="mute" data-testid="identify-intro">Enter the stats of the Jirachi you got to list the seeds that could have made it, when you could have saved to get each one, and whether any is near the seed you aimed at.</p>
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
              : aimFromRun ? `Using ${hex4(aim)}, the last committed target${props.lastAim ? ` (${formatPlayTime(props.lastAim.frames)})` : ''}. Type a seed to use another.`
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
              {checking ? <p class="mute" data-testid="near-status">Checking play times to see how near the aimed time they are...</p> : near ? (
                <p class="status-line" data-testid="near-status">
                  {near.supported ? <span class="tag ok">supported</span> : null}
                  <span>
                    {near.within.length > 0
                      ? <>{near.within.length === 1 ? 'A candidate is' : `${near.within.length} candidates are`} within {near.window} {nearWhere(near, aim!, aimFrames)}: {near.within.map((w) => `${hex4(w.spread.seed)} (${w.shift === undefined ? w.distance : signed(w.shift)})`).join(', ')}.</>
                      : <>No candidate within {near.window} {nearWhere(near, aim!, aimFrames)}. Nearest: {near.nearest ? `${hex4(near.nearest.spread.seed)}, ${near.nearest.distance} ${near.unit === 'frames' ? 'frames' : 'seed steps'} away` : 'none'}.</>}
                    {' '}<span data-testid="luck"><InfoTip text={luckText(near, listed.length)} /></span>
                  </span>
                </p>
              ) : null}
              {hint && props.bias ? (
                <p data-testid="bias-hint">
                  {hint.picked ? 'The candidate you picked' : 'The nearest candidate'} was {Math.abs(hint.shift)} {Math.abs(hint.shift) === 1 ? 'frame' : 'frames'} {hint.shift < 0 ? 'early' : 'late'}.
                  {props.bias.byMode[hint.mode] === hint.suggested
                    ? <>{' '}Your {MODE_LABEL[hint.mode]} Bias is already {signed(hint.suggested)}.</>
                    : <>{' '}Try {MODE_LABEL[hint.mode]} Bias {signed(hint.suggested)} (it was {signed(hint.used)} for this attempt).{' '}
                      <button type="button" class="btn" onClick={() => props.bias!.apply(hint.mode, hint.suggested)}>Set {MODE_LABEL[hint.mode]} Bias to {signed(hint.suggested)}</button></>}
                </p>
              ) : null}
              </div>
            ) : null}
            <div class="row range-row">
              <div class="row hit-row">
                {props.hasIds && aimFrames !== null ? (
                  <Segmented<string> label="Show play times within" name="identify-range" value={String(s.range)} onChange={(v) => set({ range: Number(v) })}
                    options={RANGE_CHOICES.map((v) => ({ value: String(v), label: v === 0 ? 'All' : v === 60 ? '1m' : `${v}s` }))} />
                ) : null}
                {aim !== null ? <NumberField label="Hit window" tip={windowTip(byTime)} id="id-window" narrow value={s.window} min={0} max={MAX_WINDOW} onChange={(window) => set({ window })} /> : null}
              </div>
              <span class="mute small" data-testid="candidate-count">
                {withTimes.length} {withTimes.length === 1 ? 'candidate' : 'candidates'}
                {timesReady && hidden > 0 ? <>{' '}<span data-testid="hidden-tip"><InfoTip text={`${hidden} more ${hidden === 1 ? 'candidate matches' : 'candidates match'} these stats, but no save time gives ${hidden === 1 ? 'it' : 'them'} for this character. ${hidden === 1 ? 'It still counts' : 'They still count'} in the luck check (${listed.length} in all).`} /></span></> : null}
              </span>
            </div>
            {!props.hasIds ? <p class="mute small" data-testid="needs-tid">Play times need the TID. Look it up in the Run tab first, and they appear here.</p> : null}
            {timesReady && withTimes.length === 0 ? (
              <p class="mute" data-testid="none-in-range">No save time gives any of these candidates for this character.</p>
            ) : (
            <>
            <div class="table-wrap" tabIndex={0} role="region" aria-label="Candidates">
              <table data-testid="candidates">
                <thead>
                  <tr><th>Seed</th><th>Nature</th><th>Berry</th><th>Shiny</th><th>IVs</th>{props.hasIds ? <th>Play time for this character</th> : null}</tr>
                </thead>
                <tbody>
                  {rowsShown.map((c) => {
                    const all_ = timesBySeed.get(c.seed) ?? [];
                    const near_ = inRange(c);
                    const far = timesReady && near_.length === 0;
                    const ts = far ? all_ : near_;
                    const outside = far ? 0 : all_.length - ts.length;
                    return (
                      <tr key={c.seed} data-testid={`row-${hex4(c.seed)}`} onClick={() => setMarked(marked === c.seed ? null : c.seed)}
                        class={['pick', near?.within.some((w) => w.spread.seed === c.seed) ? 'center' : far ? 'far' : '', marked === c.seed ? 'sel' : ''].filter(Boolean).join(' ')}>
                        <td class="m">{hex4(c.seed)}</td><td>{c.nature}</td><td>{c.berry}</td><td>{c.shiny ? 'yes' : '-'}</td>
                        <td class="m">{c.ivs.join('/')}</td>
                        {props.hasIds ? <td class="m">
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
                <button type="button" class="btn primary" data-testid="log-candidate" disabled={addBlocked !== undefined || !markedShown}
                  title={addBlocked ?? (markedShown ? 'Add this attempt to the log with this candidate' : 'Click a candidate row first')}
                  onClick={() => markedShown && marked !== null && addToLog(marked)}>
                  {markedShown && marked !== null ? <>Log candidate <span class="mono">{hex4(marked)}</span></> : 'Log candidate'}
                </button>
                <button type="button" class="btn" disabled={addBlocked !== undefined} title={addBlocked ?? 'Only the counts are logged'} onClick={() => addToLog(null)}>Log without a candidate</button>
                {note ? <span class="mute small" role="status">{note}</span> : null}
              </div>
            ) : null}
            {props.hasIds ? (
              <details open={s.tune}>
                <summary class="mute small">Play time options</summary>
                <div class="stack">
                  <Check label="Play times with option changes (a few seconds)" checked={s.tune} onChange={(tune) => set({ tune })} />
                  <p class="mute small">Play times are for the Run tab's character ({props.character.name || 'no name'}, {props.character.starter}, {props.character.clock}, TID {props.character.tid} SID {props.character.sid}).</p>
                  <ul class="mute small">
                    {s.observations.length < MAX_OBSERVATIONS ? <li>Several seeds can share the same stats. A second observation at another level separates them.</li> : null}
                    <li>Candidates with no save time for this character are not listed (the count's tooltip says how many). They still count in the luck check. Rows with no time near the aim are greyed and moved down.</li>
                    <li>They show when a save would give each seed, so a candidate can be compared with when the save was really made.</li>
                    <li>They use the options and encounters of the last committed target. With no committed Run they assume the usual starting options and no encounters, so tick the encounters you met in the Run tab's Nudge panel before the Run ends.</li>
                    {aimFrames !== null ? <li>The times nearest the aimed time come first, each with how many frames it is from it.</li> : null}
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
