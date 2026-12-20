// The Calculator tab's own working copy of a character (separate from the live Run character).
import {
  DEFAULT_CHARACTER, MAX_NAME_LENGTH, type ButtonMode, type Character, type Clock, type Gender, type Sound,
  type Starter, type TextSpeed, type BattleScene, type BattleStyle,
} from '../core/checksum';
import { clampInt } from '../core/u32';

export interface CalculatorState {
  character: Character;
  minutes: number;
  seconds: number;
  frames: number;
  /** Results table: rows on each side of the entered play time. */
  range: number;
  /** Target finder inputs (the results themselves are not saved). */
  finder: FinderInputs;
  /** The dead-battery frame that produced the TID/SID, for the Frame/Offset box. Null = unknown. */
  idFrame: number | null;
}

export interface FinderInputs {
  fromMinutes: number;
  toMinutes: number;
  tune: boolean;
}

export const MAX_RANGE = 9999;

// The starter is overridden here, not in DEFAULT_CHARACTER: that constant matches the native model (Treecko), and the
// checksum golden tests build their character from it.
export const DEFAULT_CALCULATOR: CalculatorState = {
  character: { ...DEFAULT_CHARACTER, starter: 'Torchic' }, minutes: 0, seconds: 0, frames: 0, range: 60,
  finder: { fromMinutes: 0, toMinutes: 15, tune: false },
  idFrame: null,
};

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const oneOf = <T extends string>(v: unknown, allowed: readonly T[], fallback: T): T =>
  typeof v === 'string' && (allowed as readonly string[]).includes(v) ? (v as T) : fallback;
const int = (v: unknown, lo: number, hi: number, fallback: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? clampInt(v, lo, hi) : fallback;
const bool = (v: unknown, fallback: boolean): boolean => (typeof v === 'boolean' ? v : fallback);

/** Rebuild a valid state from stored JSON; anything missing or invalid falls back to the default. */
export function parseCalculator(raw: unknown): CalculatorState {
  const d = DEFAULT_CALCULATOR;
  if (!isRecord(raw)) return d;
  const c = isRecord(raw.character) ? raw.character : {};
  const f = isRecord(raw.finder) ? raw.finder : {};
  const dc = d.character;
  const character: Character = {
    name: typeof c.name === 'string' ? Array.from(c.name).slice(0, MAX_NAME_LENGTH).join('') : dc.name,
    gender: oneOf<Gender>(c.gender, ['Boy', 'Girl'], dc.gender),
    tid: int(c.tid, 0, 65535, dc.tid),
    sid: int(c.sid, 0, 65535, dc.sid),
    clock: oneOf<Clock>(c.clock, ['00:00', 'XX:00', 'XX:01-59'], dc.clock),
    starter: oneOf<Starter>(c.starter, ['Treecko', 'Torchic', 'Mudkip'], dc.starter),
    seenZigzagoon: bool(c.seenZigzagoon, dc.seenZigzagoon),
    seenWurmple: bool(c.seenWurmple, dc.seenWurmple),
    seenWingull: bool(c.seenWingull, dc.seenWingull),
    textSpeed: oneOf<TextSpeed>(c.textSpeed, ['Slow', 'Mid', 'Fast'], dc.textSpeed),
    battleScene: oneOf<BattleScene>(c.battleScene, ['On', 'Off'], dc.battleScene),
    battleStyle: oneOf<BattleStyle>(c.battleStyle, ['Shift', 'Set'], dc.battleStyle),
    sound: oneOf<Sound>(c.sound, ['Mono', 'Stereo'], dc.sound),
    buttonMode: oneOf<ButtonMode>(c.buttonMode, ['Normal', 'LR', 'L=A'], dc.buttonMode),
    frameType: int(c.frameType, 1, 20, dc.frameType),
  };
  return {
    character,
    minutes: int(raw.minutes, 0, 59, d.minutes),
    seconds: int(raw.seconds, 0, 59, d.seconds),
    frames: int(raw.frames, 0, 59, d.frames),
    range: int(raw.range, 0, MAX_RANGE, d.range),
    finder: {
      fromMinutes: int(f.fromMinutes, 0, 59, d.finder.fromMinutes),
      toMinutes: int(f.toMinutes, 0, 59, d.finder.toMinutes),
      tune: bool(f.tune, d.finder.tune),
    },
    idFrame: raw.idFrame === null || raw.idFrame === undefined ? null : int(raw.idFrame, 0, 16_776_959, 0),
  };
}
