import { createContext, type ComponentChildren } from 'preact';
import { useCallback, useContext, useEffect, useMemo, useState } from 'preact/hooks';
import { clampInt } from '../core/u32';
import { Tip } from './tip';

export interface Option<T extends string> { value: T; label: string }

/** A radio group drawn as a segmented control. */
export function Segmented<T extends string>(props: {
  label: string; name: string; value: T; options: readonly Option<T>[]; onChange: (v: T) => void;
  /** Help shown in a tooltip from an "i" beside the label. */
  tip?: string;
  /** Label and control side by side on one line, instead of the label above. */
  inline?: boolean;
}) {
  if (props.inline) {
    const labelId = `${props.name}-label`;
    return (
      <div class="field seg-field inline" role="group" aria-labelledby={labelId}>
        <span class="lbl label-row" id={labelId}>{props.label}{props.tip ? <InfoTip text={props.tip} /> : null}</span>
        <div class="seg">
          {props.options.map((o) => (
            <label key={o.value}>
              <input type="radio" name={props.name} value={o.value} checked={props.value === o.value} onChange={() => props.onChange(o.value)} />
              <span>{o.label}</span>
            </label>
          ))}
        </div>
      </div>
    );
  }
  return (
    <fieldset class="field seg-field">
      {props.tip ? <legend><span class="label-row">{props.label}<InfoTip text={props.tip} /></span></legend> : <legend>{props.label}</legend>}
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

/** The one inline error under an input: same look and wording style everywhere. Give the input `aria-describedby={id}`. */
export function FieldError(props: { id: string; group?: boolean; children: ComponentChildren }) {
  return <small class={props.group ? 'err group' : 'err'} id={props.id} role="alert">{props.children}</small>;
}

interface GroupReport { id: string; report: (field: string, label: string, message: string | null) => void }
const GroupContext = createContext<GroupReport | null>(null);

/**
 * A row of fields. Whatever is wrong in the row is said once, in a line below the row, naming the fields, so an
 * error never moves its field or its neighbours. A field with a bad value gets a warning border. A field that is
 * not inside a group (a lone field in a card) shows its own error under itself.
 */
export function FieldGroup(props: { id: string; class?: string; children: ComponentChildren }) {
  const [bad, setBad] = useState<Record<string, { label: string; message: string }>>({});
  // Stable, so the fields (which read this context) do not redraw every time the group does.
  const report = useCallback((field: string, label: string, message: string | null) =>
    setBad((cur) => {
      const was = cur[field];
      if (message === null ? was === undefined : was?.label === label && was.message === message) return cur;
      const next = { ...cur };
      if (message === null) delete next[field]; else next[field] = { label, message };
      return next;
    }), []);
  const context = useMemo(() => ({ id: `${props.id}-err`, report }), [props.id, report]);
  // One line per distinct message: "Atk, Def: Enter a whole number from 0 to 999."
  const lines = new Map<string, string[]>();
  for (const { label, message } of Object.values(bad)) lines.set(message, [...(lines.get(message) ?? []), label]);
  return (
    <GroupContext.Provider value={context}>
      <div class={props.class ? `row ${props.class}` : 'row'}>{props.children}</div>
      {lines.size > 0 ? (
        <FieldError id={`${props.id}-err`} group>
          {[...lines].map(([message, labels]) => {
            const names = labels.filter((l) => l !== '').join(', ');
            return <span key={message}>{names ? `${names}: ` : ''}{message}</span>;
          })}
        </FieldError>
      ) : null}
    </GroupContext.Provider>
  );
}

/**
 * What an input needs to show an error: the id for its `aria-describedby`, and the inline error to render under
 * it when it is not in a FieldGroup. `label` names the field in the group's line ('' when the message names it).
 */
function useFieldError(id: string, label: string, message: string | null) {
  const group = useContext(GroupContext);
  useEffect(() => {
    group?.report(id, label, message);
    return () => group?.report(id, label, null);
  }, [message, id, label]);
  const errId = group ? group.id : `${id}-err`;
  return {
    invalid: message !== null ? ('true' as const) : undefined,
    describedBy: message !== null ? errId : undefined,
    inline: message !== null && !group ? <FieldError id={errId}>{message}</FieldError> : null,
  };
}

/** A text input with a label and an error. The error text comes from the caller. */
export function TextField(props: {
  id: string; label: string; value: string; error: string | null; onInput: (v: string) => void; errorLabel?: string;
  class?: string; style?: Record<string, string | number>; disabled?: boolean; maxLength?: number; placeholder?: string;
  inputMode?: 'numeric' | 'decimal' | 'text'; onBlur?: () => void;
  /** Help shown in a tooltip from an "i" beside the label. */
  tip?: string;
}) {
  const e = useFieldError(props.id, props.errorLabel ?? props.label, props.error);
  return (
    <div class="field">
      {props.tip
        ? <div class="label-row"><label for={props.id}>{props.label}</label><InfoTip text={props.tip} /></div>
        : <label for={props.id}>{props.label}</label>}
      <input
        id={props.id} class={props.class ? `input ${props.class}` : 'input'} inputMode={props.inputMode ?? 'text'} autocomplete="off"
        value={props.value} aria-invalid={e.invalid} aria-describedby={e.describedBy}
        {...(props.style ? { style: props.style } : {})} {...(props.disabled !== undefined ? { disabled: props.disabled } : {})}
        {...(props.maxLength !== undefined ? { maxLength: props.maxLength } : {})} {...(props.placeholder !== undefined ? { placeholder: props.placeholder } : {})}
        onInput={(ev) => props.onInput(ev.currentTarget.value)} onBlur={props.onBlur}
      />
      {e.inline}
    </div>
  );
}

/**
 * A whole-number field. While typing, the text stays as typed (so a field can be emptied and retyped).
 * Text that is not a whole number in [min, max] shows an error and changes nothing. A valid number is reported
 * on every keystroke. On blur the field shows the stored value again.
 */
export function NumberField(props: {
  label: string; value: number; min: number; max: number; onChange: (v: number) => void; narrow?: boolean; id?: string; tip?: string;
  /** Show 0 as an empty field, and read an emptied field as 0: for inputs where 0 means "not typed yet". */
  blankZero?: boolean;
}) {
  const [text, setText] = useState<string | null>(null);
  const id = props.id ?? `num-${props.label.replace(/\W+/g, '-').toLowerCase()}`;
  const parse = (t: string) => (props.blankZero && t.trim() === '' ? 0 : parseWhole(t, props.min, props.max));
  const bad = text !== null && parse(text) === null;
  return (
    <TextField
      id={id} label={props.label} value={text ?? (props.blankZero && props.value === 0 ? '' : String(props.value))} inputMode="numeric" {...(props.narrow ? { class: 'narrow' } : {})} {...(props.tip ? { tip: props.tip } : {})}
      error={bad ? `Enter a whole number from ${props.min} to ${props.max}.` : null}
      onInput={(t) => {
        setText(t);
        const n = parse(t);
        if (n !== null) props.onChange(n);
      }}
      onBlur={() => setText(null)}
    />
  );
}

/** Text that is a whole number within [min, max] (optional sign, surrounding spaces allowed), else null. */
function parseWhole(text: string, min: number, max: number): number | null {
  const t = text.trim();
  if (!/^[+-]?\d+$/.test(t)) return null;
  const n = Number(t);
  return n >= min && n <= max ? n : null;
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
  // Only for the row itself: a button inside the row keeps its own Enter and Space.
  onKeyDown: (e: KeyboardEvent) => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); pick(); } },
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
      <h3 class="card-title">{props.title}{props.aside ? <span class="aside">{props.aside}</span> : null}</h3>
      {props.children}
    </section>
  );
}

/** A small "i" that explains a column or label on hover or keyboard focus. */
export function InfoTip(props: { text: string }) {
  return <Tip class="info" role="note" label={props.text} text={props.text}>i</Tip>;
}
