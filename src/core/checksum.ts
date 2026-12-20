// Port of the native RSChecksum model (SeedSettings.swift, which ports rschecksum v1.0.0):
// the checksum is the sum modulo 2^32 of eight 32-bit words, folded to 16 bits.
// Verified against golden data generated from the Swift source (test/golden/checksum.json).
import { CHARSET } from './charset';
import { add32, clampInt, shl32, sum32 } from './u32';

export type Gender = 'Boy' | 'Girl';
export type Clock = '00:00' | 'XX:00' | 'XX:01-59';
export type Starter = 'Treecko' | 'Torchic' | 'Mudkip';
export type TextSpeed = 'Slow' | 'Mid' | 'Fast';
export type BattleScene = 'On' | 'Off';
export type BattleStyle = 'Shift' | 'Set';
export type Sound = 'Mono' | 'Stereo';
export type ButtonMode = 'Normal' | 'LR' | 'L=A';

/** Everything the checksum depends on except the play time. */
export interface Character {
  name: string;
  gender: Gender;
  tid: number;
  sid: number;
  clock: Clock;
  starter: Starter;
  seenZigzagoon: boolean;
  seenWurmple: boolean;
  seenWingull: boolean;
  textSpeed: TextSpeed;
  battleScene: BattleScene;
  battleStyle: BattleStyle;
  sound: Sound;
  buttonMode: ButtonMode;
  frameType: number;
}

export const MAX_NAME_LENGTH = 7;
/** 59m 59s 59f, the original's upper limit. */
export const MAX_FRAMES = 215_999;

export const DEFAULT_CHARACTER: Character = {
  name: '',
  gender: 'Boy',
  tid: 0,
  sid: 0,
  clock: 'XX:00',
  starter: 'Treecko',
  seenZigzagoon: false,
  seenWurmple: false,
  seenWingull: false,
  textSpeed: 'Mid',
  battleScene: 'On',
  battleStyle: 'Shift',
  sound: 'Mono',
  buttonMode: 'Normal',
  frameType: 1,
};

const CLOCK_WORD: Record<Clock, number> = { '00:00': 0x0000_0001, 'XX:00': 0x0018_0000, 'XX:01-59': 0x3c17_0000 };
const STARTER_WORD: Record<Starter, number> = { Treecko: 0x0800_0000, Torchic: 0x4000_0000, Mudkip: 0x0000_0002 };
/** The two starters the game marks as seen for each choice (derived, not editable). */
const SEEN_STARTERS: Record<Starter, readonly [Starter, Starter]> = {
  Treecko: ['Treecko', 'Torchic'],
  Torchic: ['Torchic', 'Mudkip'],
  Mudkip: ['Treecko', 'Mudkip'],
};
const TEXT_SPEED_WORD: Record<TextSpeed, number> = { Slow: 0, Mid: 1, Fast: 2 };
const BUTTON_WORD: Record<ButtonMode, number> = { Normal: 0, LR: 0x0100_0000, 'L=A': 0x0200_0000 };

const segmenter = new Intl.Segmenter('en', { granularity: 'grapheme' });

/** The name as the native code sees it: the first 7 characters (grapheme clusters), invalid ones dropped. */
function nameCodes(name: string): number[] {
  const codes: number[] = [];
  let count = 0;
  for (const { segment } of segmenter.segment(name)) {
    if (count++ >= MAX_NAME_LENGTH) break;
    const code = CHARSET.get(segment);
    if (code !== undefined) codes.push(code);
  }
  return codes;
}

export function nameWord(name: string): number {
  const codes = nameCodes(name);
  let word = 0xff00_0000;
  for (let i = 0; i < MAX_NAME_LENGTH; i++) {
    const code = i < codes.length ? codes[i]! : 0xff; // missing characters count as 0xFF
    word = add32(word, shl32(code, (i % 4) * 8));
  }
  return word;
}

