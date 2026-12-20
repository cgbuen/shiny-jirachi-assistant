import { DEFAULT_FIXED, type FixedFields } from '../core/timerspec';

/** The three manual-timer fields as typed (validated when used, so a bad entry is shown, not lost). */
export const parseFixedFields = (raw: unknown): FixedFields => {
  const r = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  const str = (v: unknown, d: string) => (typeof v === 'string' && v.length <= 200 ? v : d);
  return { offsets: str(r.offsets, DEFAULT_FIXED.offsets), interval: str(r.interval, DEFAULT_FIXED.interval), beeps: str(r.beeps, DEFAULT_FIXED.beeps) };
};
