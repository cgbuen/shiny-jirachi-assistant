import { MAX_FRAMES, MAX_NAME_LENGTH, type Character } from './checksum';
import type { Berry } from './jirachi';
import { CHARSET } from './charset';
import type { PlanConstants } from './flowplan';

// The attempt log (SPEC 5.11): one record per attempt, and JSON export and import. Pure data and validation, no storage. Nothing here ever modifies an existing log when a file is
// bad: the parsers return an error and the caller keeps what it has.

export const LOG_FORMAT = 'jirachi-attempt-log';
const LOG_VERSION = 1;
export const MAX_NOTES = 2000;

/** The cue settings in force for the attempt. */
export interface CueSnapshot {
  interval: number; beeps: number; flashMs: number; latencyMs: number; noFlash: boolean | null;
  /** The cue type and audio delay, from when cue types existed. Older entries have neither. */
  mode?: 'visual' | 'audio' | 'both'; audioLatencyMs?: number;
}

/** A candidate seed kept with the log entry: the one the player picked, or the nearest to the aim. */
export interface PickedCandidate {
  seed: number;
  /** The held berry the unverified rule gives this seed. */
  berry?: Berry;
  /** The play time that gives this seed for the character (fewest option changes, nearest the aim), or null when unknown. */
  frames: number | null;
  /** Frames from the aimed time to `frames` (positive is late), or null when either is unknown. */
  shift: number | null;
  /** Option changes that play time needs, for example "Sound → Stereo". */
  changes: string[];
}

/** What the identifier found for the Jirachi that came out. */
export interface Identification {
  /** Candidate seeds for the observed stats (after any berry filter). */
  candidates: number;
  window: number;
  /** A candidate lay within `window` of the aimed seed. */
  supported: boolean;
  nearestSeed: number | null;
  /** In frames when `nearestUnit` is "frames", otherwise in seed steps (older entries). */
  nearestDistance: number | null;
  /** Present, as "frames", on entries whose distance is in frames. Absent on older entries, whose distance is in seed steps. */
  nearestUnit?: 'frames';
  /** Observed level, for reference. */
  level: number | null;
  /** The candidate picked on the Identify tab, when one was. */
  picked?: PickedCandidate;
  /** The candidate nearest the aimed seed with its play time, when the play times were known. */
  nearest?: PickedCandidate;
}

/** What Add to log works out for the attempt's result and notes. It fills only what is still empty. */
export interface DerivedOutcome { shiny: boolean | null; notes: string }

export interface Attempt {
  id: string;
  /** ISO 8601 time the entry was created. */
  at: string;
  character: Character;
  constants: PlanConstants;
  cues: CueSnapshot;
  /** The dead-battery frame that gave the TID and SID, if known. */
  idFrame: number | null;
  /** The aimed target: play time in frames and the seed it was expected to give. */
  aim: { frames: number; seed: number } | null;
  /** `shiny` is null until the result is known. */
  outcome: { shiny: boolean | null; notes: string };
  identification: Identification | null;
}

/** A new id from the time and a random part (both injectable for tests). */
export const newAttemptId = (now: number, random: () => number = Math.random): string =>
  `${now.toString(36)}-${Math.floor(random() * 0x100000000).toString(36)}`;

// ---------- validation ----------

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);
const isInt = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= lo && v <= hi;
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const oneOf = <T extends string>(v: unknown, xs: readonly T[]): v is T => typeof v === 'string' && (xs as readonly string[]).includes(v);

function character(v: unknown): Character | string {
  if (!isRec(v)) return 'character is missing';
  const chars = typeof v.name === 'string' ? Array.from(v.name) : null;
  if (chars === null || chars.length > MAX_NAME_LENGTH || !chars.every((c) => CHARSET.has(c))) return 'character name is not valid';
  if (!oneOf(v.gender, ['Boy', 'Girl'])) return 'character gender is not valid';
  if (!isInt(v.tid, 0, 65535) || !isInt(v.sid, 0, 65535)) return 'TID or SID is not valid';
  if (!oneOf(v.clock, ['00:00', 'XX:00', 'XX:01-59'])) return 'clock is not valid';
  if (!oneOf(v.starter, ['Treecko', 'Torchic', 'Mudkip'])) return 'starter is not valid';
  if (typeof v.seenZigzagoon !== 'boolean' || typeof v.seenWurmple !== 'boolean' || typeof v.seenWingull !== 'boolean') return 'encounters are not valid';
  if (!oneOf(v.textSpeed, ['Slow', 'Mid', 'Fast'])) return 'text speed is not valid';
  if (!oneOf(v.battleScene, ['On', 'Off'])) return 'battle scene is not valid';
  if (!oneOf(v.battleStyle, ['Shift', 'Set'])) return 'battle style is not valid';
  if (!oneOf(v.sound, ['Mono', 'Stereo'])) return 'sound is not valid';
  if (!oneOf(v.buttonMode, ['Normal', 'LR', 'L=A'])) return 'button mode is not valid';
  if (!isInt(v.frameType, 1, 20)) return 'frame type is not valid';
  return {
    name: chars.join(''), gender: v.gender, tid: v.tid, sid: v.sid, clock: v.clock, starter: v.starter,
    seenZigzagoon: v.seenZigzagoon, seenWurmple: v.seenWurmple, seenWingull: v.seenWingull,
    textSpeed: v.textSpeed, battleScene: v.battleScene, battleStyle: v.battleStyle, sound: v.sound, buttonMode: v.buttonMode, frameType: v.frameType,
  };
}

