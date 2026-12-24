import { useState } from 'preact/hooks';
import { DEFAULT_PLAN, planNumbers, type PlanConstants } from '../core/flowplan';
import { MAX_ID_FRAME } from '../core/gen3';
import { copyText } from './clipboard';
import { plural } from './plural';
import { Card, FieldError } from './controls';

/** The Frame and Offset to type into a timer for a play time (SPEC 5.9). */
export function FrameOffsetBox(props: {
  playFrames: number; idFrame: number | null; onIdFrame: (v: number | null) => void; plan?: PlanConstants;
}) {
  const plan = props.plan ?? DEFAULT_PLAN;
  const [text, setText] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const n = planNumbers(props.playFrames, props.idFrame, plan);
  const copy = async (what: string, value: number) => setNote((await copyText(String(value))) ? `Copied ${what} ${value}.` : 'Copy failed: select the number and copy by hand.');
  const shown = text ?? (props.idFrame === null ? '' : String(props.idFrame));
  const bad = text !== null && text.trim() !== '' && !/^\d+$/.test(text.trim());

  return (
    <Card title="Frame and Offset for the timer">
      <div class="field">
        <label for="id-frame">idFrame (from the TID lookup)</label>
        <input id="id-frame" class="input" inputMode="numeric" autocomplete="off" value={shown} aria-invalid={bad ? 'true' : undefined} aria-describedby={bad ? 'id-frame-err' : undefined}
          onInput={(e) => {
            const t = e.currentTarget.value;
            setText(t);
            if (t.trim() === '') props.onIdFrame(null);
            else if (/^\d+$/.test(t.trim())) props.onIdFrame(Math.min(Number(t.trim()), MAX_ID_FRAME));
          }}
          onBlur={() => setText(null)} />
        {bad ? <FieldError id="id-frame-err">Enter a whole number from 0 to {MAX_ID_FRAME}.</FieldError> : null}
      </div>
      <div class="row big-numbers">
        <div>
          <div class="mute small">Frame</div>
          <output class="bignum" aria-label="Frame">{n.frame === null ? '-' : n.frame}</output>
          <button type="button" class="btn" disabled={n.frame === null} onClick={() => copy('Frame', n.frame!)}>Copy</button>
        </div>
        <div>
          <div class="mute small">Offset (ms)</div>
          <output class="bignum" aria-label="Offset">{n.offsetMs}</output>
          <button type="button" class="btn" onClick={() => copy('Offset', n.offsetMs)}>Copy</button>
        </div>
      </div>
      {note ? <p class="mute small" role="status">{note}</p> : null}
      <details>
        <summary class="mute">Timing constants</summary>
        <p class="mono mute small">
          FPS {plan.fps} · ID frame adjustment {plan.idFrameAdjustment} · final frame adjustment {plan.finalFrameAdjustment} · extra delay {plan.extraDelayMs}ms · bias {plan.biasFrames} {plural(plan.biasFrames, 'frame')}
        </p>
        <p class="mute small">Only FPS is a fact about the console. The rest describe the routine they came from (same encounters, same start sync). Change them in Settings.</p>
      </details>
    </Card>
  );
}
