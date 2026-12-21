import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { formatPlayTime, hex4, type Character } from '../core/checksum';
import {
  SUPPORT_LUCK, findCandidates, loggedResult, nearTarget, nearTargetByTime, observationNote, validateObservation, type Observation, type PlayTime,
} from '../core/identify';
import type { Berry } from '../core/jirachi';
import { NATURES } from '../core/natures';
import {
  MAX_OBSERVATIONS, emptyObservation, enteredObservations, parseIdentify, setSix, typedAim, type IdentifyState, type LastAim, type ObsForm,
} from '../state/identify';
import { workerTimesRunner } from '../worker/times-runner';
import type { TimesRunner } from '../worker/times-job';
import { readAll, writeSection, browserStore, type KeyValueStore } from '../state/persist';
import type { DerivedOutcome, Identification, PickedCandidate } from '../core/attemptlog';
import { copyText } from './clipboard';
import { Tip } from './tip';
import { TYPING_PAUSE_MS, useLingering } from './use-lingering';
import { Card, Check, FieldGroup, InfoTip, NumberField, Segmented, TextField } from './controls';

const SECTION = 'identify';
const STAT_NAMES = ['HP', 'Atk', 'Def', 'SpA', 'SpD', 'Spe'] as const;
const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
const SHOWN_TIMES = 3;
const NATURES_A_Z = [...NATURES].sort((a, b) => a.localeCompare(b));

const signed = (n: number) => `${n > 0 ? '+' : ''}${n}`;

/** "frames of the aimed time (08m 02s 03F)" or "seed steps of ECDD". */
const nearWhere = (near: { unit: 'seed steps' | 'frames' }, aim: number, aimFrames: number | null): string =>
  near.unit === 'frames' ? `frames of the aimed time (${formatPlayTime(aimFrames!)})` : `seed steps of ${hex4(aim)}`;

