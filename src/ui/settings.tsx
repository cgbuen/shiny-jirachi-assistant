import { useState } from 'preact/hooks';
import { DEFAULT_PLAN, validatePlan, type PlanConstants } from '../core/flowplan';
import { OPTION_KEYS, type OptionKey, type Technique } from '../core/planner';
import { FAST_INTERVAL_MS, FLASH_RANGE, LATENCY_RANGE, flashEnabled, needsConfirmation, type CueSettings } from '../cues/gating';
import { prefersReducedMotion } from '../cues/render';
import {
  OPTION_CHOICES, PLAN_LIMITS, RUN_CUE_LIMITS, TECHNIQUE_LIMITS, type RunCueSettings,
} from '../state/settings';
import { Card, Check, NumberField, Segmented, Stepper } from './controls';
import type { AppSettings } from './use-settings';

/** A number field that accepts decimals. The typed text stays as typed, and only a valid number is reported. */
function DecimalField(props: { label: string; value: number; onChange: (v: number) => void; unit?: string; id: string; min: number; max: number }) {
  const [text, setText] = useState<string | null>(null);
  const shown = text ?? String(props.value);
  const n = Number(shown);
  const bad = shown.trim() === '' || !Number.isFinite(n) || n < props.min || n > props.max;
  return (
    <div class="field">
      <label for={props.id}>{props.label}{props.unit ? ` (${props.unit})` : ''}</label>
      <input id={props.id} class="input" inputMode="decimal" autocomplete="off" value={shown} aria-invalid={bad}
        onInput={(e) => { const t = e.currentTarget.value; setText(t); const v = Number(t); if (t.trim() !== '' && Number.isFinite(v) && v >= props.min && v <= props.max) props.onChange(v); }}
        onBlur={() => setText(null)} />
      {bad ? <small class="mute" role="alert">Enter a number from {props.min} to {props.max}.</small> : null}
    </div>
  );
}

const OPTION_LABEL: Record<OptionKey, string> = {
  textSpeed: 'Text speed', battleScene: 'Battle scene', battleStyle: 'Battle style', sound: 'Sound', buttonMode: 'Button mode', frameType: 'Frame type',
};
const seg = <T extends string>(xs: readonly T[]) => xs.map((x) => ({ value: x, label: x }));

function ConstantsCard(props: { plan: PlanConstants; onChange: (p: Partial<PlanConstants>) => void }) {
  const { plan: k, onChange } = props;
  const a = PLAN_LIMITS.adjustment;
  const problem = validatePlan(k);
  const custom = (Object.keys(DEFAULT_PLAN) as (keyof PlanConstants)[]).some((x) => k[x] !== DEFAULT_PLAN[x]);
  return (
    <Card title="Timing constants" aside={custom ? <span class="tag warn">changed from the defaults</span> : undefined}>
      <p class="mute">These turn a play time into the Frame and Offset for the timer. Only FPS is a fact about the console. The rest describe the routine they came from (same encounters, same start sync), so change them only to match yours. They update the Frame and Offset everywhere at once.</p>
      <div class="row">
        <DecimalField id="set-fps" label="FPS" value={k.fps} min={0.001} max={PLAN_LIMITS.fpsMax} onChange={(fps) => onChange({ fps })} />
        <NumberField label="ID frame adjustment" id="set-idadj" value={k.idFrameAdjustment} min={-a} max={a} onChange={(v) => onChange({ idFrameAdjustment: v })} />
        <NumberField label="Final frame adjustment" id="set-finaladj" value={k.finalFrameAdjustment} min={-a} max={a} onChange={(v) => onChange({ finalFrameAdjustment: v })} />
        <NumberField label="Extra delay (ms)" id="set-delay" value={k.extraDelayMs} min={0} max={PLAN_LIMITS.extraDelayMs} onChange={(v) => onChange({ extraDelayMs: v })} />
        <DecimalField id="set-bias" label="Bias" unit="frames" value={k.biasFrames} min={-PLAN_LIMITS.bias} max={PLAN_LIMITS.bias} onChange={(v) => onChange({ biasFrames: v })} />
      </div>
      {problem ? <p class="notice" role="alert">{problem}</p> : null}
      <p class="mute small">Defaults: FPS {DEFAULT_PLAN.fps}, ID frame {DEFAULT_PLAN.idFrameAdjustment}, final frame {DEFAULT_PLAN.finalFrameAdjustment}, extra delay {DEFAULT_PLAN.extraDelayMs} ms, bias {DEFAULT_PLAN.biasFrames}. Bias is normally set by Practice.</p>
    </Card>
  );
}

