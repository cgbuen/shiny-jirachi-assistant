import type { ComponentChildren } from 'preact';
import { RIVAL_STARTER } from '../core/pathfinder';
import { planReady, type RunAction, type RunState, type RunStep } from '../state/run';
import { LookupPanel } from './lookup-panel';
import { PlanForm } from './plan-step';
import { formatStopwatch, useNow } from './stopwatch';

const ORDER: readonly RunStep[] = ['plan', 'start', 'tid', 'target', 'arm'];

type Mode = 'active' | 'done' | 'locked';

function Step(props: { n: number; title: string; mode: Mode; summary?: ComponentChildren; edit?: { label: string; onClick: () => void } | undefined; children?: ComponentChildren }) {
  const mark = props.mode === 'done' ? '✓' : String(props.n);
  return (
    <section class={`step ${props.mode}`} aria-label={props.title} data-step={props.title.toLowerCase()}>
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

/** The guided Run screen, first half: Plan, Start and TID (Target and Arm arrive in Task 13). */
export function Run(props: { state: RunState; dispatch: (a: RunAction) => void }) {
  const { state: s, dispatch } = props;
  const idx = (st: RunStep) => ORDER.indexOf(st);
  const at = idx(s.step);
  const mode = (st: RunStep): Mode => (idx(st) < at ? 'done' : st === s.step ? 'active' : 'locked');
  const running = s.startedAt !== null;
  const now = useNow(running);
  const elapsed = s.startedAt === null ? 0 : now - s.startedAt;
  const p = s.plan;
  const planSummary = `${Array.from(p.name).length ? p.name : 'no name'} · ${p.gender.toLowerCase()} · ${p.starter} · ${p.clock}`;

  return (
    <div class="steps">
      <div class="row run-bar">
        <p class="mute small" style={{ margin: 0 }}>A reload starts a new attempt: the plan is kept, the stopwatch and TID are not.</p>
        <button type="button" class="btn" onClick={() => dispatch({ type: 'reset' })}>Start over</button>
      </div>

      {/* Plan stays visible at every stage: a summary row once confirmed, openable for starter and clock. */}
      <Step n={1} title="Plan" mode={s.step === 'plan' || s.editingPlan ? 'active' : 'done'} summary={planSummary}
        edit={s.step === 'plan' || s.editingPlan || s.armed ? undefined : { label: 'edit', onClick: () => dispatch({ type: 'editPlan', open: true }) }}>
        <PlanForm state={s} dispatch={dispatch} confirmLabel={s.step === 'plan' ? 'Continue to Start →' : 'Done'} />
      </Step>

      <Step n={2} title="Start" mode={mode('start')} summary={running ? <>running <span class="mono" data-testid="stopwatch">{formatStopwatch(elapsed)}</span></> : 'ready'}>
        <p class="mute" style={{ marginTop: 0 }}>Press Start at the moment you power on the console. The stopwatch runs until the end. Nothing starts by itself.</p>
        <button type="button" class="btn primary big" disabled={!planReady(p)} onClick={() => dispatch({ type: 'start', now: performance.now() })}>Start</button>
        <span class="stopwatch mono mute"> 0:00.0</span>
        <p class="mute small">Practice the press first: Timers, then Practice. Cue latency and bias: Settings.</p>
      </Step>

      <Step n={3} title="TID" mode={mode('tid')}
        summary={s.id ? `TID ${s.id.tid} · SID ${s.id.sid} · frame ${s.id.frame}` : 'enter the TID'}
        edit={s.step === 'target' && !s.armed ? { label: 'change', onClick: () => dispatch({ type: 'changeId' }) } : undefined}>
        <p class="mute" style={{ marginTop: 0 }}>Stopwatch <span class="mono" data-testid="stopwatch-tid">{formatStopwatch(elapsed)}</span>. Picking a frame sets the frame and SID, and locks name and gender in the Plan.</p>
        <LookupPanel onPick={(row) => dispatch({ type: 'pickId', row })} />
      </Step>

      <Step n={4} title="Target" mode={mode('target')} summary={`rival takes ${RIVAL_STARTER[p.starter]}`}>
        <p class="mute" style={{ marginTop: 0 }}>The coverage list arrives in Task 13. Frame {s.id?.frame} and the {s.id ? `SID ${s.id.sid}` : 'SID'} are set.</p>
      </Step>

      <Step n={5} title="Arm" mode={mode('arm')} />
    </div>
  );
}
