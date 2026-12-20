import { useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { clampInt } from '../core/u32';

export interface Option<T extends string> { value: T; label: string }

/** A radio group drawn as a segmented control. */
export function Segmented<T extends string>(props: {
  label: string; name: string; value: T; options: readonly Option<T>[]; onChange: (v: T) => void;
}) {
  return (
    <fieldset class="field seg-field">
      <legend>{props.label}</legend>
      <div class="seg">
        {props.options.map((o) => (
          <label key={o.value}>
            <input type="radio" name={props.name} value={o.value} checked={props.value === o.value} onChange={() => props.onChange(o.value)} />
            <span>{o.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/**
 * A whole-number field that clamps to [min, max]. While typing, the text stays as typed (so a field can be
 * emptied and retyped); the clamped value is reported on every valid keystroke and shown again on blur.
 */
export function NumberField(props: {
  label: string; value: number; min: number; max: number; onChange: (v: number) => void; narrow?: boolean; id?: string;
}) {
  const [text, setText] = useState<string | null>(null);
  const id = props.id ?? `num-${props.label.replace(/\W+/g, '-').toLowerCase()}`;
  return (
    <div class="field">
      <label for={id}>{props.label}</label>
      <input
        id={id} class={props.narrow ? 'input narrow' : 'input'} inputMode="numeric" autocomplete="off"
        value={text ?? String(props.value)}
        onInput={(e) => {
          const t = e.currentTarget.value;
          setText(t);
          const n = parseInt(t, 10);
          if (!Number.isNaN(n)) props.onChange(clampInt(n, props.min, props.max));
        }}
        onBlur={() => setText(null)}
      />
    </div>
  );
}

/** A small - / + selector for a bounded whole number. */
export function Stepper(props: { label: string; value: number; min: number; max: number; onChange: (v: number) => void }) {
  const go = (d: number) => props.onChange(clampInt(props.value + d, props.min, props.max));
  return (
    <fieldset class="field">
      <legend>{props.label}</legend>
      <div class="stepper">
        <button type="button" class="btn" aria-label={`Decrease ${props.label}`} disabled={props.value <= props.min} onClick={() => go(-1)}>−</button>
        <output aria-label={props.label}>{props.value}</output>
        <button type="button" class="btn" aria-label={`Increase ${props.label}`} disabled={props.value >= props.max} onClick={() => go(1)}>+</button>
      </div>
    </fieldset>
  );
}

/** Props that make a table row act as a button for the keyboard: focusable, Enter or Space picks it. */
export const pickable = (pick: () => void) => ({
  tabIndex: 0,
  onClick: pick,
  onKeyDown: (e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } },
});

export function Check(props: { label: string; checked: boolean; disabled?: boolean; onChange: (v: boolean) => void; note?: string }) {
  return (
    <label class="check">
      <input type="checkbox" checked={props.checked} disabled={props.disabled ?? false} onChange={(e) => props.onChange(e.currentTarget.checked)} />
      <span>{props.label}</span>
      {props.note ? <small class="mute"> {props.note}</small> : null}
    </label>
  );
}

export function Card(props: { title: string; aside?: ComponentChildren; children: ComponentChildren }) {
  return (
    <section class="card">
      <h2>{props.title}{props.aside ? <span class="aside">{props.aside}</span> : null}</h2>
      {props.children}
    </section>
  );
}