export const idWord = (c: Character): number => add32(clampInt(c.tid, 0, 65535) * 65536, c.gender === 'Girl' ? 1 : 0);
export const secretWord = (c: Character): number => clampInt(c.sid, 0, 65535);

export function optionsWord(c: Character): number {
  let word = TEXT_SPEED_WORD[c.textSpeed];
  if (c.battleScene === 'Off') word = add32(word, 1024);
  if (c.battleStyle === 'Set') word = add32(word, 512);
  if (c.sound === 'Stereo') word = add32(word, 256);
  return add32(word, (clampInt(c.frameType, 1, 20) - 1) * 8);
}

export const starterWord = (c: Character): number => STARTER_WORD[c.starter];

export function seenWord(c: Character): number {
  let word = SEEN_STARTERS[c.starter].reduce((acc, s) => add32(acc, STARTER_WORD[s]), 0);
  word = add32(word, 0x10); // Poochyena is always seen
  if (c.seenZigzagoon) word = add32(word, 0x40);
  if (c.seenWurmple) word = add32(word, 0x100);
  if (c.seenWingull) word = add32(word, 0x20_0000);
  return word;
}

export const clockWord = (c: Character): number => CLOCK_WORD[c.clock];

/** Play-time word for a total frame count: button mode, frames, seconds, minutes. */
export function timeWord(buttonMode: ButtonMode, totalFrames: number): number {
  const j = clampInt(totalFrames, 0, MAX_FRAMES);
  const minutes = Math.floor(j / 3600);
  const seconds = Math.floor(j / 60) % 60;
  const frames = j % 60;
  return sum32(BUTTON_WORD[buttonMode], frames * 65536, seconds * 256, minutes);
}

/** Every word except the play-time/button-mode word, which varies per row. */
export const fixedSum = (c: Character): number =>
  sum32(nameWord(c.name), idWord(c), secretWord(c), optionsWord(c), starterWord(c), seenWord(c), clockWord(c));

/** Fold a 32-bit sum to 16 bits. */
export const fold = (n: number): number => (((n >>> 16) + (n & 0xffff)) & 0xffff) >>> 0;

/** The 16-bit checksum for a character at a play time (total frames). */
export const checksumAt = (c: Character, totalFrames: number): number =>
  fold(add32(fixedSum(c), timeWord(c.buttonMode, totalFrames)));

export const hex4 = (n: number): string => n.toString(16).toUpperCase().padStart(4, '0');

/** Total frames from the three play-time fields, each clamped to 0..59. */
export const playTimeFrames = (minutes: number, seconds: number, frames: number): number =>
  (clampInt(minutes, 0, 59) * 60 + clampInt(seconds, 0, 59)) * 60 + clampInt(frames, 0, 59);

/** "08m 02s 27F", the native table's format. */
export const formatPlayTime = (j: number): string =>
  `${String(Math.floor(j / 3600)).padStart(2, '0')}m ${String(Math.floor(j / 60) % 60).padStart(2, '0')}s ${String(j % 60).padStart(2, '0')}F`;

export interface ResultRow {
  /** Total play-time frames this row represents (unique). */
  frames: number;
  time: string;
  /** Frames from the entered play time. */
  shift: number;
  /** Four hex digits. */
  checksum: string;
}

/** Checksums for play times from `range` frames before to `range` frames after `center`, clamped to 0..MAX_FRAMES. */
export function results(c: Character, center: number, range: number): ResultRow[] {
  const lower = Math.max(0, center - range);
  const upper = Math.min(MAX_FRAMES, center + range);
  if (lower > upper) return [];
  const base = fixedSum(c);
  const rows: ResultRow[] = [];
  for (let j = lower; j <= upper; j++) {
    rows.push({
      frames: j,
      time: formatPlayTime(j),
      shift: j - center,
      checksum: hex4(fold(add32(base, timeWord(c.buttonMode, j)))),
    });
  }
  return rows;
}
