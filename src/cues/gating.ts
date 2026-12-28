// Cue settings and the photosensitivity rules (SPEC 5.7).

/** More than three flashes per second starts below this interval. */
export const FAST_INTERVAL_MS = 334;

/** Which cues the player gets: the flash and sweep bar, a sound with the sweep bar, or both. */
export type CueMode = 'visual' | 'audio' | 'both';
export const CUE_MODES: readonly CueMode[] = ['visual', 'audio', 'both'];
export const MODE_LABEL: Record<CueMode, string> = { visual: 'Visual', audio: 'Audio', both: 'Both' };
/** The cue type as it reads before "Bias" in a sentence or button: "Both" alone would not say what it covers. */
export const BIAS_NAME: Record<CueMode, string> = { visual: 'Visual', audio: 'Audio', both: 'Audio & Visual' };

/** The four beeps bundled with the original FlowTimer. */
export const BEEP_IDS = ['ping1', 'ping2', 'click1', 'clack'] as const;
export type BeepId = (typeof BEEP_IDS)[number];

export interface CueSettings {
  /** Visual: flash and sweep bar. Audio: sound and sweep bar, no flash. Both: all three. */
  mode: CueMode;
  /** Which beep plays (Audio and Both). */
  sound: BeepId;
  /** Beep volume, 0 to 100, applied as a linear gain like FlowTimer's. */
  volume: number;
  /**
   * Audio delay in ms, signed. How late the sound reaches your ears after the page plays it (speakers, Bluetooth).
   * A positive value plays the sound that much earlier. Separate from the display delay.
   */
  audioLatencyMs: number;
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

export const DEFAULT_CUES: CueSettings = { mode: 'both', sound: 'ping1', volume: 100, audioLatencyMs: 0, flashMs: 120, latencyMs: 0, noFlash: null };
export const VOLUME_RANGE = { min: 0, max: 100 } as const;
export const FLASH_RANGE = { min: 20, max: 1000 } as const;
export const LATENCY_RANGE = { min: -1000, max: 1000 } as const;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(v)));

/** Whether the panel flash is on: not in Audio mode, and not when flashing is turned off or the system asks for reduced motion. */
export const flashEnabled = (s: CueSettings, reducedMotion: boolean): boolean => s.mode !== 'audio' && !(s.noFlash ?? reducedMotion);

/** Whether the beep plays. */
export const soundEnabled = (s: CueSettings): boolean => s.mode !== 'visual';

/** Cues this close (the shortest gap between two flashes, in ms) flash more than three times a second and need a "yes". */
const fastFlash = (minGapMs: number, s: CueSettings, reducedMotion: boolean): boolean =>
  flashEnabled(s, reducedMotion) && minGapMs < FAST_INTERVAL_MS;

/** A fast flash rate needs an explicit "yes" from the user. One beep has no rate. */
export const needsConfirmation = (interval: number, beeps: number, s: CueSettings, reducedMotion: boolean): boolean =>
  beeps > 1 && fastFlash(interval, s, reducedMotion);

/**
 * Read saved settings. Anything missing or out of range falls back field by field. `legacyConstants` are the saved timing
 * constants: only a save from before there were cue types keeps a single Bias there. It was visual, so the type stays Visual.
 */
export function parseCueSettings(raw: unknown, legacyConstants?: unknown): CueSettings {
  const oldSingleBias = typeof legacyConstants === 'object' && legacyConstants !== null && 'biasFrames' in legacyConstants;
  const r = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  const num = (v: unknown, d: number, lo: number, hi: number) => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, lo, hi) : d);
  const pick = <T extends string>(v: unknown, all: readonly T[], d: T): T => (all as readonly unknown[]).includes(v) ? (v as T) : d;
  return {
    mode: pick(r.mode, CUE_MODES, oldSingleBias ? 'visual' : DEFAULT_CUES.mode),
    sound: pick(r.sound, BEEP_IDS, DEFAULT_CUES.sound),
    volume: num(r.volume, DEFAULT_CUES.volume, VOLUME_RANGE.min, VOLUME_RANGE.max),
    audioLatencyMs: num(r.audioLatencyMs, DEFAULT_CUES.audioLatencyMs, LATENCY_RANGE.min, LATENCY_RANGE.max),
    flashMs: num(r.flashMs, DEFAULT_CUES.flashMs, FLASH_RANGE.min, FLASH_RANGE.max),
    latencyMs: num(r.latencyMs, DEFAULT_CUES.latencyMs, LATENCY_RANGE.min, LATENCY_RANGE.max),
    noFlash: typeof r.noFlash === 'boolean' ? r.noFlash : null,
  };
}
