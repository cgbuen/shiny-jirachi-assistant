import { useState } from 'preact/hooks';
import { Calculator } from './ui/calculator';
import { CueTest } from './ui/cue-test';
import { workerRunner } from './worker/worker-runner';
import type { Runner } from './worker/protocol';

const TABS = [
  { id: 'run', label: 'Run', todo: 'The guided run screen arrives in Tasks 12 to 13a.' },
  { id: 'calculator', label: 'Calculator' },
  { id: 'identify', label: 'Identify', todo: 'The Jirachi identifier arrives in Tasks 16 to 18.' },
  { id: 'log', label: 'Log', todo: 'The attempt log arrives in Tasks 19 and 20.' },
  { id: 'timers', label: 'Timers' },
  { id: 'settings', label: 'Settings', todo: 'Settings arrive in Task 14.' },
] as const;
type TabId = (typeof TABS)[number]['id'];

export function App(props: { runner?: Runner } = {}) {
  // Starts on the Calculator until the Run tab exists (Task 12).
  const [tab, setTab] = useState<TabId>('calculator');
  return (
    <div class="app">
      <header class="titlebar">
        <strong>Jirachi Toolkit</strong>
        <span class="pill" title="Changes once the attempt log can confirm the checksum model">Model: Unconfirmed</span>
      </header>
      <div class="tabs" role="tablist" aria-label="Sections">
        {TABS.map((t) => (
          <button key={t.id} type="button" role="tab" id={`tab-${t.id}`} class={t.id === tab ? 'tab on' : 'tab'}
            aria-selected={t.id === tab} aria-controls={`panel-${t.id}`} onClick={() => setTab(t.id)}>
            {t.label}
          </button>
        ))}
      </div>
      {TABS.map((t) => (
        <div key={t.id} role="tabpanel" id={`panel-${t.id}`} aria-labelledby={`tab-${t.id}`} hidden={t.id !== tab} class="body">
          {t.id === 'calculator' ? <Calculator runner={props.runner ?? workerRunner} /> : t.id === 'timers' ? <><p class="mute">The manual timer arrives in Task 11 and Practice in Task 15.</p><CueTest /></> : 'todo' in t ? <p class="mute">{t.todo}</p> : null}
        </div>
      ))}
    </div>
  );
}
