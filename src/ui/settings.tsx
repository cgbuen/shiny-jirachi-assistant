import { useState } from 'preact/hooks';
import { DEFAULT_PLAN, validatePlan, type PlanConstants } from '../core/flowplan';
import type { Technique } from '../core/planner';
import type { RiskLevel } from '../core/risk';
import { MODE_LABEL, type CueMode, FAST_INTERVAL_MS, FLASH_RANGE, LATENCY_RANGE, flashEnabled, needsConfirmation, type CueSettings } from '../cues/gating';
import { prefersReducedMotion } from '../cues/render';
import {
  PLAN_LIMITS, RUN_CUE_LIMITS, TECHNIQUE_LIMITS, type RunCueSettings,
} from '../state/settings';
import { AudioControls, CueTypeField } from './audio-controls';
import { CueTest } from './cue-test';
import { BIAS_TIP } from './help-text';
import { Card, Check, FieldGroup, NumberField, Segmented, TextField, type Option } from './controls';
import type { AppSettings } from './use-settings';

/** A number field that accepts decimals. The typed text stays as typed, and only a valid number is reported. */
function DecimalField(props: { label: string; value: number; onChange: (v: number) => void; unit?: string; id: string; min: number; max: number; tip?: string }) {
  const [text, setText] = useState<string | null>(null);
  const shown = text ?? String(props.value);
  const n = Number(shown);
  const bad = shown.trim() === '' || !Number.isFinite(n) || n < props.min || n > props.max;
  const label = `${props.label}${props.unit ? ` (${props.unit})` : ''}`;
  return (
    <TextField
      id={props.id} label={label} errorLabel={props.label} inputMode="decimal" value={shown} {...(props.tip ? { tip: props.tip } : {})}
      error={bad ? `Enter a number from ${props.min} to ${props.max}.` : null}
      onInput={(t) => { setText(t); const v = Number(t); if (t.trim() !== '' && Number.isFinite(v) && v >= props.min && v <= props.max) props.onChange(v); }}
      onBlur={() => setText(null)}
    />
  );
}

function ConstantsCard(props: { plan: PlanConstants; mode: CueMode; onChange: (p: Partial<PlanConstants>) => void }) {
  const { plan: k, onChange } = props;
  const a = PLAN_LIMITS.adjustment;
  const problem = validatePlan(k);
  const custom = (Object.keys(DEFAULT_PLAN) as (keyof PlanConstants)[]).some((x) => k[x] !== DEFAULT_PLAN[x]);
  return (
    <Card title="Timing constants" aside={custom ? <span class="tag warn">changed from the defaults</span> : undefined}>
      <p class="mute">These turn a play time into the Frame and Offset for the timer. Only FPS is a fact about the console. The rest describe the routine they came from (same encounters, same start sync), so change them only to match yours. They update the Frame and Offset everywhere at once.</p>
      <FieldGroup id="set-timing">
        <DecimalField id="set-fps" label="FPS" value={k.fps} min={0.001} max={PLAN_LIMITS.fpsMax} onChange={(fps) => onChange({ fps })} />
        <NumberField label="ID frame adjustment" id="set-idadj" value={k.idFrameAdjustment} min={-a} max={a} onChange={(v) => onChange({ idFrameAdjustment: v })} />
        <NumberField label="Final frame adjustment" id="set-finaladj" value={k.finalFrameAdjustment} min={-a} max={a} onChange={(v) => onChange({ finalFrameAdjustment: v })} />
        <NumberField label="Extra delay (ms)" id="set-delay" value={k.extraDelayMs} min={0} max={PLAN_LIMITS.extraDelayMs} onChange={(v) => onChange({ extraDelayMs: v })} />
        <DecimalField id="set-bias" label="Bias" unit="frames" tip={BIAS_TIP} value={k.biasFrames} min={-PLAN_LIMITS.bias} max={PLAN_LIMITS.bias} onChange={(v) => onChange({ biasFrames: v })} />
      </FieldGroup>
      {problem ? <p class="notice" role="alert">{problem}</p> : null}
      <p class="mute small">Defaults: FPS {DEFAULT_PLAN.fps}, ID frame {DEFAULT_PLAN.idFrameAdjustment}, final frame {DEFAULT_PLAN.finalFrameAdjustment}, extra delay {DEFAULT_PLAN.extraDelayMs}ms, bias {DEFAULT_PLAN.biasFrames}. Set Bias from how your saves land (the Log shows the shift). It is kept for each cue type: this one is the bias for {MODE_LABEL[props.mode]} cues, and Audio and Both have their own.</p>
    </Card>
  );
}

const PATH_RISK_OPTIONS: readonly Option<RiskLevel>[] = [{ value: 'low', label: 'Low' }, { value: 'medium', label: 'Medium' }, { value: 'high', label: 'High (hide none)' }];

type TechPatch = Partial<Technique> | ((t: Technique) => Partial<Technique>);

