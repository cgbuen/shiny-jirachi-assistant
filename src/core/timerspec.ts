// Validation of the manual Fixed Offset timer fields (SPEC 5.6). The rules come from the native FlowTimer
// (`TimerSpec.fixed`): numbers are unsigned 32-bit, offsets are sorted, each offset is below the limit and
// at least `interval * (beeps - 1)`, and the interval and beep count are below the limit. Unlike the native
// code this gives one message per field, does no wraparound arithmetic, and treats 0 beeps as no cues
// (span 0). No timer-file compatibility.

export const FLOW_LIMIT = 33_553_920;
/** Frames the Variable Offset engine accepts (exclusive). */
export const FLOW_FRAME_LIMIT = 16_776_960;

export interface FixedFields { offsets: string; interval: string; beeps: string }
export interface FixedInfo { offsets: number[]; interval: number; beeps: number }
export type FixedField = keyof FixedFields;
export type FixedErrors = Partial<Record<FixedField, string>>;
export type FixedResult = { ok: true; info: FixedInfo } | { ok: false; errors: FixedErrors };

export const DEFAULT_FIXED: FixedFields = { offsets: '5000', interval: '500', beeps: '5' };

const WS = /^[\t\n\v\f\r ]+|[\t\n\v\f\r ]+$/g;
const fmt = (n: number) => n.toLocaleString('en-US');

/** An unsigned 32-bit whole number as .NET `uint.TryParse` reads it: trimmed, optional +, digits only ("-0" is 0). */
export function parseUint(text: string): number | null {
  const t = text.replace(WS, '');
  const m = /^([+-]?)(\d+)$/.exec(t);
  if (!m) return null;
  if (m[1] === '-' && /[1-9]/.test(m[2]!)) return null;
  const v = Number(m[2]);
  return Number.isSafeInteger(v) && v <= 0xffff_ffff ? v : null;
}

export function validateFixed(f: FixedFields): FixedResult {
  const errors: FixedErrors = {};
  const interval = parseUint(f.interval);
  if (interval === null) errors.interval = 'Interval must be a whole number of milliseconds (0 or more).';
  else if (interval >= FLOW_LIMIT) errors.interval = `Interval must be below ${fmt(FLOW_LIMIT)} ms.`;

  const beeps = parseUint(f.beeps);
  if (beeps === null) errors.beeps = 'Beeps must be a whole number (0 or more).';
  else if (beeps >= FLOW_LIMIT) errors.beeps = `Beeps must be below ${fmt(FLOW_LIMIT)}.`;

  const offsets: number[] = [];
  let offsetsOk = true;
  for (const part of f.offsets.split('/')) {
    const v = parseUint(part);
    if (v === null) {
      errors.offsets = part.trim() === '' ? 'Offsets are whole numbers of milliseconds separated by "/". There is an empty entry.' : `Offset "${part.trim()}" is not a whole number of milliseconds.`;
      offsetsOk = false;
      break;
    }
    offsets.push(v);
  }
  if (offsetsOk) {
    offsets.sort((a, b) => a - b);
    const span = interval !== null && beeps !== null && beeps > 0 ? interval * (beeps - 1) : 0;
    const spanKnown = interval !== null && beeps !== null;
    for (const o of offsets) {
      if (o >= FLOW_LIMIT) { errors.offsets = `Offset ${fmt(o)} must be below ${fmt(FLOW_LIMIT)} ms.`; break; }
      if (spanKnown && o < span) { errors.offsets = `Offset ${fmt(o)} must be at least interval × (beeps − 1) = ${fmt(span)} ms.`; break; }
    }
  }
  return Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true, info: { offsets, interval: interval!, beeps: beeps! } };
}
