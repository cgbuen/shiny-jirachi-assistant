import { useState } from 'preact/hooks';
import { Calculator } from './ui/calculator';
import { Timers } from './ui/timers';
import { Run } from './ui/run';
import { useRun } from './ui/use-run';
import { useCueSettings } from './ui/use-cue-settings';
import { useSettings } from './ui/use-settings';
import { Identify } from './ui/identify';
import { useLastAim } from './ui/use-last-aim';
import { Settings } from './ui/settings';
import { runCueSettings } from './state/settings';
import { prefersReducedMotion } from './cues/render';
import type { PlanRunner } from './worker/plan-job';
import type { Technique } from './core/planner';
import { browserStore, type KeyValueStore } from './state/persist';
import { identityLocked, choicesLocked, runCharacter } from './state/run';
import { workerRunner } from './worker/worker-runner';
import type { Runner } from './worker/protocol';

const TABS = [
  { id: 'run', label: 'Run' },
  { id: 'calculator', label: 'Calculator' },
  { id: 'identify', label: 'Identify' },
  { id: 'log', label: 'Log', todo: 'The attempt log arrives in Tasks 19 and 20.' },
  { id: 'timers', label: 'Timers' },
  { id: 'settings', label: 'Settings' },
] as const;
type TabId = (typeof TABS)[number]['id'];

export function App(props: { runner?: Runner; planRunner?: PlanRunner; technique?: Technique; store?: KeyValueStore | undefined; reducedMotion?: boolean } = {}) {
  const store = props.store ?? browserStore();
  const [tab, setTab] = useState<TabId>('run');
  const [run, dispatch] = useRun(store);
  const cue = useCueSettings(store);
  const settings = useSettings(store);
  const technique = props.technique ?? settings.technique;
  const lastAim = useLastAim(store, run, technique);
  const reduced = props.reducedMotion ?? prefersReducedMotion();
  // A flash rate above three a second needs the user's yes in Settings. Without it the Run shows the sweep bar only.
  const runCue = runCueSettings(settings.runCues, cue[0], reduced);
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
          {t.id === 'calculator' ? <Calculator store={store} plan={settings.plan} runner={props.runner ?? workerRunner} run={{
            character: runCharacter(run), idFrame: run.id?.frame ?? null, useBlocked: blocked,
            onUse: (c) => dispatch({ type: 'plan', patch: { name: c.name, gender: c.gender, starter: c.starter, clock: c.clock } }),
          }} /> : t.id === 'run' ? <Run state={run} dispatch={dispatch} cue={runCue} plan={settings.plan} cues={settings.runCues} technique={technique} {...(props.planRunner ? { runner: props.planRunner } : {})} {...(props.reducedMotion === undefined ? {} : { reducedMotion: props.reducedMotion })} /> : t.id === 'identify' ? <Identify store={store} lastAim={lastAim} hasIds={run.id !== null} character={{ ...runCharacter(run), ...technique.baseline }} /> : t.id === 'settings' ? <Settings settings={settings} cue={cue} reducedMotion={reduced} /> : t.id === 'timers' ? <Timers store={store} cue={cue} practice={{ runCues: settings.runCues, plan: settings.plan, onApplyBias: (biasFrames) => settings.setPlan({ biasFrames }) }} {...(props.reducedMotion === undefined ? {} : { reducedMotion: props.reducedMotion })} /> : 'todo' in t ? <p class="mute">{t.todo}</p> : null}
        </div>
      ))}
    </div>
  );
}
