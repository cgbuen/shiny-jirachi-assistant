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
      <p class="mute" style={{ marginTop: 0 }}>Decide these before you power on. Nothing else is needed yet: encounters and options come later.</p>
      <div class="two">
        <div>
          <div class="field">
            <span class="lbl">Name <span class="mute">(7 characters max, keypad only) {idLocked ? '' : '· locked in the game once the TID exists'}</span></span>
            {idLocked
              ? <p class="lockline"><span aria-hidden="true">🔒</span> <output class="namebox" aria-label={`Name: ${p.name}`}>{p.name}</output> <span class="mute">Locked: the TID exists, so the game has this name.</span></p>
              : <NameKeypad name={p.name} onChange={(name) => dispatch({ type: 'plan', patch: { name } })} />}
          </div>
          {idLocked
            ? <p class="lockline"><span aria-hidden="true">🔒</span> Gender: <b>{p.gender}</b> <span class="mute">Locked.</span></p>
            : <Segmented<Gender> label="Gender · locked in the game once the TID exists" name="run-gender" value={p.gender} options={GENDERS} onChange={(gender) => dispatch({ type: 'plan', patch: { gender } })} />}
        </div>
        <div>
          {picksLocked
            ? <p class="lockline"><span aria-hidden="true">🔒</span> Starter: <b>{p.starter}</b> · Clock: <b>{p.clock}</b> <span class="mute">Locked: armed.</span></p>
            : (
              <>
                <Segmented<Starter> label="Preferred starter · fixed in the game when chosen" name="run-starter" value={p.starter} options={STARTER_OPTS} onChange={(starter) => dispatch({ type: 'plan', patch: { starter } })} />
                <p class="mute small" data-testid="rival">Rival takes {RIVAL_STARTER[p.starter]} (derived). Mudkip: easier rival fight. Torchic is the default choice: just mash A.</p>
                <Segmented<Clock> label="Preferred clock · fixed in the game once set" name="run-clock" value={p.clock} options={CLOCK_OPTS} onChange={(clock) => dispatch({ type: 'plan', patch: { clock } })} />
                <p class="mute small">00:00 is hard to set exactly, but allowed.</p>
              </>
            )}
        </div>
      </div>
      <button type="button" class="btn primary" disabled={!planReady(p)} onClick={() => dispatch({ type: 'confirmPlan' })}>{props.confirmLabel}</button>
      {!planReady(p) && <span class="mute small"> Enter a name first.</span>}
    </>
  );
}
