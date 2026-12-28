import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import logo from './assets/logo.png';
import { About, HowItWorks } from './ui/about';
import { Calculator } from './ui/calculator';
import { NewHere } from './ui/new-here';
import { Run } from './ui/run';
import { useRun } from './ui/use-run';
import { useRunAnnouncement } from './ui/announce';
import { useCueSettings } from './ui/use-cue-settings';
import { useSettings } from './ui/use-settings';
import { Identify } from './ui/identify';
import { Log } from './ui/log';
import { useAttemptLog } from './ui/use-log';
import { attachIdentification, standaloneAttempt } from './state/log';
import { useLastAim } from './ui/use-last-aim';
import { useLastIds } from './ui/use-last-ids';
import { Settings } from './ui/settings';
import { runCueSettings } from './state/settings';
import { prefersReducedMotion } from './cues/render';
import type { PlanRunner } from './worker/plan-job';
import type { Technique } from './core/planner';
import type { Character } from './core/checksum';
import { browserStore, type KeyValueStore } from './state/persist';
import { identityLocked, choicesLocked, runCharacter, tabsLocked } from './state/run';
import { workerRunner } from './worker/worker-runner';
import type { Runner } from './worker/protocol';

const TABS = [
  { id: 'run', label: 'Run' },
  { id: 'identify', label: 'Identify' },
  { id: 'log', label: 'Log' },
  { id: 'calculator', label: 'Calculator' },
  { id: 'settings', label: 'Settings' },
  { id: 'about', label: 'About' },
  { id: 'how', label: 'How it works' },
] as const;
type TabId = (typeof TABS)[number]['id'];

// The tab lives in the URL hash (#identify) so a refresh, back and forward, and shared links keep it.
function tabFromHash(): TabId {
  const id = window.location.hash.slice(1);
  return TABS.find(t => t.id === id)?.id ?? 'run';
}

/** The skip link focuses the content itself: its href would change the hash, which holds the open tab. */
function skipToMain(e: Event) {
  e.preventDefault();
  document.getElementById('main')?.focus();
}

/** Arrow keys, Home and End move between the enabled tabs (the tab pattern), and the tab moved to is opened. */
function nextTabId(key: string, from: TabId, enabled: TabId[]): TabId | null {
  const i = enabled.indexOf(from);
  if (i < 0 || enabled.length === 0) return null;
  if (key === 'ArrowRight') return enabled[(i + 1) % enabled.length]!;
  if (key === 'ArrowLeft') return enabled[(i - 1 + enabled.length) % enabled.length]!;
  if (key === 'Home') return enabled[0]!;
  if (key === 'End') return enabled[enabled.length - 1]!;
  return null;
}