type TechPatch = Partial<Technique> | ((t: Technique) => Partial<Technique>);

function TechniqueCard(props: { technique: Technique; onChange: (p: TechPatch) => void }) {
  const t = props.technique;
  const setBase = (patch: Partial<Technique['baseline']>) => props.onChange((cur) => ({ baseline: { ...cur.baseline, ...patch } }));
  const [wl, wh] = TECHNIQUE_LIMITS.minutes;
  const [lo, hi] = t.windowMinutes;
  return (
    <Card title="Technique defaults">
      <p class="mute">The options you set in the game at the start of every run, and how the planner may change them. The non-frame options are the coarse adjustment and the frame type is the fine one.</p>
      <h3 class="sub">Baseline options</h3>
      <div class="row">
        <Segmented label="Text speed" name="base-textSpeed" value={t.baseline.textSpeed} options={seg(OPTION_CHOICES.textSpeed)} onChange={(v) => setBase({ textSpeed: v })} />
        <Segmented label="Battle scene" name="base-battleScene" value={t.baseline.battleScene} options={seg(OPTION_CHOICES.battleScene)} onChange={(v) => setBase({ battleScene: v })} />
        <Segmented label="Battle style" name="base-battleStyle" value={t.baseline.battleStyle} options={seg(OPTION_CHOICES.battleStyle)} onChange={(v) => setBase({ battleStyle: v })} />
        <Segmented label="Sound" name="base-sound" value={t.baseline.sound} options={seg(OPTION_CHOICES.sound)} onChange={(v) => setBase({ sound: v })} />
        <Segmented label="Button mode" name="base-buttonMode" value={t.baseline.buttonMode} options={seg(OPTION_CHOICES.buttonMode)} onChange={(v) => setBase({ buttonMode: v })} />
        <Stepper label="Frame type" value={t.baseline.frameType} min={TECHNIQUE_LIMITS.frameType[0]} max={TECHNIQUE_LIMITS.frameType[1]} onChange={(v) => setBase({ frameType: v })} />
      </div>
      <h3 class="sub">The Nudge may change</h3>
      <div class="check-grid">
        {OPTION_KEYS.map((k) => (
          <Check key={k} label={`May change: ${OPTION_LABEL[k]}`} checked={t.mayChange[k]} onChange={(v) => props.onChange((cur) => ({ mayChange: { ...cur.mayChange, [k]: v } }))} />
        ))}
      </div>
      <h3 class="sub">Planning</h3>
      <div class="row">
        <Stepper label="Nudge limit (option changes)" value={t.nudgeLimit} min={TECHNIQUE_LIMITS.nudgeLimit[0]} max={TECHNIQUE_LIMITS.nudgeLimit[1]} onChange={(v) => props.onChange({ nudgeLimit: v })} />
        <Stepper label="Minimum coverage (of 8)" value={t.minCoverage} min={TECHNIQUE_LIMITS.minCoverage[0]} max={TECHNIQUE_LIMITS.minCoverage[1]} onChange={(v) => props.onChange({ minCoverage: v })} />
        <NumberField label="Window from (min)" id="set-win-lo" narrow value={lo} min={wl} max={wh}
          onChange={(v) => props.onChange((cur) => ({ windowMinutes: [v, Math.max(v, cur.windowMinutes[1])] }))} />
        <NumberField label="Window to (min)" id="set-win-hi" narrow value={hi} min={wl} max={wh}
          onChange={(v) => props.onChange((cur) => ({ windowMinutes: [Math.min(v, cur.windowMinutes[0]), v] }))} />
      </div>
    </Card>
  );
}

