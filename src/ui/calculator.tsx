import { useEffect, useMemo, useState } from 'preact/hooks';
import {
  MAX_FRAMES, checksumAt, hex4, playTimeFrames, type ButtonMode, type Character, type Clock, type Gender, type Sound,
  type Starter, type TextSpeed, type BattleScene, type BattleStyle,
} from '../core/checksum';
import { DEFAULT_CALCULATOR, MAX_RANGE, parseCalculator, type CalculatorState } from '../state/calculator';
import { browserStore, readAll, writeSection, type KeyValueStore } from '../state/persist';
import { Card, Check, FieldGroup, NumberField, Segmented, Stepper } from './controls';
import { NameKeypad } from './name-keypad';
import { ResultsTable } from './results-table';
import { plural } from './plural';
import { FrameOffsetBox } from './frame-offset-box';
import { TargetFinder } from './target-finder';
import { applyVariant, isShinySeed, type ShinyTarget } from '../core/shiny';
import { chunkedRunner } from '../worker/chunked-runner';
import type { Runner } from '../worker/protocol';
import type { PlanConstants } from '../core/flowplan';

const SECTION = 'calculator';
const opts = <T extends string>(...pairs: [T, string?][]) => pairs.map(([value, label]) => ({ value, label: label ?? value }));

/** "name, TID, SID or play time". */
const orList = (x: string[]) => (x.length > 1 ? `${x.slice(0, -1).join(', ')} or ${x[x.length - 1]}` : x.join(''));

const shortTime = (j: number) =>
  `${Math.floor(j / 3600)}m${String(Math.floor(j / 60) % 60).padStart(2, '0')}s${String(j % 60).padStart(2, '0')}f`;

/** What the Run tab offers the Calculator. */
export interface RunLink {
  character: Character;
  /** The play time of the last armed target, in frames, or null before any Run was armed. */
  aimFrames: number | null;
  idFrame: number | null;
  /** Why "Use in Run" is unavailable, or null. */
  useBlocked: string | null;
  onUse: (c: Character) => void;
}