export function App(props: { runner?: Runner; planRunner?: PlanRunner; technique?: Technique; store?: KeyValueStore | undefined; reducedMotion?: boolean } = {}) {
  const store = props.store ?? browserStore();
  const [chosen, setChosen] = useState<TabId>(tabFromHash);
  useEffect(() => {
    const onHash = () => setChosen(tabFromHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  const setTab = (id: TabId) => {
    setChosen(id);
    if (tabFromHash() !== id) window.location.hash = id;
  };
  const [run, dispatch] = useRun(store);
  const announcement = useRunAnnouncement(run);
  const cue = useCueSettings(store);
  const settings = useSettings(store, cue[0].mode);
  const technique = props.technique ?? settings.technique;
  const lastAim = useLastAim(store, run, { bias: settings.plan.biasFrames, mode: cue[0].mode });
  // The live Run's ids when it has them, otherwise those of the last Run (kept after Start over and after a finished Run).
  const lastIds = useLastIds(store, run);
  const ids = run.id ?? lastIds;
  const log = useAttemptLog(store);
  const context = () => ({ plan: settings.plan, cue: cue[0], runCues: settings.runCues, now: Date.now() });
  const reduced = props.reducedMotion ?? prefersReducedMotion();
  // A flash rate above three a second needs the user's yes in Settings. Without it the Run shows the sweep bar only.
  const runCue = runCueSettings(settings.runCues, cue[0], reduced);
  const blocked = identityLocked(run)
    ? 'Name and gender are locked in the Run: the TID exists.'
    : choicesLocked(run) ? 'The Run has committed to a target.' : null;
  // Once the stopwatch is running the console is running too, so the Run is the only tab until the armed timer ends or Start over.
  const locked = tabsLocked(run);
  // The hash is left alone while locked, so the chosen tab comes back when the Run ends.
  const tab: TabId = locked ? 'run' : chosen;
  const optional = props.reducedMotion === undefined ? {} : { reducedMotion: props.reducedMotion };
  // The Run's character with the options and encounters of the last armed target (what the nudge asked for), and the ids.
  const aimedCharacter: Character = {
    ...runCharacter(run), tid: ids?.tid ?? 0, sid: ids?.sid ?? 0,
    ...(lastAim ? { ...lastAim.options, seenZigzagoon: lastAim.seen.zigzagoon, seenWurmple: lastAim.seen.wurmple, seenWingull: lastAim.seen.wingull } : {}),
  };
  const panels: Record<TabId, () => ComponentChildren> = {
    run: () => <>
      {!tabsLocked(run) && <NewHere store={store} onOpenAbout={() => setTab('about')} />}
      <Run state={run} dispatch={dispatch} onLog={log.add} inLog={(id) => log.attempts.some((a) => a.id === id)} onIdentify={() => setTab('identify')} cue={runCue} plan={settings.plan} cues={settings.runCues} technique={technique}
      {...(props.planRunner ? { runner: props.planRunner } : {})} {...optional} />
    </>,
    calculator: () => <Calculator store={store} plan={settings.plan} runner={props.runner ?? workerRunner} run={{
      character: aimedCharacter, aimFrames: lastAim?.frames ?? null, idFrame: ids?.frame ?? null, useBlocked: blocked,
      onUse: (c) => dispatch({ type: 'plan', patch: { name: c.name, gender: c.gender, starter: c.starter, clock: c.clock } }),
    }} />,
    identify: () => <Identify store={store} lastAim={lastAim} bias={{ byMode: settings.biasByMode, apply: settings.setBiasFor }} hasIds={ids !== null} character={aimedCharacter} runKey={run.startedAt} finishedRun={run.finished ? run.startedAt : null} onOpenLog={() => setTab('log')}
      onAddLog={(found, aim, derived) => {
        const r = attachIdentification(log.attempts, found, aim, standaloneAttempt(run, context(), aim ?? (lastAim ? { options: lastAim.options, seen: lastAim.seen } : null), ids), derived);
        log.replaceAll(r.attempts);
        return { attached: r.attached, id: r.id };
      }} inLog={(id) => log.attempts.some((a) => a.id === id)} />,
    log: () => <Log log={log} bias={{ byMode: settings.biasByMode, apply: settings.setBiasFor }} />,
    settings: () => <Settings settings={settings} cue={cue} reducedMotion={reduced} />,
    about: () => <About />,
    how: () => <HowItWorks />,
  };
  return (
    <div class="app">
      <a class="skip-link" href="#main" onClick={skipToMain}>Skip to content</a>
      <header class="titlebar">
        <img class="logo" src={logo} alt="" width="63" height="44" />
        <h1>Shiny Jirachi RNG Manipulation Assistant</h1>
        <span class="sp" />
        {log.saveProblem ? <span class="tag warn" title={log.saveProblem}>log not saved</span> : null}
      </header>
      <div class="tabs" role="tablist" aria-label="Sections" onKeyDown={(e) => {
        const from = TABS.find((t) => `tab-${t.id}` === (e.target as HTMLElement).id);
        const to = from ? nextTabId(e.key, from.id, TABS.filter((t) => !locked || t.id === 'run').map((t) => t.id)) : null;
        if (!to) return;
        e.preventDefault();
        setTab(to);
        document.getElementById(`tab-${to}`)?.focus();
      }}>
        {TABS.map((t) => (
          <button key={t.id} type="button" role="tab" id={`tab-${t.id}`} class={[t.id === tab ? 'tab on' : 'tab', locked && t.id !== 'run' ? 'dim' : ''].join(' ').trim()}
            disabled={locked && t.id !== 'run'} aria-selected={t.id === tab} tabIndex={t.id === tab ? 0 : -1} aria-controls={`panel-${t.id}`} onClick={() => setTab(t.id)}>
            {t.label}
          </button>
        ))}
      </div>
      <main id="main" tabIndex={-1}>
        {TABS.map((t) => (
          <div key={t.id} role="tabpanel" id={`panel-${t.id}`} aria-labelledby={`tab-${t.id}`} hidden={t.id !== tab} class="body">
            <h2 class="sr-only">{t.label}</h2>
            {panels[t.id]()}
          </div>
        ))}
      </main>
      <div class="sr-only" role="status" data-testid="announcer">{announcement}</div>
    </div>
  );
}
