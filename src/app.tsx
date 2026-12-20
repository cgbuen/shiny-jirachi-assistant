import { useState } from 'preact/hooks';
import { Calculator } from './ui/calculator';
import { Timers } from './ui/timers';
import { Run } from './ui/run';
import { useRun } from './ui/use-run';
import { useCueSettings } from './ui/use-cue-settings';
import type { PlanRunner } from './worker/plan-job';
import type { Technique } from './core/planner';
import { browserStore, type KeyValueStore } from './state/persist';
import { identityLocked, choicesLocked, runCharacter } from './state/run';
import { workerRunner } from './worker/worker-runner';
import type { Runner } from './worker/protocol';

const TABS = [
  { id: 'run', label: 'Run' },
  { id: 'calculator', label: 'Calculator' },
  { id: 'identify', label: 'Identify', todo: 'The Jirachi identifier arrives in Tasks 16 to 18.' },
  { id: 'log', label: 'Log', todo: 'The attempt log arrives in Tasks 19 and 20.' },
  { id: 'timers', label: 'Timers' },
  { id: 'settings', label: 'Settings', todo: 'Settings arrive in Task 14.' },
] as const;
type TabId = (typeof TABS)[number]['id'];

export function App(props: { runner?: Runner; planRunner?: PlanRunner; technique?: Technique; store?: KeyValueStore | undefined; reducedMotion?: boolean } = {}) {
  const store = props.store ?? browserStore();
  const [tab, setTab] = useState<TabId>('run');
  const [run, dispatch] = useRun(store);
  const cue = useCueSettings(store);
  const blocked = identityLocked(run)
    ? 'Name and gender are locked in the Run: the TID exists.'
    : choicesLocked(run) ? 'The Run is armed.' : null;
  return (
    <div class="app">
      <header class="titlebar">
        <strong>Jirachi Toolkit</strong>
        <span class="pill" title="Changes once the attempt log can confirm the checksum model">Model: Unconfirmed</span>
      </header>
      <div class="tabs" role="tablist" aria-label="Sections">
        {TABS.map((t) => (
          <button key={t.id} type="button" role="tab" id={`tab-${t.id}`} class={[t.id === tab ? 'tab on' : 'tab', run.armed && t.id !== 'run' ? 'dim' : ''].join(' ').trim()}
            disabled={run.armed && t.id !== 'run'} aria-selected={t.id === tab} aria-controls={`panel-${t.id}`} onClick={() => setTab(t.id)}>
            {t.label}
          </button>
        ))}
      </div>
      {TABS.map((t) => (
        <div key={t.id} role="tabpanel" id={`panel-${t.id}`} aria-labelledby={`tab-${t.id}`} hidden={t.id !== tab} class="body">
          {t.id === 'calculator' ? <Calculator store={store} runner={props.runner ?? workerRunner} run={{
            character: runCharacter(run), idFrame: run.id?.frame ?? null, useBlocked: blocked,
            onUse: (c) => dispatch({ type: 'plan', patch: { name: c.name, gender: c.gender, starter: c.starter, clock: c.clock } }),
          }} /> : t.id === 'run' ? <Run state={run} dispatch={dispatch} cue={cue[0]} {...(props.technique ? { technique: props.technique } : {})} {...(props.planRunner ? { runner: props.planRunner } : {})} {...(props.reducedMotion === undefined ? {} : { reducedMotion: props.reducedMotion })} /> : t.id === 'timers' ? <Timers store={store} cue={cue} {...(props.reducedMotion === undefined ? {} : { reducedMotion: props.reducedMotion })} /> : 'todo' in t ? <p class="mute">{t.todo}</p> : null}
        </div>
      ))}
    </div>
  );
}