/** A play time, with its distance from the aimed time (when known) and its option changes. */
function timeLabel(t: PlayTime, aimFrames: number | null): string {
  const notes = [
    ...(aimFrames === null ? [] : [`${t.frames - aimFrames > 0 ? '+' : ''}${t.frames - aimFrames}`]),
    ...t.changes,
  ];
  return formatPlayTime(t.frames) + (notes.length ? ` (${notes.join(', ')})` : '');
}
/** A second observation starts at a level different from the first, so it separates the seeds. */
const SECOND_LEVEL = 10;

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

  // Keyed by content: a keystroke that leaves the numbers as they were (a letter, a repeated digit) changes nothing,
  // and a rebuilt list would restart the play time scan.
  const enteredNow = enteredObservations(s);
  const enteredLatest = useRef(enteredNow);
  enteredLatest.current = enteredNow;
  const enteredKey = JSON.stringify(enteredNow);
  const entered = useMemo(() => enteredLatest.current, [enteredKey]);
  const problem = useMemo(() => {
    for (const [i, o] of entered.entries()) {
      const p = validateObservation(o as Observation);
      if (p) return `Observation ${i + 1}: ${p}`;
      // The nature is on the Pokemon's summary screen, so it is always known and always required.
      if (o.nature === undefined) return `Observation ${i + 1}: Choose the nature (shown on the summary screen).`;
    }
    return null;
  }, [entered]);

  const found = useMemo(() => (problem || entered.length === 0 ? [] : findCandidates(entered)), [entered, problem]);
  // Typing a number passes through values that match nothing. The last list stays on screen through those
  // for a moment, so the table does not flash away and back.
  const lastFound = useRef(found);
  if (found.length > 0) lastFound.current = found;
  const holding = useLingering(found.length > 0, TYPING_PAUSE_MS);
  const all = found.length > 0 || !holding ? found : lastFound.current;
  const problemShown = holding && found.length === 0 && all.length > 0 ? null : problem;
  const salac = all.filter((c) => c.berry === 'Salac').length;
  const ganlon = all.length - salac;
  // Memoised: the play-time scan restarts whenever this list changes identity.
  const listed = useMemo(() => (s.berry === 'any' ? all : all.filter((c) => c.berry === (s.berry as Berry))), [all, s.berry]);

  const aim = typedAim(s.aim) ?? props.lastAim?.seed ?? null;
  const aimBad = /[^0-9A-F]/i.test(s.aim.trim());
  const aimFromRun = typedAim(s.aim) === null && props.lastAim !== null;
  // The aimed time is only known for the seed that was armed; a typed seed has none.
  const aimFrames = props.lastAim !== null && aim === props.lastAim.seed ? props.lastAim.frames : null;

  // Play times need the Run's TID and SID. The options stay as set; "every option" can take a few seconds.
  const [times, setTimes] = useState<{ seeds: Set<number>; list: PlayTime[] } | null>(null);
  const [timesError, setTimesError] = useState<string | null>(null);
  const [timesProgress, setTimesProgress] = useState(0);
  const charKey = JSON.stringify(props.character); // a new but equal character must not restart the scan
  const scanSetup = `${charKey}|${props.hasIds}|${s.tune}|${aimFrames}`;
  const lastSetup = useRef(scanSetup);
  useEffect(() => {
    // A new list of candidates keeps the old play times on screen until the scan finishes; a new character or
    // option setting makes them wrong, so those clear.
    if (lastSetup.current !== scanSetup) { lastSetup.current = scanSetup; setTimes(null); }
    setTimesError(null);
    setTimesProgress(0);
    if (!props.hasIds || listed.length === 0) return;
    const seeds = listed.map((c) => c.seed);
    const run = (props.timesRunner ?? workerTimesRunner)(
      { character: props.character, seeds, tune: s.tune, limitPerSeed: 50, near: aimFrames ?? undefined },
      (p) => setTimesProgress(p.total === 0 ? 0 : p.done / p.total),
    );
    run.done.then((r) => { if (r) setTimes({ seeds: new Set(seeds), list: r }); }, (e: unknown) => setTimesError(e instanceof Error ? e.message : 'The play time search failed.'));
    return () => run.cancel();
  }, [listed, scanSetup]);
  const timesBySeed = useMemo(() => {
    const m = new Map<number, PlayTime[]>();
    for (const t of times?.list ?? []) m.set(t.seed, [...(m.get(t.seed) ?? []), t]);
    return m;
  }, [times]);

  // Near the aim: by frames of play time when the aimed time and the play times are known (a miss that crosses a
  // second is far in seed steps but near in time), otherwise by seed steps.
  const byTime = props.hasIds && aimFrames !== null && timesError === null;
  const playTimesIn = times !== null && listed.every((c) => times.seeds.has(c.seed));
  const near = useMemo(() => {
    if (aim === null || listed.length === 0) return null;
    if (!byTime) return nearTarget(listed, aim, s.window);
    if (!playTimesIn) return null;
    const shifts = new Map<number, number>();
    for (const c of listed) { const best = timesBySeed.get(c.seed)?.[0]; if (best) shifts.set(c.seed, best.frames - aimFrames!); }
    return nearTargetByTime(listed, shifts, s.window);
  }, [aim, listed, s.window, byTime, playTimesIn, timesBySeed, aimFrames]);
  const checking = byTime && !playTimesIn && listed.length > 0;
  // Add to log needs the play times (a typed aim records them too) and a list that matches what is typed.
  const catchingUp = holding && found.length === 0;
  const scanning = props.hasIds && timesError === null && !playTimesIn && listed.length > 0;
  const addBlocked = catchingUp ? 'Wait a moment: the list is catching up with what you typed.'
    : checking || scanning ? 'Wait for the play times: they say how near each candidate is.' : undefined;

  // Once every play time is in, candidates that no save gives for this character are hidden (the Copy list and the
  // counts keep them) unless the box is ticked: the character may be wrong, or the option changes scan may be off.
  const [showNone, setShowNone] = useState(false);
  const timesReady = props.hasIds && timesError === null && times !== null && listed.every((c) => times.seeds.has(c.seed));
  const noTime = (c: (typeof listed)[number]) => (timesBySeed.get(c.seed)?.length ?? 0) === 0;
  const hiddenCount = timesReady ? listed.filter(noTime).length : 0;
  const rowsShown = timesReady && !showNone ? listed.filter((c) => !noTime(c)) : listed;

  const copy = async () => {
    const lines = listed.map((c) => `${hex4(c.seed)} ${c.nature} ${c.berry} ${c.ivs.join('/')}`);
    setNote((await copyText(lines.join('\n'))) ? `Copied ${lines.length} candidates.` : 'Copy failed: select the table and copy by hand.');
  };

  // The row the player clicked as the candidate they think made the Jirachi. It goes when its candidate leaves the list.
  const [picked, setPicked] = useState<number | null>(null);
  const pickedSeed = picked !== null && listed.some((c) => c.seed === picked) ? picked : null;
  useEffect(() => { if (picked !== null && pickedSeed === null) setPicked(null); }, [picked, pickedSeed]);
  const togglePick = (seed: number) => setPicked(pickedSeed === seed ? null : seed);

  // A candidate as kept in the log: its berry and the best play time found for it (fewest option changes, nearest the aim).
  const candidateFor = (seed: number): PickedCandidate => {
    const best = timesBySeed.get(seed)?.[0];
    const berry = listed.find((c) => c.seed === seed)?.berry;
    return {
      seed, ...(berry ? { berry } : {}), frames: best?.frames ?? null,
      shift: best && aimFrames !== null ? best.frames - aimFrames : null, changes: best?.changes ?? [],
    };
  };

  const addToLog = () => {
    if (!props.onAddLog) return;
    const nearestSeed = near?.nearest?.spread.seed;
    const nearestShown = nearestSeed !== undefined && (timesBySeed.get(nearestSeed)?.length ?? 0) > 0;
    const found: Identification = {
      candidates: listed.length, window: s.window, supported: near?.supported ?? false,
      nearestSeed: near?.nearest?.spread.seed ?? null, nearestDistance: near?.nearest?.distance ?? null,
      ...(near?.unit === 'frames' ? { nearestUnit: 'frames' as const } : {}), level: entered[0]?.level ?? null,
      ...(pickedSeed === null ? {} : { picked: candidateFor(pickedSeed) }),
      ...(nearestShown ? { nearest: candidateFor(nearestSeed) } : {}),
    };
    const derived: DerivedOutcome = { shiny: loggedResult(listed, pickedSeed), notes: entered[0] ? observationNote(entered[0], listed, pickedSeed, s.berry, pickedSeed !== null || nearestShown) : '' };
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
            <NumberField label={byTime ? 'Near window (frames)' : 'Near window (seed steps)'} id="id-window" narrow value={s.window} min={0} max={1000} onChange={(window) => set({ window })} />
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
        <Card title="Candidates" aside={<span class="mono" data-testid="candidate-count">{entered.length === 0 || problemShown ? '' : `${all.length} · Salac ${salac} · Ganlon ${ganlon}`}</span>}>
          {problemShown ? <p class="notice" role="alert">{problemShown}</p> : null}
          {entered.length > 0 && !problemShown && all.length === 0 ? <p class="notice" role="status" data-testid="none">No seed gives these stats. Check each number, the level and the EVs.</p> : null}
          {entered.length > 0 && !problemShown && all.length > 0 ? (
            <>
              {checking ? <p class="mute" data-testid="near-status">Checking play times to see how near the aimed time they are...</p> : near ? (
                <p data-testid="near-status">
                  {near.supported ? <><span class="tag ok">supported</span>{' '}</> : null}
                  {near.within.length > 0
                    ? <>{near.within.length === 1 ? 'A candidate is' : `${near.within.length} candidates are`} within {near.window} {nearWhere(near, aim!, aimFrames)}: {near.within.map((w) => `${hex4(w.spread.seed)} (${w.shift === undefined ? w.distance : signed(w.shift)})`).join(', ')}.</>
                    : <>No candidate is within {near.window} {nearWhere(near, aim!, aimFrames)}. The nearest is {near.nearest ? `${hex4(near.nearest.spread.seed)}, ${near.nearest.distance} ${near.unit === 'frames' ? 'frames' : 'seed steps'} away` : 'none'}.</>}
                  {near.within.length > 0 && !near.supported ? <>{' '}Too many candidates for this window to count as support.</> : null}
                  {' '}<span data-testid="luck"><InfoTip text={`Chance that a miss lands on one of the ${listed.length} candidates by luck: ${pct(near.luck)} (${listed.length} × ${2 * near.window + 1} / 65,536). Support needs this under ${pct(SUPPORT_LUCK)}.`} /></span>
                </p>
              ) : null}
              {s.observations.length < MAX_OBSERVATIONS ? <p class="mute small">Several seeds can share the same stats. A second observation at another level separates them.</p> : null}
              {props.hasIds ? <Check label="Play times with option changes (a few seconds)" checked={s.tune} onChange={(tune) => set({ tune })} /> : null}
              {props.hasIds ? <Check label={`Show candidates with no play time${hiddenCount > 0 ? ` (${hiddenCount} hidden)` : ''}`} checked={showNone} onChange={setShowNone} /> : null}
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
                          tabIndex={0} aria-selected={pickedSeed === c.seed} onClick={() => togglePick(c.seed)}
                          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); togglePick(c.seed); } }}>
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
              {!props.hasIds ? <p class="mute small" data-testid="needs-tid">Play times need the TID. Look it up in the Run tab first, and they appear here.</p> : null}
              {props.hasIds ? <p class="mute small">Play times are for the Run tab's character ({props.character.name || 'no name'}, {props.character.starter}, {props.character.clock}, the options and encounters of the last armed target, TID {props.character.tid} SID {props.character.sid}). With no Run armed they assume the usual starting options and no encounters, so tick the encounters you met in the Run tab's Nudge panel before the Run ends. They show when a save would give each seed, so a candidate can be compared with when the save was really made.{aimFrames !== null ? ' The times nearest the aimed time come first, each with how many frames it is from it. The near check uses the time with the fewest option changes, because a plan that was followed needs none.' : ''}</p> : null}
              {props.onAddLog ? <p class="mute small">Click the row you think made your Jirachi, then Add to log, to keep that candidate with how many frames off it was. With no row picked, only the counts are logged.</p> : null}
              <div class="row">
                <button type="button" class="btn" onClick={copy}>Copy</button>
                {props.onAddLog ? <button type="button" class="btn" disabled={addBlocked !== undefined} title={addBlocked} onClick={addToLog}>Add to log</button> : null}
                {note ? <span class="mute small" role="status">{note}</span> : null}
              </div>
            </>
          ) : null}
        </Card>
    </div>}
    </>
  );
}
