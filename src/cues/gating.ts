// Cue settings and the photosensitivity rules (SPEC 5.7).

/** More than three flashes per second starts below this interval. */
export const FAST_INTERVAL_MS = 334;

export interface CueSettings {
  /** How long the cue panel stays lit, in ms. */
  flashMs: number;
  /**
   * Display delay in ms, signed. How late the flash appears to you after the page draws it (screen, capture
   * card). A positive value draws the flash earlier by that much.
   */
  latencyMs: number;
  /** true: never flash (sweep bar only). false: flash. null: follow the system "reduce motion" setting. */
  noFlash: boolean | null;
}

export const DEFAULT_CUES: CueSettings = { flashMs: 120, latencyMs: 0, noFlash: null };
export const FLASH_RANGE = { min: 20, max: 1000 } as const;
export const LATENCY_RANGE = { min: -1000, max: 1000 } as const;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(v)));

/** Whether the panel flash is on, given the system "reduce motion" preference. */
export const flashEnabled = (s: CueSettings, reducedMotion: boolean): boolean => !(s.noFlash ?? reducedMotion);

/** A fast flash rate needs an explicit "yes" from the user. One beep has no rate. */
export const needsConfirmation = (interval: number, beeps: number, s: CueSettings, reducedMotion: boolean): boolean =>
  flashEnabled(s, reducedMotion) && beeps > 1 && interval < FAST_INTERVAL_MS;

/** Read saved settings; anything missing or out of range falls back field by field. */
export function parseCueSettings(raw: unknown): CueSettings {
  const r = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  const num = (v: unknown, d: number, lo: number, hi: number) => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, lo, hi) : d);
  return {
    flashMs: num(r.flashMs, DEFAULT_CUES.flashMs, FLASH_RANGE.min, FLASH_RANGE.max),
    latencyMs: num(r.latencyMs, DEFAULT_CUES.latencyMs, LATENCY_RANGE.min, LATENCY_RANGE.max),
    noFlash: typeof r.noFlash === 'boolean' ? r.noFlash : null,
  };
}
