import { useEffect, useState } from 'preact/hooks';
import { formatPlayTime, hex4, type Character } from '../core/checksum';
import { SUPPORT_LUCK, type PlayTime } from '../core/identify';
import type { Berry } from '../core/jirachi';
import { NATURES } from '../core/natures';
import {
  MAX_OBSERVATIONS, MAX_WINDOW, emptyObservation, parseIdentify, setSix, typedAim, type IdentifyState, type LastAim, type ObsForm,
} from '../state/identify';
import type { TimesRunner } from '../worker/times-job';
import { readAll, writeSection, browserStore, type KeyValueStore } from '../state/persist';
import type { DerivedOutcome, Identification } from '../core/attemptlog';
import { copyText } from './clipboard';
import { Tip } from './tip';
import { biasHint, buildLogEntry } from '../state/identify-log';
import { MODE_LABEL, type CueMode } from '../cues/gating';
import { useCandidates, useNear, usePlayTimes } from './use-identify';
import { Card, Check, FieldGroup, InfoTip, NumberField, Segmented, TextField, pickable } from './controls';

const SECTION = 'identify';
const STAT_NAMES = ['HP', 'Atk', 'Def', 'SpA', 'SpD', 'Spe'] as const;
const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
const SHOWN_TIMES = 3;
const NATURES_A_Z = [...NATURES].sort((a, b) => a.localeCompare(b));
/** A second observation starts at a level different from the first, so it separates the seeds. */
const SECOND_LEVEL = 10;

