import type { Clock, Gender, Starter } from '../core/checksum';
import { choicesLocked, identityLocked, planReady, type RunAction, type RunState } from '../state/run';
import { SEEDS_BY_NATURE, desiredSummary, natureOf } from '../core/desired';
import { SHINY_SEEDS } from '../core/shiny';
import { Check, Segmented } from './controls';
import { NameKeypad } from './name-keypad';

const GENDERS = [{ value: 'Boy', label: 'Boy' }, { value: 'Girl', label: 'Girl' }] as const;
const STARTER_OPTS = (['Treecko', 'Torchic', 'Mudkip'] as const).map((v) => ({ value: v, label: v }));
const CLOCK_OPTS = [
  { value: 'XX:00', label: 'XX:00' }, { value: 'XX:01-59', label: 'XX:01-59' }, { value: '00:00', label: '00:00' },
] as const;

/** Desired natures (SPEC 5.4d): closed by default, with the choice in its summary so a saved one is never hidden. */
function DesiredNatures(props: { natures: readonly number[]; onChange: (natures: readonly number[]) => void }) {
  const toggle = (seed: number, on: boolean) => props.onChange(SHINY_SEEDS.filter((s) => (s === seed ? on : props.natures.includes(s))));
  return (
    <details class="desired" data-testid="desired-natures">
      <summary>Desired natures: {desiredSummary(props.natures)}</summary>
      <div class="stack tight">
        <p class="mute small">Fewer natures means fewer targets. You may have to switch starter or clock, accept more risk, or start over.</p>
        <div class="row">
          <button type="button" class="btn link" onClick={() => props.onChange(SHINY_SEEDS)}>All</button>
          <button type="button" class="btn link" onClick={() => props.onChange([])}>None</button>
        </div>
        <div class="nature-grid" role="group" aria-label="Desired natures">
          {SEEDS_BY_NATURE.map((seed) => <Check key={seed} label={natureOf(seed)} checked={props.natures.includes(seed)} onChange={(on) => toggle(seed, on)} />)}
        </div>
      </div>
    </details>
  );
}

/** Plan: name, gender, starter, clock and desired natures. The rest is decided later. */
export function PlanForm(props: { state: RunState; dispatch: (a: RunAction) => void; confirmLabel: string }) {
  const { state, dispatch } = props;
  const p = state.plan;
  const idLocked = identityLocked(state);
  const picksLocked = choicesLocked(state);
  return (
    <>
      <p class="mute">Decide these before you power on/soft reset.</p>
      <div class="two even">
        <div>
          <div class="field">
          {idLocked
            ? <div>
                <span class="lbl">Gender</span>
                <p><span aria-hidden="true">🔒</span> {p.gender}</p>
              </div>
            : <Segmented<Gender> label="Gender · locked in the game once the TID exists" name="run-gender" value={p.gender} options={GENDERS} onChange={(gender) => dispatch({ type: 'plan', patch: { gender } })} />}
          </div>
          <div class="field">
            <span class="lbl">Name <span class="mute">{idLocked ? '' : '· locked in the game once the TID exists'}</span></span>
            {idLocked
              ? <p><span aria-hidden="true">🔒</span> <output class="namebox" aria-label={`Name: ${p.name}`}>{p.name}</output></p>
              : <NameKeypad name={p.name} onChange={(name) => dispatch({ type: 'plan', patch: { name } })} />}
          </div>
        </div>
        <div>
          {picksLocked
            ? <p><span aria-hidden="true">🔒</span> Starter: <b>{p.starter}</b> · Clock: <b>{p.clock}</b> <span class="mute">Locked: committed.</span></p>
            : (
              <>
                <Segmented<Clock> label="Preferred room clock · fixed in the game once set, after TID generation" name="run-clock" value={p.clock} options={CLOCK_OPTS} onChange={(clock) => dispatch({ type: 'plan', patch: { clock } })} />
                <Segmented<Starter> label="Preferred starter · fixed in the game when chosen, after TID generation" name="run-starter" value={p.starter} options={STARTER_OPTS} onChange={(starter) => dispatch({ type: 'plan', patch: { starter } })} />
                <DesiredNatures natures={p.natures} onChange={(natures) => dispatch({ type: 'plan', patch: { natures } })} />
              </>
            )}
        </div>
      </div>
      <div class="row center">
        <button type="button" class="btn primary" disabled={!planReady(p)} onClick={() => dispatch({ type: 'confirmPlan' })}>{props.confirmLabel}</button>
        {!planReady(p) && <span class="mute small">{Array.from(p.name).length === 0 ? 'Enter a name first.' : 'Tick at least one desired nature.'}</span>}
      </div>
    </>
  );
}
