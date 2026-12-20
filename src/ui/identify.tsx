import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { formatPlayTime, hex4, type Character } from '../core/checksum';
import {
  findCandidates, nearTarget, statsAt, validateObservation, NO_EVS, type Observation, type PlayTime,
} from '../core/identify';
import type { Berry } from '../core/jirachi';
import { NATURES, natureIndex } from '../core/natures';
import {
  MAX_OBSERVATIONS, emptyObservation, enteredObservations, parseIdentify, setSix, typedAim, type IdentifyState, type LastAim, type ObsForm,
} from '../state/identify';
import { workerTimesRunner } from '../worker/times-runner';
import type { TimesRunner } from '../worker/times-job';
import { readAll, writeSection, browserStore, type KeyValueStore } from '../state/persist';
import type { Identification } from '../core/attemptlog';
import { copyText } from './clipboard';
import { TYPING_PAUSE_MS, useLingering } from './use-lingering';
import { Card, Check, FieldGroup, NumberField, Segmented, TextField } from './controls';

const SECTION = 'identify';
const STAT_NAMES = ['HP', 'Atk', 'Def', 'SpA', 'SpD', 'Spe'] as const;
const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
const SHOWN_TIMES = 3;

type ObsPatch = Partial<ObsForm> | ((o: ObsForm) => Partial<ObsForm>);

function ObservationCard(props: { n: number; value: ObsForm; onChange: (patch: ObsPatch) => void; onRemove?: () => void }) {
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
            {NATURES.map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </div>
      </FieldGroup>
      <div class="group-title">Stats <span class="mute">as shown in the game (leave 0 until entered)</span></div>
      <FieldGroup id={`${id}-stats`}>
        {STAT_NAMES.map((s, i) => <NumberField key={s} label={s} id={`${id}-stat-${s}`} narrow value={o.stats[i]!} min={0} max={999} onChange={(v) => setAt('stats', i, v)} />)}
      </FieldGroup>
      <div class="group-title">EVs <span class="mute">0 unless you trained it</span></div>
      <FieldGroup id={`${id}-evs`}>
        {STAT_NAMES.map((s, i) => <NumberField key={s} label={`${s} EV`} id={`${id}-ev-${s}`} narrow value={o.evs[i]!} min={0} max={255} onChange={(v) => setAt('evs', i, v)} />)}
      </FieldGroup>
    </fieldset>
  );
}