const signed = (n: number) => `${n > 0 ? '+' : ''}${n}`;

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

  const { entered, all, listed, problemShown, salac, ganlon, catchingUp } = useCandidates(s);

  const aim = typedAim(s.aim) ?? props.lastAim?.seed ?? null;
  const aimBad = /[^0-9A-F]/i.test(s.aim.trim());
  const aimFromRun = typedAim(s.aim) === null && props.lastAim !== null;
  // The aimed time is only known for the seed that was armed; a typed seed has none.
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

  // Once every play time is in, candidates that no save gives for this character are hidden (the Copy list and the
  // counts keep them), and a note says how many.
  const timesReady = props.hasIds && timesError === null && times !== null && listed.every((c) => times.seeds.has(c.seed));
  const noTime = (c: (typeof listed)[number]) => (timesBySeed.get(c.seed)?.length ?? 0) === 0;
  const hiddenCount = timesReady ? listed.filter(noTime).length : 0;
  const rowsShown = timesReady ? listed.filter((c) => !noTime(c)) : listed;

  const copy = async () => {
    const lines = listed.map((c) => `${hex4(c.seed)} ${c.nature} ${c.berry} ${c.ivs.join('/')}`);
    setNote((await copyText(lines.join('\n'))) ? `Copied ${lines.length} candidates.` : 'Copy failed: select the table and copy by hand.');
  };

  // The row the player clicked as the candidate they think made the Jirachi. It goes when its candidate leaves the list.
  const [picked, setPicked] = useState<number | null>(null);
  const pickedSeed = picked !== null && listed.some((c) => c.seed === picked) ? picked : null;
  useEffect(() => { if (picked !== null && pickedSeed === null) setPicked(null); }, [picked, pickedSeed]);
  const togglePick = (seed: number) => setPicked(pickedSeed === seed ? null : seed);

  // The Bias this attempt's shift suggests, while it is still different from the Bias in Settings.
  const hint = near && !checking && props.bias ? biasHint({ listed, timesBySeed, aimFrames, near, pickedSeed, window: s.window }, props.lastAim) : null;

  const addToLog = () => {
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
            <NumberField label={byTime ? 'Near window (frames)' : 'Near window (seed steps)'} id="id-window" narrow value={s.window} min={0} max={MAX_WINDOW} onChange={(window) => set({ window })} />
          </FieldGroup>
          <p class="mute small" data-testid="aim-source">
            {aim === null ? 'No aimed seed yet. Arm a Run, or type the seed you aimed at to check for a near miss.'
              : aimFromRun ? `Using ${hex4(aim)}, the last armed target${props.lastAim ? ` (${formatPlayTime(props.lastAim.frames)})` : ''}. Type a seed to use another.`
                : `Using ${hex4(aim)} (typed).`}
          </p>
        </Card>
      </div>
    </div>
    {entered.length === 0 && !problemShown ? null : <div>
      <Card title="Candidates">
        {problemShown ? <p class="notice" role="alert">{problemShown}</p> : null}
        {entered.length > 0 && !problemShown && all.length === 0 ? <p class="notice" role="status" data-testid="none">No seed gives these stats. Check each number, the level and the EVs.</p> : null}
        {entered.length > 0 && !problemShown && all.length > 0 ? (
          <>
            <p class="mute" data-testid="summary">
              <span data-testid="candidate-count">{`${all.length} ${all.length === 1 ? 'candidate' : 'candidates'} · Salac ${salac} · Ganlon ${ganlon}`}</span>
              {hiddenCount > 0 ? <span data-testid="hidden-note">{` · ${hiddenCount} hidden (no save time for this character)`}</span> : null}
            </p>
            {checking || near || hint ? (
              <div class="stack">
              {checking ? <p class="mute" data-testid="near-status">Checking play times to see how near the aimed time they are...</p> : near ? (
                <p data-testid="near-status">
                  <span class={near.supported ? 'tag ok' : 'tag'}>{near.supported ? 'supported' : near.within.length > 0 ? 'not supported' : 'not near'}</span>{' '}
                  {near.within.length > 0
                    ? <>{near.within.length === 1 ? 'A candidate is' : `${near.within.length} candidates are`} within {near.window} {nearWhere(near, aim!, aimFrames)}: {near.within.map((w) => `${hex4(w.spread.seed)} (${w.shift === undefined ? w.distance : signed(w.shift)})`).join(', ')}.</>
                    : <>No candidate within {near.window} {nearWhere(near, aim!, aimFrames)}. Nearest: {near.nearest ? `${hex4(near.nearest.spread.seed)}, ${near.nearest.distance} ${near.unit === 'frames' ? 'frames' : 'seed steps'} away` : 'none'}.</>}
                  {near.within.length > 0 && !near.supported ? <>{' '}Too many candidates for this window.</> : null}
                  {' '}<span data-testid="luck"><InfoTip text={`Chance that a miss lands on one of the ${listed.length} candidates by luck: ${pct(near.luck)} (${listed.length} × ${2 * near.window + 1} / 65,536). Support needs this under ${pct(SUPPORT_LUCK)}.`} /></span>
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
            {!props.hasIds ? <p class="mute small" data-testid="needs-tid">Play times need the TID. Look it up in the Run tab first, and they appear here.</p> : null}
            {props.onAddLog ? <p class="mute small">Click a row to pick it for the log.</p> : null}
            <div class="table-wrap" tabIndex={0} role="region" aria-label="Candidates">
              <table data-testid="candidates">
                <thead>
                  <tr><th class="m">Seed</th><th>Nature</th><th>Berry</th><th>Shiny</th><th class="m">IVs</th>{props.hasIds ? <th>Play time for this character</th> : null}</tr>
                </thead>
                <tbody>
                  {rowsShown.map((c) => {
                    const ts = timesBySeed.get(c.seed) ?? [];
                    return (
                      <tr key={c.seed} class={`pick${near?.within.some((w) => w.spread.seed === c.seed) ? ' sel' : ''}${pickedSeed === c.seed ? ' picked' : ''}`}
                        aria-selected={pickedSeed === c.seed} {...pickable(() => togglePick(c.seed))}>
                        <td class="m">{hex4(c.seed)}</td><td>{c.nature}</td><td>{c.berry}</td><td>{c.shiny ? 'yes' : '-'}</td>
                        <td class="m">{c.ivs.join('/')}</td>
                        {props.hasIds ? <td class="m">
                          {timesError !== null ? <Tip text={timesError}><span class="mute">failed</span></Tip> : times === null || !times.seeds.has(c.seed) ? <span class="mute">{s.tune && timesProgress > 0 ? `${Math.floor(timesProgress * 100)}%` : '...'}</span>
                            : ts.length === 0 ? <span class="mute">none</span>
                              : <>{ts.slice(0, SHOWN_TIMES).map((t) => timeLabel(t, aimFrames)).join(', ')}{ts.length > SHOWN_TIMES ? ` +${ts.length - SHOWN_TIMES}` : ''}</>}
                        </td> : null}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div class="row">
              <button type="button" class="btn" onClick={copy}>Copy</button>
              {props.onAddLog ? <button type="button" class="btn" disabled={addBlocked !== undefined} title={addBlocked ?? 'With no row picked, only the counts are logged.'} onClick={addToLog}>Add to log</button> : null}
              {note ? <span class="mute small" role="status">{note}</span> : null}
            </div>
            {props.hasIds ? (
              <details open={s.tune}>
                <summary class="mute small">Play time options</summary>
                <div class="stack">
                  <Check label="Play times with option changes (a few seconds)" checked={s.tune} onChange={(tune) => set({ tune })} />
                  <p class="mute small">Play times are for the Run tab's character ({props.character.name || 'no name'}, {props.character.starter}, {props.character.clock}, TID {props.character.tid} SID {props.character.sid}).</p>
                  <ul class="mute small">
                    {s.observations.length < MAX_OBSERVATIONS ? <li>Several seeds can share the same stats. A second observation at another level separates them.</li> : null}
                    <li>Candidates that no save time gives for this character are hidden from the table. They are still in the counts and the Copy list.</li>
                    <li>They show when a save would give each seed, so a candidate can be compared with when the save was really made.</li>
                    <li>They use the options and encounters of the last armed target. With no Run armed they assume the usual starting options and no encounters, so tick the encounters you met in the Run tab's Nudge panel before the Run ends.</li>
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