function TechniqueCard(props: { technique: Technique; onChange: (p: TechPatch) => void }) {
  const t = props.technique;
  const [wl, wh] = TECHNIQUE_LIMITS.minutes;
  const [lo, hi] = t.windowMinutes;
  return (
    <Card title="Technique defaults">
      <p class="mute">What the planner uses to find shiny paths. You can change them, but you may see fewer targets.</p>
      <Segmented<RiskLevel> label="Hide targets with path risk above" name="set-max-path-risk" value={t.maxPathRisk} options={PATH_RISK_OPTIONS}
        tip="Targets riskier than this are left out of the Run tab's list. High hides none. If every target is riskier, the list shows them all. See About, &quot;How the risk level is worked out&quot;."
        onChange={(v) => props.onChange({ maxPathRisk: v })} />
      <FieldGroup id="set-planning">
        <NumberField label="Window from (min)" id="set-win-lo" narrow value={lo} min={wl} max={wh}
          onChange={(v) => props.onChange((cur) => ({ windowMinutes: [v, Math.max(v, cur.windowMinutes[1])] }))} />
        <NumberField label="Window to (min)" id="set-win-hi" narrow value={hi} min={wl} max={wh}
          onChange={(v) => props.onChange((cur) => ({ windowMinutes: [Math.min(v, cur.windowMinutes[0]), v] }))} />
      </FieldGroup>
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
      <p class="mute">The cue group of a Run is {run.beeps} beep{run.beeps === 1 ? '' : 's'} {run.interval}ms apart, the last one on the target.</p>
      <FieldGroup id="set-cues">
        <NumberField label="Run interval (ms)" id="set-run-interval" value={run.interval} min={il} max={ih} onChange={(v) => props.onRun({ interval: v, fastOk: false })} />
        <NumberField label="Run beeps" id="set-run-beeps" narrow value={run.beeps} min={bl} max={bh} onChange={(v) => props.onRun({ beeps: v })} />
        <CueTypeField id="set-cue" settings={cue} onChange={props.onCue} />
      </FieldGroup>
      <AudioControls id="set-cue" settings={cue} onChange={props.onCue} />
      {cue.mode === 'audio' ? null : (
        <>
          <div class="group-title">Visual</div>
          <FieldGroup id="set-cue-visual">
            {flashing ? (
              <>
                <NumberField label="Cue flash length (ms)" id="set-cue-flash" value={cue.flashMs} min={FLASH_RANGE.min} max={FLASH_RANGE.max} onChange={(v) => props.onCue({ flashMs: v })} />
                <NumberField label="Cue display delay (ms)" id="set-cue-delay" tip="How late the flash reaches your eyes (screen, capture card). A positive number draws the flash that much earlier." value={cue.latencyMs} min={LATENCY_RANGE.min} max={LATENCY_RANGE.max} onChange={(v) => props.onCue({ latencyMs: v })} />
              </>
            ) : null}
            <Check label="Never flash (sweep bar only)" checked={!flashing} onChange={(v) => props.onCue({ noFlash: v })}
              note={cue.noFlash === null && props.reducedMotion ? 'Following your system "reduce motion" setting.' : ''} />
          </FieldGroup>
        </>
      )}
      {fast ? (
        <div class="notice" role="alert">
          An interval below {FAST_INTERVAL_MS}ms flashes more than three times a second, which can be uncomfortable or unsafe for people sensitive to flashing. Until you agree, the Run uses the sweep bar only.
          <Check label="I understand, flash anyway" checked={run.fastOk} onChange={(v) => props.onRun({ fastOk: v })} />
        </div>
      ) : null}
      <CueTest settings={cue} interval={run.interval} beeps={run.beeps} fastOk={run.fastOk} reducedMotion={props.reducedMotion} />
    </Card>
  );
}

/** The Settings tab: timing constants, technique defaults and cues. Everything saves as you type. */
export function Settings(props: { settings: AppSettings; cue: [CueSettings, (patch: Partial<CueSettings>) => void]; reducedMotion?: boolean }) {
  const s = props.settings;
  const [confirmReset, setConfirmReset] = useState(false);
  return (
    <>
      <ConstantsCard plan={s.plan} mode={props.cue[0].mode} onChange={s.setPlan} />
      <TechniqueCard technique={s.technique} onChange={s.setTechnique} />
      <CuesCard run={s.runCues} onRun={s.setRunCues} cue={props.cue[0]} onCue={props.cue[1]} reducedMotion={props.reducedMotion ?? prefersReducedMotion()} />
      <Card title="Reset">
        <p class="mute">Restores the timing constants (the bias of every cue type goes back to 0), technique defaults, and Run cue group. Flash length, display delay, and the flashing choice are kept.</p>
        {confirmReset ? (
          <div class="row center">
            <button type="button" class="btn danger" onClick={() => { s.resetAll(); setConfirmReset(false); }}>Yes, reset them</button>
            <button type="button" class="btn" onClick={() => setConfirmReset(false)}>Cancel</button>
          </div>
        ) : <button type="button" class="btn" onClick={() => setConfirmReset(true)}>Reset to defaults…</button>}
      </Card>
    </>
  );
}