export function Calculator(props: { store?: KeyValueStore | undefined; runner?: Runner; run?: RunLink; plan?: PlanConstants }) {
  const store = props.store ?? browserStore();
  const [initial] = useState(() => {
    const loaded = readAll(store);
    return { state: parseCalculator(loaded.data[SECTION]), problem: loaded.problem };
  });
  const [state, setState] = useState<CalculatorState>(initial.state);
  const c = state.character;
  const set = (patch: Partial<Character>) => setState((s) => ({ ...s, character: { ...s.character, ...patch } }));

  useEffect(() => { writeSection(store, SECTION, state); }, [state, store]);

  // What "Use in Run" last copied. Its note stays only while the working copy and the Run plan both still match it.
  const planKey = (x: Character) => JSON.stringify([x.name, x.gender, x.starter, x.clock]);
  const [used, setUsed] = useState<string | null>(null);
  const usedShown = used !== null && props.run !== undefined && used === planKey(c) && used === planKey(props.run.character);

  // What "Load from Run" said, shown until the working copy is edited.
  const copyKey = (x: CalculatorState) => JSON.stringify([x.character, x.idFrame, x.minutes, x.seconds, x.frames]);
  const [loaded, setLoaded] = useState<{ key: string; text: string } | null>(null);
  const note = usedShown ? 'Copied to the Run plan.' : loaded !== null && loaded.key === copyKey(state) ? loaded.text : '';
  const loadFromRun = (r: RunLink) => {
    // The TID and SID are only the Run's once a frame has been picked, and a Run with no name yet must not blank this one.
    const { name, tid, sid, ...rest } = r.character;
    const next: CalculatorState = {
      ...state, character: { ...state.character, ...rest, ...(name === '' ? {} : { name }), ...(r.idFrame === null ? {} : { tid, sid }) }, idFrame: r.idFrame ?? state.idFrame,
      ...(r.aimFrames === null ? {} : { minutes: Math.floor(r.aimFrames / 3600), seconds: Math.floor(r.aimFrames / 60) % 60, frames: r.aimFrames % 60 }),
    };
    const kept = [...(name === '' ? ['name'] : []), ...(r.idFrame === null ? ['TID', 'SID'] : []), ...(r.aimFrames === null ? ['play time'] : [])];
    const text = kept.length === 0 ? 'Loaded from the Run.' : `Loaded from the Run. No ${orList(kept)} there yet, so yours ${kept.length === 1 ? 'was' : 'were'} kept.`;
    setState(next);
    setUsed(null);
    setLoaded({ key: copyKey(next), text });
  };

  const frames = playTimeFrames(state.minutes, state.seconds, state.frames);
  const seed = useMemo(() => checksumAt(c, frames), [c, frames]);
  const checksum = hex4(seed);
  const useTarget = (t: ShinyTarget) =>
    setState((s) => ({
      ...s, character: applyVariant(s.character, t.variant),
      minutes: Math.floor(t.frames / 3600), seconds: Math.floor(t.frames / 60) % 60, frames: t.frames % 60,
    }));

  return (
    <>
    <p class="notice" data-testid="calculator-note">This is an English reproduction of rschecksum, a Japanese Windows application released by ginzaru in 2014 for working out WISHMKR Jirachi seeds. Using this is not necessary for anything on the Run or Identify tabs.</p>
    <div class="two even">
      <div>
        {initial.problem ? <p class="notice" role="alert">{initial.problem} Defaults are shown.</p> : null}
        {props.run ? (
          <div class="card working-copy">
            <span class="wc-label"><b>Working copy</b> (separate from the character on the Run tab)</span>
            <div class="wc-actions">
              <button type="button" class="btn" onClick={() => loadFromRun(props.run!)}>Load from Run</button>
              <button type="button" class="btn" disabled={props.run.useBlocked !== null} title={props.run.useBlocked ?? 'Copy name, gender, starter, and clock to the Run plan'}
                onClick={() => { props.run!.onUse(c); setUsed(planKey(c)); setLoaded(null); }}>Use in Run</button>
            </div>
            <small class="mute" role="status">{note}</small>
            {props.run.useBlocked ? <small class="mute">{props.run.useBlocked}</small> : null}
          </div>
        ) : null}
        <Card title="Name">
          <NameKeypad name={c.name} onChange={(name) => set({ name })} />
        </Card>
        <Card title="Identity">
          <FieldGroup id="calc-ids">
            <Segmented<Gender> label="Gender" name="gender" value={c.gender} options={opts(['Boy'], ['Girl'])} onChange={(gender) => set({ gender })} />
            <NumberField label="TID" value={c.tid} min={0} max={65535} onChange={(tid) => set({ tid })} />
            <NumberField label="SID" value={c.sid} min={0} max={65535} onChange={(sid) => set({ sid })} />
          </FieldGroup>
          <div class="row">
            <Segmented<Starter> label="Starter" name="starter" value={c.starter} options={opts(['Treecko'], ['Torchic'], ['Mudkip'])} onChange={(starter) => set({ starter })} />
            <Segmented<Clock> label="Room clock" name="clock" value={c.clock} options={opts<Clock>(['XX:00'], ['XX:01-59'], ['00:00'])} onChange={(clock) => set({ clock })} />
          </div>
          <fieldset class="field">
            <legend>Pokemon encountered</legend>
            <div class="check-grid">
              <Check label="Zigzagoon" checked={c.seenZigzagoon} onChange={(seenZigzagoon) => set({ seenZigzagoon })} />
              <Check label="Wurmple" checked={c.seenWurmple} onChange={(seenWurmple) => set({ seenWurmple })} />
              <Check label="Wingull" checked={c.seenWingull} onChange={(seenWingull) => set({ seenWingull })} />
            </div>
          </fieldset>
        </Card>
        <Card title="Options">
          <div class="row">
            <Segmented<TextSpeed> label="Text speed" name="textSpeed" value={c.textSpeed} options={opts(['Slow'], ['Mid'], ['Fast'])} onChange={(textSpeed) => set({ textSpeed })} />
            <Segmented<BattleScene> label="Battle scene" name="battleScene" value={c.battleScene} options={opts(['On'], ['Off'])} onChange={(battleScene) => set({ battleScene })} />
            <Segmented<BattleStyle> label="Battle style" name="battleStyle" value={c.battleStyle} options={opts(['Shift'], ['Set'])} onChange={(battleStyle) => set({ battleStyle })} />
          </div>
          <div class="row">
            <Segmented<Sound> label="Sound" name="sound" value={c.sound} options={opts(['Mono'], ['Stereo'])} onChange={(sound) => set({ sound })} />
            <Segmented<ButtonMode> label="Button mode" name="buttonMode" value={c.buttonMode} options={opts(['Normal'], ['LR'], ['L=A'])} onChange={(buttonMode) => set({ buttonMode })} />
            <Stepper label="Frame type" value={c.frameType} min={1} max={20} onChange={(frameType) => set({ frameType })} />
          </div>
        </Card>
        <Card title="Play time">
          <FieldGroup id="calc-time">
            <NumberField label="Minutes" value={state.minutes} min={0} max={59} narrow onChange={(minutes) => setState((s) => ({ ...s, minutes }))} />
            <NumberField label="Seconds" value={state.seconds} min={0} max={59} narrow onChange={(seconds) => setState((s) => ({ ...s, seconds }))} />
            <NumberField label="Frames" value={state.frames} min={0} max={59} narrow onChange={(f) => setState((s) => ({ ...s, frames: f }))} />
            <p class="mute small">= {frames.toLocaleString('en-US')} {plural(frames, 'frame')} (max {MAX_FRAMES.toLocaleString('en-US')})</p>
          </FieldGroup>
        </Card>
        <button type="button" class="btn" onClick={() => setState(DEFAULT_CALCULATOR)}>Reset to defaults</button>
      </div>

      <div>
        <Card title="Checksum">
          <div class="checksum" aria-label={`Checksum ${checksum} at ${shortTime(frames)}`}>
            <small>at {shortTime(frames)}</small>
            <output>{checksum}</output>
            {isShinySeed(seed) ? <span class="tag ok">shiny seed</span> : null}
          </div>
        </Card>
        <FrameOffsetBox playFrames={frames} idFrame={state.idFrame} onIdFrame={(idFrame) => setState((s) => ({ ...s, idFrame }))} {...(props.plan ? { plan: props.plan } : {})} />
        <Card title="Results around this play time">
          <NumberField label={`Range (rows on each side, max ${MAX_RANGE})`} value={state.range} min={0} max={MAX_RANGE} narrow onChange={(range) => setState((s) => ({ ...s, range }))} />
          <ResultsTable character={c} center={frames} range={state.range} />
        </Card>
      </div>
    </div>
    <TargetFinder character={c} inputs={state.finder} onInputs={(finder) => setState((s) => ({ ...s, finder }))}
      runner={props.runner ?? chunkedRunner} onUse={useTarget} />
    </>
  );
}
