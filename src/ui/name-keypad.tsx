import { CHARSET } from '../core/charset';
import { MAX_NAME_LENGTH } from '../core/checksum';

const run = (start: number, count: number): string[] => Array.from({ length: count }, (_, i) => String.fromCodePoint(start + i));
const UPPER = run(0xff21, 26);
const LOWER = run(0xff41, 26);
const DIGITS = run(0xff10, 10);
const PUNCTUATION = Array.from('！？♂♀／－‥“”‘’，．\u3000');

/** Every key on the pad, in display order. All of them are in the game's character table. */
export const KEYS: readonly string[] = [...UPPER, ...LOWER, ...DIGITS, ...PUNCTUATION];

const label = (ch: string) => (ch === '\u3000' ? '␣' : ch);
const spoken = (ch: string) => (ch === '\u3000' ? 'space' : ch);

export function NameKeypad(props: { name: string; onChange: (name: string) => void }) {
  const chars = Array.from(props.name);
  const full = chars.length >= MAX_NAME_LENGTH;
  const slots = Array.from({ length: MAX_NAME_LENGTH }, (_, i) => chars[i] ?? '');
  return (
    <div class="keypad">
      <div class="name-row">
        <output class="namebox" aria-label={`Name: ${props.name === '' ? 'empty' : props.name}`}>
          {slots.map((ch, i) => <span key={i} class={ch === '' ? 'slot empty' : 'slot'}>{ch === '\u3000' ? '␣' : ch === '' ? '·' : ch}</span>)}
        </output>
        <button type="button" class="btn" aria-label="Delete last character" disabled={chars.length === 0} onClick={() => props.onChange(chars.slice(0, -1).join(''))}>⌫</button>
        <button type="button" class="btn" disabled={chars.length === 0} onClick={() => props.onChange('')}>Clear</button>
      </div>
      <div class="keys" role="group" aria-label="Name characters">
        {KEYS.map((ch) => (
          <button key={ch} type="button" class="key" aria-label={spoken(ch)} disabled={full || !CHARSET.has(ch)} onClick={() => props.onChange(props.name + ch)}>
            {label(ch)}
          </button>
        ))}
      </div>
      <p class="mute small">{chars.length} of {MAX_NAME_LENGTH} characters. The keypad is the only way to enter the name (the game's 76-character table).</p>
    </div>
  );
}
