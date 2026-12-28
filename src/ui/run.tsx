import type { ComponentChildren } from 'preact';
import { useMemo, useState } from 'preact/hooks';
import { formatPlayTime, hex4 } from '../core/checksum';
import { spreadOf } from '../core/jirachi';
import { planRowNatures } from '../core/desired';
import type { Attempt } from '../core/attemptlog';
import { DEFAULT_PLAN, type PlanConstants } from '../core/flowplan';
import { DEFAULT_TECHNIQUE, type Technique } from '../core/planner';
import { DEFAULT_CUES, flashEnabled, soundEnabled, type CueSettings } from '../cues/gating';
import { prefersReducedMotion } from '../cues/render';
import type { PlanRunner } from '../worker/plan-job';
import { workerPlanRunner } from '../worker/plan-runner';
import { ArmedView } from './armed-view';
import { ArmStep } from './run-arm';
import { TargetStep } from './run-target';
import { RUN_CUES, planReady, type RunAction, type RunCues, type RunState, type RunStep } from '../state/run';
import { targetSeeds } from '../state/run-aim';
import { LookupPanel } from './lookup-panel';
import { PlanForm } from './plan-step';
import { formatStopwatch, useNow } from './stopwatch';

const ORDER: readonly RunStep[] = ['plan', 'start', 'tid', 'target', 'arm'];

type Mode = 'active' | 'done' | 'locked';

function Step(props: { n: number; title: string; id: RunStep; mode: Mode; summary?: ComponentChildren; edit?: { label: string; onClick: () => void } | undefined; children?: ComponentChildren }) {
  const mark = props.mode === 'done' ? '✓' : String(props.n);
  return (
    <section class={`step ${props.mode}`} aria-label={props.title} data-step={props.id}>
      <div class="step-head">
        <span class="n" aria-hidden="true">{mark}</span>
        <h3>{props.title}</h3>
        <span class="sum">{props.mode === 'locked' ? 'locked' : props.summary}</span>
        {props.edit && <button type="button" class="btn link" onClick={props.edit.onClick}>{props.edit.label}</button>}
      </div>
      {props.mode === 'active' && props.children ? <div class="step-body">{props.children}</div> : null}
    </section>
  );
}

const SEEDS_SHOWN = 3;