function CuesCard(props: {
  run: RunCueSettings; onRun: (p: Partial<RunCueSettings>) => void; cue: CueSettings; onCue: (p: Partial<CueSettings>) => void; reducedMotion: boolean;
}) {
  const { run, cue } = props;
  const flashing = flashEnabled(cue, props.reducedMotion);
  const fast = needsConfirmation(run.interval, run.beeps, cue, props.reducedMotion);
  const [il, ih] = RUN_CUE_LIMITS.interval;
  const [bl, bh] = RUN_CUE_LIMITS.beeps;
  return (
    <Card title="Cues">
      <p class="mute">The cue group of a Run is {run.beeps} beep{run.beeps === 1 ? '' : 's'} {run.interval} ms apart, the last one on the target. The Timers tab has a Cue test to see and measure it.</p>
      <div class="row">
        <NumberField label="Run interval (ms)" id="set-run-interval" value={run.interval} min={il} max={ih} onChange={(v) => props.onRun({ interval: v, fastOk: false })} />
        <NumberField label="Run beeps" id="set-run-beeps" narrow value={run.beeps} min={bl} max={bh} onChange={(v) => props.onRun({ beeps: v })} />
        <NumberField label="Cue flash length (ms)" id="set-cue-flash" value={cue.flashMs} min={FLASH_RANGE.min} max={FLASH_RANGE.max} onChange={(v) => props.onCue({ flashMs: v })} />
        <NumberField label="Cue display delay (ms)" id="set-cue-delay" value={cue.latencyMs} min={LATENCY_RANGE.min} max={LATENCY_RANGE.max} onChange={(v) => props.onCue({ latencyMs: v })} />
      </div>
      <p class="mute small">Display delay: how late the flash reaches your eyes (screen, capture card). A positive number draws the flash that much earlier.</p>
      <Check label="Never flash (sweep bar only)" checked={!flashing} onChange={(v) => props.onCue({ noFlash: v })}
        note={cue.noFlash === null && props.reducedMotion ? 'Following your system "reduce motion" setting.' : ''} />
      {fast ? (
        <div class="notice" role="alert">
          An interval below {FAST_INTERVAL_MS} ms flashes more than three times a second, which can be uncomfortable or unsafe for people sensitive to flashing. Until you agree, the Run uses the sweep bar only.
          <Check label="I understand, flash anyway" checked={run.fastOk} onChange={(v) => props.onRun({ fastOk: v })} />
        </div>
      ) : null}
    </Card>
  );
}

/** The Settings tab: timing constants, technique defaults and cues. Everything saves as you type. */
export function Settings(props: { settings: AppSettings; cue: [CueSettings, (patch: Partial<CueSettings>) => void]; reducedMotion?: boolean }) {
  const s = props.settings;
  const [confirmReset, setConfirmReset] = useState(false);
  return (
    <>
      <ConstantsCard plan={s.plan} onChange={s.setPlan} />
      <TechniqueCard technique={s.technique} onChange={s.setTechnique} />
      <CuesCard run={s.runCues} onRun={s.setRunCues} cue={props.cue[0]} onCue={props.cue[1]} reducedMotion={props.reducedMotion ?? prefersReducedMotion()} />
      <Card title="Reset">
        <p class="mute">Restores the timing constants, technique defaults and Run cue group. Flash length, display delay and the flashing choice are kept.</p>
        {confirmReset ? (
          <div class="row" style={{ alignItems: 'center' }}>
            <button type="button" class="btn danger" onClick={() => { s.resetAll(); setConfirmReset(false); }}>Yes, reset them</button>
            <button type="button" class="btn" onClick={() => setConfirmReset(false)}>Cancel</button>
          </div>
        ) : <button type="button" class="btn" onClick={() => setConfirmReset(true)}>Reset to defaults…</button>}
      </Card>
    </>
  );
}