function constants(v: unknown): PlanConstants | string {
  if (!isRec(v)) return 'constants are missing';
  if (!isNum(v.fps) || v.fps <= 0 || v.fps > 1000) return 'FPS is not valid';
  if (!isNum(v.idFrameAdjustment) || !isNum(v.finalFrameAdjustment) || !isNum(v.extraDelayMs) || !isNum(v.biasFrames)) return 'timing constants are not valid';
  return { fps: v.fps, idFrameAdjustment: v.idFrameAdjustment, finalFrameAdjustment: v.finalFrameAdjustment, extraDelayMs: v.extraDelayMs, biasFrames: v.biasFrames };
}

function cues(v: unknown): CueSnapshot | string {
  if (!isRec(v)) return 'cue settings are missing';
  if (!isNum(v.interval) || !isNum(v.beeps) || !isNum(v.flashMs) || !isNum(v.latencyMs)) return 'cue settings are not valid';
  if (v.noFlash !== null && typeof v.noFlash !== 'boolean') return 'cue flash setting is not valid';
  if (!(v.mode === undefined || v.mode === 'visual' || v.mode === 'audio' || v.mode === 'both')) return 'cue type is not valid';
  if (!(v.audioLatencyMs === undefined || isNum(v.audioLatencyMs))) return 'audio delay is not valid';
  return {
    interval: v.interval, beeps: v.beeps, flashMs: v.flashMs, latencyMs: v.latencyMs, noFlash: v.noFlash,
    ...(v.mode === undefined ? {} : { mode: v.mode }), ...(v.audioLatencyMs === undefined ? {} : { audioLatencyMs: v.audioLatencyMs }),
  };
}

const MAX_CHANGE_TEXT = 60;
const MAX_CHANGES = 6;

function candidate(v: unknown, what: string): PickedCandidate | undefined | string {
  if (v === undefined || v === null) return undefined;
  const bad = `${what} candidate is not valid`;
  if (!isRec(v) || !isInt(v.seed, 0, 0xffff)) return bad;
  if (!(v.berry === undefined || v.berry === 'Salac' || v.berry === 'Ganlon')) return bad;
  if (!(v.frames === null || isInt(v.frames, 0, MAX_FRAMES))) return bad;
  if (!(v.shift === null || (typeof v.shift === 'number' && Number.isInteger(v.shift) && Math.abs(v.shift) <= MAX_FRAMES))) return bad;
  if (!Array.isArray(v.changes) || v.changes.length > MAX_CHANGES || v.changes.some((c) => typeof c !== 'string' || c.length > MAX_CHANGE_TEXT)) return bad;
  return {
    seed: v.seed, ...(v.berry === undefined ? {} : { berry: v.berry as Berry }),
    frames: v.frames as number | null, shift: v.shift as number | null, changes: v.changes as string[],
  };
}

function identification(v: unknown): Identification | null | string {
  if (v === null) return null;
  if (!isRec(v)) return 'identification is not valid';
  const seedOrNull = (x: unknown) => x === null || isInt(x, 0, 0xffff);
  if (!isInt(v.candidates, 0, 65536) || !isInt(v.window, 0, 65536) || typeof v.supported !== 'boolean') return 'identification is not valid';
  if (!seedOrNull(v.nearestSeed) || !(v.nearestDistance === null || isInt(v.nearestDistance, 0, v.nearestUnit === 'frames' ? MAX_FRAMES : 32768))) return 'identification is not valid';
  if (!(v.level === null || isInt(v.level, 1, 100))) return 'identification level is not valid';
  if (!(v.nearestUnit === undefined || v.nearestUnit === 'frames')) return 'identification is not valid';
  const pk = candidate(v.picked, 'picked'); if (typeof pk === 'string') return pk;
  const nr = candidate(v.nearest, 'nearest'); if (typeof nr === 'string') return nr;
  return {
    candidates: v.candidates, window: v.window, supported: v.supported, nearestSeed: v.nearestSeed as number | null,
    nearestDistance: v.nearestDistance as number | null, ...(v.nearestUnit === 'frames' ? { nearestUnit: 'frames' as const } : {}), level: v.level as number | null, ...(pk ? { picked: pk } : {}), ...(nr ? { nearest: nr } : {}),
  };
}