/** The Identify tab: which seeds could have produced this Jirachi, and does the aimed seed fit. */
export function Identify(props: {
  store?: KeyValueStore | undefined; character: Character; hasIds: boolean; lastAim: LastAim | null;
  /** Computes the play times. Tests pass the sliced runner. */
  timesRunner?: TimesRunner;
  /** Adds the result to the attempt log. `aim` is the Run's last aim when that is what was used. */
  onAddLog?: (found: Identification, aim: LastAim | null) => { attached: boolean };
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
      // The nature is on the Pokémon's summary screen, so it is always known and always required.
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
  const near = useMemo(() => (aim === null || listed.length === 0 ? null : nearTarget(listed, aim, s.window)), [aim, listed, s.window]);

  // Play times need the Run's TID and SID. The options stay as set; "every option" can take a few seconds.
  const [times, setTimes] = useState<{ seeds: Set<number>; list: PlayTime[] } | null>(null);
  const [timesError, setTimesError] = useState<string | null>(null);
  const [timesProgress, setTimesProgress] = useState(0);
  const charKey = JSON.stringify(props.character); // a new but equal character must not restart the scan
  const scanSetup = `${charKey}|${props.hasIds}|${s.tune}`;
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
      { character: props.character, seeds, tune: s.tune, limitPerSeed: 50 },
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

  const preview = (c: (typeof listed)[number]) => statsAt(c.ivs, NO_EVS, natureIndex(c.nature), s.previewLevel).join('/');
  const copy = async () => {
    const lines = listed.map((c) => `${hex4(c.seed)} ${c.nature} ${c.berry} ${c.ivs.join('/')}`);
    setNote((await copyText(lines.join('\n'))) ? `Copied ${lines.length} candidates.` : 'Copy failed: select the table and copy by hand.');
  };

  const addToLog = () => {
    if (!props.onAddLog) return;
    const found: Identification = {
      candidates: listed.length, window: s.window, supported: near?.supported ?? false,
      nearestSeed: near?.nearest?.spread.seed ?? null, nearestDistance: near?.nearest?.distance ?? null, level: entered[0]?.level ?? null,
    };
    const r = props.onAddLog(found, aimFromRun ? props.lastAim : null);
    setNote(r.attached ? 'Added to the attempt with this aim. See the Log tab.' : 'Added to the log as a new entry. See the Log tab.');
  };

  return (
    <div class="two">
      <div>
        {s.observations.map((o, i) => (
          <ObservationCard key={i} n={i + 1} value={o} onChange={(p) => setObs(i, p)}
            {...(i > 0 ? { onRemove: () => set({ observations: s.observations.filter((_, j) => j !== i) }) } : {})} />
        ))}
        {s.observations.length < MAX_OBSERVATIONS ? (
          <button type="button" class="btn" onClick={() => set({ observations: [...s.observations, { ...emptyObservation(), level: Math.min(100, s.previewLevel), nature: s.observations[0]?.nature ?? '' }] })}>+ add a second observation (same Jirachi, another level)</button>
        ) : null}
        <Card title="Held berry">
          <Segmented<'any' | Berry> label="Keep only" name="id-berry" value={s.berry} onChange={(berry) => set({ berry })}
            options={[{ value: 'any', label: 'Any' }, { value: 'Salac', label: 'Salac' }, { value: 'Ganlon', label: 'Ganlon' }]} />
          <p class="mute small">The berry rule comes from a forum post and fits the owner's Jirachi, but it is not checked against the game's code. Use it as a filter, not as proof.</p>
        </Card>
        <Card title="Aimed seed">
          <FieldGroup id="id-aimrow">
            <TextField id="id-aim" label="Seed (hex)" class="narrow" maxLength={4} placeholder={props.lastAim ? hex4(props.lastAim.seed) : 'F500'} value={s.aim}
              error={aimBad ? 'A seed is 4 hex digits, 0 to 9 and A to F.' : null} errorLabel=""
              onInput={(v) => set({ aim: v.toUpperCase() })} />
            <NumberField label="Near window (frames)" id="id-window" narrow value={s.window} min={0} max={1000} onChange={(window) => set({ window })} />
          </FieldGroup>
          <p class="mute small" data-testid="aim-source">
            {aim === null ? 'No aimed seed yet. Arm a Run, or type the seed you aimed at.'
              : aimFromRun ? `Using ${hex4(aim)}, the last armed target${props.lastAim ? ` (${formatPlayTime(props.lastAim.frames)})` : ''}. Type a seed to use another.`
                : `Using ${hex4(aim)} (typed).`}
          </p>
        </Card>
      </div>
      <div>
        <Card title="Candidates" aside={<span class="mono" data-testid="candidate-count">{entered.length === 0 || problemShown ? '' : `${all.length} · Salac ${salac} · Ganlon ${ganlon}`}</span>}>
          {problemShown ? <p class="notice" role="alert">{problemShown}</p> : null}
          {entered.length === 0 && !problemShown ? <p class="mute">Enter the stats of the Jirachi to list the seeds that could have made it.</p> : null}
          {entered.length > 0 && !problemShown && all.length === 0 ? <p class="notice" role="status" data-testid="none">No seed gives these stats. Check each number, the level and the EVs.</p> : null}
          {entered.length > 0 && !problemShown && all.length > 0 ? (
            <>
              {near ? (
                <p data-testid="near-status">
                  {near.supported ? <><span class="tag ok">supported</span>{' '}</> : null}
                  {near.supported
                    ? <>{near.within.length === 1 ? 'A candidate is' : `${near.within.length} candidates are`} within {near.window} of {hex4(aim!)}: {near.within.map((w) => `${hex4(w.spread.seed)} (${w.distance})`).join(', ')}.</>
                    : <>No candidate is within {near.window} of {hex4(aim!)}. The nearest is {near.nearest ? `${hex4(near.nearest.spread.seed)}, ${near.nearest.distance} away` : 'none'}.</>}
                  {' '}<span data-testid="luck">Chance that a miss lands on one of the {listed.length} candidates by luck: <b>{pct(near.luck)}</b> ({listed.length} × {2 * near.window + 1} / 65,536).</span>
                </p>
              ) : null}
              {s.observations.length < MAX_OBSERVATIONS ? <p class="mute small">Several seeds can share the same stats. A second observation at another level separates them.</p> : null}
              <FieldGroup id="id-previewrow">
                <NumberField label="Show stats at level" id="id-preview" narrow value={s.previewLevel} min={1} max={100} onChange={(previewLevel) => set({ previewLevel })} />
                <Check label="Play times with option changes (a few seconds)" checked={s.tune} onChange={(tune) => set({ tune })} />
              </FieldGroup>
              <div class="table-wrap" tabIndex={0} role="region" aria-label="Candidates">
                <table data-testid="candidates">
                  <thead>
                    <tr><th class="m">Seed</th><th>Nature</th><th>Berry</th><th>Shiny</th><th class="m">IVs</th><th class="m">At level {s.previewLevel}</th><th>Play time for this character</th></tr>
                  </thead>
                  <tbody>
                    {listed.map((c) => {
                      const ts = timesBySeed.get(c.seed) ?? [];
                      return (
                        <tr key={c.seed} class={near?.within.some((w) => w.spread.seed === c.seed) ? 'sel' : ''}>
                          <td class="m">{hex4(c.seed)}</td><td>{c.nature}</td><td>{c.berry}</td><td>{c.shiny ? 'yes' : '-'}</td>
                          <td class="m">{c.ivs.join('/')}</td><td class="m">{preview(c)}</td>
                          <td class="m">
                            {!props.hasIds ? <span class="mute">needs the TID</span> : timesError !== null ? <span class="mute" title={timesError}>failed</span> : times === null || !times.seeds.has(c.seed) ? <span class="mute">{s.tune && timesProgress > 0 ? `${Math.floor(timesProgress * 100)}%` : '...'}</span>
                              : ts.length === 0 ? <span class="mute">none</span>
                                : <>{ts.slice(0, SHOWN_TIMES).map((t) => formatPlayTime(t.frames) + (t.changes.length ? ` (${t.changes.length} changes)` : '')).join(', ')}{ts.length > SHOWN_TIMES ? ` +${ts.length - SHOWN_TIMES}` : ''}</>}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <p class="mute small">Play times are for the Run's character ({props.character.name || 'no name'}, {props.character.starter}, {props.character.clock}, the options in Settings{props.hasIds ? `, TID ${props.character.tid} SID ${props.character.sid}` : ', TID not known yet'}). They show when a save would give each seed, so a candidate can be compared with when the save was really made.</p>
              <div class="row">
                <button type="button" class="btn" onClick={copy}>Copy</button>
                {props.onAddLog ? <button type="button" class="btn" onClick={addToLog}>Add to log</button> : null}
                {note ? <span class="mute small" role="status">{note}</span> : null}
              </div>
            </>
          ) : null}
        </Card>
      </div>
    </div>
  );
}