/** The guided Run screen, first half: Plan, Start and TID (Target and Arm arrive in Task 13). */
export function Run(props: {
  state: RunState; dispatch: (a: RunAction) => void; runner?: PlanRunner; technique?: Technique; plan?: PlanConstants; cues?: RunCues;
  cue?: CueSettings; reducedMotion?: boolean; onLog?: (a: Attempt) => void;
  /** Goes to the Identify tab, offered on the Done card once the attempt is logged. */
  onIdentify?: () => void;
  /** Whether the log still holds an entry by id. */
  inLog?: (id: string) => boolean;
}) {
  const { state: s, dispatch } = props;
  const technique = props.technique ?? DEFAULT_TECHNIQUE;
  const plan = props.plan ?? DEFAULT_PLAN;
  const cues = props.cues ?? RUN_CUES;
  const cue = props.cue ?? DEFAULT_CUES;
  const flashes = flashEnabled(cue, props.reducedMotion ?? prefersReducedMotion());
  const idx = (st: RunStep) => ORDER.indexOf(st);
  const at = idx(s.step);
  const mode = (st: RunStep): Mode => (idx(st) < at ? 'done' : st === s.step ? 'active' : 'locked');
  const running = s.startedAt !== null;
  const now = useNow(running && !s.armed, s.step === 'target' || s.step === 'arm' ? 200 : 50);
  const elapsed = s.startedAt === null ? 0 : now - s.startedAt;
  const p = s.plan;
  const planSummary = `${Array.from(p.name).length ? p.name : 'no name'} · ${p.gender.toLowerCase()} · ${p.starter} · ${p.clock}${planRowNatures(p.natures) ? ` · ${planRowNatures(p.natures)}` : ''}`;

  // The shiny seeds (with natures) the chosen target can reach, for the Target row's summary once it is picked.
  const seedText = useMemo(() => {
    if (s.target === null) return '';
    const seeds = targetSeeds(s);
    const shown = seeds.slice(0, SEEDS_SHOWN).map((seed) => `${hex4(seed)} · ${spreadOf(seed).nature}`).join(', ');
    return seeds.length === 0 ? '' : ` · ${shown}${seeds.length > SEEDS_SHOWN ? ` +${seeds.length - SEEDS_SHOWN} more` : ''}`;
  }, [s.step, s.target, s.want, s.id, s.plan]);

  if (s.armed) {
    return <ArmedView state={s} dispatch={dispatch} plan={plan} cues={cues} cue={cue} {...(props.onLog ? { onLog: props.onLog } : {})} {...(props.onIdentify ? { onIdentify: props.onIdentify } : {})} {...(props.inLog ? { inLog: props.inLog } : {})} {...(props.reducedMotion === undefined ? {} : { reducedMotion: props.reducedMotion })} />;
  }

  return (
    <div class="steps">
      <RunBar state={s} dispatch={dispatch} />

      {/* Plan stays visible at every stage: a summary row once confirmed, openable for starter and clock. */}
      <Step n={1} id="plan" title="Plan" mode={s.step === 'plan' || s.editingPlan ? 'active' : 'done'} summary={planSummary}
        edit={s.step === 'plan' || s.editingPlan || s.armed ? undefined : { label: 'edit', onClick: () => dispatch({ type: 'editPlan', open: true }) }}>
        <PlanForm state={s} dispatch={dispatch} confirmLabel={s.step === 'plan' ? 'Continue to Start →' : 'Done'} />
      </Step>

      <Step n={2} id="start" title="Start" mode={mode('start')} summary={running ? <>running <span class="mono" data-testid="stopwatch">{formatStopwatch(elapsed)}</span></> : 'ready'}>
        <p class="mute">Press Start at the moment you power on the console/soft reset. The timer will run until the end.</p>
        <button type="button" class="btn primary big" disabled={!planReady(p)} onClick={() => dispatch({ type: 'start', now: performance.now() })}>Start</button>
        <span class="stopwatch mono mute"> 0:00.0</span>
        <p class="mute small">See Settings &gt; Timing Constants and Cues.</p>
        {/* The last point where the output can still be changed: Start locks the other tabs. */}
        {soundEnabled(cue) ? <p class="mute small" data-testid="start-bluetooth">Sound cues are on. Bluetooth audio plays late, so use wired or built-in speakers.</p> : null}
      </Step>

      <Step n={3} id="tid" title="TID" mode={mode('tid')}
        summary={s.id ? `TID ${s.id.tid} · SID ${s.id.sid} · frame ${s.id.frame}` : 'enter the TID'}
        edit={(s.step === 'target' || s.step === 'arm') && !s.armed ? { label: 'change', onClick: () => dispatch({ type: 'changeId' }) } : undefined}>
        <LookupPanel current={s.id} onPick={(row) => dispatch({ type: 'pickId', row })} elapsedMs={running ? elapsed : null} fps={plan.fps} />
      </Step>

      <Step n={4} id="target" title="Target" mode={mode('target')}
        summary={s.target !== null ? `${formatPlayTime(s.target)}${seedText}` : s.step === 'target' ? '' : 'locked'}
        edit={s.step === 'arm' ? { label: 'change', onClick: () => dispatch({ type: 'changeTarget' }) } : undefined}>
        <TargetStep state={s} dispatch={dispatch} runner={props.runner ?? workerPlanRunner} technique={technique} plan={plan} cues={cues} elapsedMs={elapsed} />
      </Step>

      <Step n={5} id="arm" title="Commit" mode={mode('arm')}>
        <ArmStep state={s} dispatch={dispatch} plan={plan} cues={cues} elapsedMs={elapsed} flashes={flashes} sound={soundEnabled(cue)} />
      </Step>
    </div>
  );
}

/** The note about reloads and the way out of an attempt. Starting over discards a running stopwatch, so it asks first. */
function RunBar(props: { state: RunState; dispatch: (a: RunAction) => void }) {
  const { state: s, dispatch } = props;
  const [asking, setAsking] = useState(false);
  const fresh = s.startedAt === null && s.id === null && s.step === 'plan';
  const reset = () => { setAsking(false); dispatch({ type: 'reset' }); };
  return (
    <div class="row run-bar">
      {fresh ? null : asking ? (
        <span class="row start-over">
          <span class="mute small">Discard the stopwatch and TID?</span>
          <button type="button" class="btn danger" onClick={reset}>Yes, start over</button>
          <button type="button" class="btn" onClick={() => setAsking(false)}>Keep going</button>
        </span>
      ) : (
        <button type="button" class="btn danger" onClick={() => (s.startedAt === null ? reset() : setAsking(true))}><span aria-hidden="true">↺</span> Start over</button>
      )}
    </div>
  );
}