/** A clean Attempt from untrusted data, or the reason it cannot be used. */
export function validateAttempt(v: unknown): Attempt | string {
  if (!isRec(v)) return 'entry is not an object';
  if (typeof v.id !== 'string' || v.id === '' || v.id.length > 64) return 'id is not valid';
  if (typeof v.at !== 'string' || Number.isNaN(Date.parse(v.at))) return 'time is not valid';
  const ch = character(v.character); if (typeof ch === 'string') return ch;
  const k = constants(v.constants); if (typeof k === 'string') return k;
  const cu = cues(v.cues); if (typeof cu === 'string') return cu;
  if (!(v.idFrame === null || isInt(v.idFrame, 0, 16_776_959))) return 'idFrame is not valid';
  let aim: Attempt['aim'] = null;
  if (v.aim !== null) {
    if (!isRec(v.aim) || !isInt(v.aim.frames, 0, MAX_FRAMES) || !isInt(v.aim.seed, 0, 0xffff)) return 'aim is not valid';
    aim = { frames: v.aim.frames, seed: v.aim.seed };
  }
  if (!isRec(v.outcome) || !(v.outcome.shiny === null || typeof v.outcome.shiny === 'boolean') || typeof v.outcome.notes !== 'string' || v.outcome.notes.length > MAX_NOTES) return 'outcome is not valid';
  const id = identification(v.identification); if (typeof id === 'string') return id;
  return {
    id: v.id, at: v.at, character: ch, constants: k, cues: cu, idFrame: v.idFrame as number | null, aim,
    outcome: { shiny: v.outcome.shiny as boolean | null, notes: v.outcome.notes }, identification: id,
  };
}

// ---------- files ----------

export function serializeLog(attempts: readonly Attempt[]): string {
  return JSON.stringify({ format: LOG_FORMAT, version: LOG_VERSION, attempts }, null, 2);
}

export type ParsedLog = { ok: true; attempts: Attempt[] } | { ok: false; error: string };

/**
 * Parse an exported file. Strict: one bad entry rejects the whole file, with the entry number, so a half
 * understood file is never merged. Duplicate ids inside the file are rejected too.
 */
export function parseLog(text: string): ParsedLog {
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { return { ok: false, error: 'That file is not JSON.' }; }
  if (!isRec(raw) || raw.format !== LOG_FORMAT) return { ok: false, error: 'That file is not a Shiny Jirachi RNG Manipulation Assistant attempt log.' };
  if (raw.version !== LOG_VERSION) return { ok: false, error: `That log is version ${String(raw.version)}, and this app reads version ${LOG_VERSION}.` };
  if (!Array.isArray(raw.attempts)) return { ok: false, error: 'The log has no list of attempts.' };
  const out: Attempt[] = [];
  const seen = new Set<string>();
  for (const [i, e] of raw.attempts.entries()) {
    const a = validateAttempt(e);
    if (typeof a === 'string') return { ok: false, error: `Entry ${i + 1}: ${a}.` };
    if (seen.has(a.id)) return { ok: false, error: `Entry ${i + 1}: the id ${a.id} appears twice.` };
    seen.add(a.id);
    out.push(a);
  }
  return { ok: true, attempts: out };
}

/**
 * Add imported attempts to the existing ones. An entry whose id already exists is left as it is (the
 * existing one wins), so importing the same file twice changes nothing. Result is oldest first.
 */
export function mergeLog(existing: readonly Attempt[], imported: readonly Attempt[]): { attempts: Attempt[]; added: number; skipped: number } {
  const have = new Set(existing.map((a) => a.id));
  const fresh = imported.filter((a) => !have.has(a.id));
  const attempts = [...existing, ...fresh].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  return { attempts, added: fresh.length, skipped: imported.length - fresh.length };
}

export interface StoredLog {
  attempts: Attempt[];
  /** Entries in storage that could not be used. They are kept in `unusable` so the UI can offer them for export. */
  unusable: unknown[];
}

/** Read the log from storage. Bad entries are set aside, never dropped. */
export function readStoredLog(raw: unknown): StoredLog {
  if (raw === undefined || raw === null) return { attempts: [], unusable: [] };
  if (!Array.isArray(raw)) return { attempts: [], unusable: [raw] };
  const attempts: Attempt[] = [];
  const unusable: unknown[] = [];
  const seen = new Set<string>();
  for (const e of raw) {
    const a = validateAttempt(e);
    if (typeof a === 'string' || seen.has(a.id)) unusable.push(e);
    else { seen.add(a.id); attempts.push(a); }
  }
  return { attempts, unusable };
}
