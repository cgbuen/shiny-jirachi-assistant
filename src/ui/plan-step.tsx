import type { Clock, Gender, Starter } from '../core/checksum';
import { RIVAL_STARTER } from '../core/pathfinder';
import { choicesLocked, identityLocked, planReady, type RunAction, type RunState } from '../state/run';
import { Segmented } from './controls';
import { NameKeypad } from './name-keypad';

const GENDERS = [{ value: 'Boy', label: 'Boy' }, { value: 'Girl', label: 'Girl' }] as const;
const STARTER_OPTS = (['Treecko', 'Torchic', 'Mudkip'] as const).map((v) => ({ value: v, label: v }));
const CLOCK_OPTS = [
  { value: 'XX:00', label: 'XX:00 (no change)' }, { value: 'XX:01-59', label: 'XX:01-59 (nudge)' }, { value: '00:00', label: '00:00' },
] as const;

/** Plan: only name, gender, starter and clock. The rest is decided later. */
export function PlanForm(props: { state: RunState; dispatch: (a: RunAction) => void; confirmLabel: string }) {
  const { state, dispatch } = props;
  const p = state.plan;
  const idLocked = identityLocked(state);
  const picksLocked = choicesLocked(state);
  return (
    <>
      <p class="mute">Decide these before you power on. Nothing else is needed yet: encounters and options come later.</p>
      <div class="two">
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
            <span class="lbl">Name <span class="mute">(7 characters max, keypad only) {idLocked ? '' : '· locked in the game once the TID exists'}</span></span>
            {idLocked
              ? <p><span aria-hidden="true">🔒</span> <output class="namebox" aria-label={`Name: ${p.name}`}>{p.name}</output></p>
              : <NameKeypad name={p.name} onChange={(name) => dispatch({ type: 'plan', patch: { name } })} />}
          </div>
        </div>
        <div>
          {picksLocked
            ? <p><span aria-hidden="true">🔒</span> Starter: <b>{p.starter}</b> · Clock: <b>{p.clock}</b> <span class="mute">Locked: armed.</span></p>
            : (
              <>
                <Segmented<Clock> label="Preferred room clock · fixed in the game once set, after TID generation" name="run-clock" value={p.clock} options={CLOCK_OPTS} onChange={(clock) => dispatch({ type: 'plan', patch: { clock } })} />
                <Segmented<Starter> label="Preferred starter · fixed in the game when chosen, after TID generation" name="run-starter" value={p.starter} options={STARTER_OPTS} onChange={(starter) => dispatch({ type: 'plan', patch: { starter } })} />
              </>
            )}
        </div>
      </div>
      <div class="row center">
        <button type="button" class="btn primary" disabled={!planReady(p)} onClick={() => dispatch({ type: 'confirmPlan' })}>{props.confirmLabel}</button>
        {!planReady(p) && <span class="mute small">Enter a name first.</span>}
      </div>
    </>
  );
}
