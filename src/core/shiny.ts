import {
  MAX_FRAMES, fixedSum, timeWord,
  type BattleScene, type BattleStyle, type ButtonMode, type Character, type Sound, type TextSpeed,
} from './checksum';
import { clampInt } from './u32';

// The WISHMKR Jirachi from the Colosseum bonus disc. Its PID comes from the first two outputs of the
// 16-bit seed (the save's block-0 checksum). It is shiny when its PID against its own OT (TID 20043,
// SID 0) gives a value below 8, so the player's TID and SID never change which seeds are shiny.

const OT_TID = 20043;
const OT_SID = 0;

const next = (s: number): number => (Math.imul(s, 0x41c64e6d) + 0x6073) >>> 0;

export function pid(seed: number): number {
  const r1 = next(seed & 0xffff);
  const r2 = next(r1);
  return ((((r1 >>> 16) << 16) | (r2 >>> 16)) >>> 0);
}

export function isShiny(seed: number): boolean {
  const p = pid(seed);
  return ((OT_TID ^ OT_SID ^ (p >>> 16) ^ (p & 0xffff)) >>> 0) < 8;
}

/** All 16-bit checksums that give a shiny Jirachi, ascending. Computed at load, not hard-coded. */
export const SHINY_SEEDS: readonly number[] = Array.from({ length: 65536 }, (_, s) => s).filter(isShiny);

const SHINY_TABLE: Uint8Array = (() => {
  const t = new Uint8Array(65536);
  for (const s of SHINY_SEEDS) t[s] = 1;
  return t;
})();

/** True when this 16-bit checksum gives a shiny Jirachi (table lookup). */
export const isShinySeed = (seed: number): boolean => SHINY_TABLE[seed] === 1;

/** The six in-game options that are part of the save, so each combination shifts the checksum. */
export interface OptionVariant {
  textSpeed: TextSpeed;
  battleScene: BattleScene;
  battleStyle: BattleStyle;
  sound: Sound;
  buttonMode: ButtonMode;
  frameType: number;
}

export const variantOf = (c: Character): OptionVariant => ({
  textSpeed: c.textSpeed, battleScene: c.battleScene, battleStyle: c.battleStyle,
  sound: c.sound, buttonMode: c.buttonMode, frameType: c.frameType,
});

export const applyVariant = (c: Character, v: OptionVariant): Character => ({ ...c, ...v });

const TEXT_SPEEDS: readonly TextSpeed[] = ['Slow', 'Mid', 'Fast'];
const SCENES: readonly BattleScene[] = ['On', 'Off'];
const STYLES: readonly BattleStyle[] = ['Shift', 'Set'];
const SOUNDS: readonly Sound[] = ['Mono', 'Stereo'];
const BUTTONS: readonly ButtonMode[] = ['Normal', 'LR', 'L=A'];

/** All 3*2*2*2*3*20 = 1440 combinations, in the native order (text speed outermost, frame type innermost). */
export function allVariants(): OptionVariant[] {
  const out: OptionVariant[] = [];
  for (const textSpeed of TEXT_SPEEDS) for (const battleScene of SCENES) for (const battleStyle of STYLES)
    for (const sound of SOUNDS) for (const buttonMode of BUTTONS) for (let frameType = 1; frameType <= 20; frameType++)
      out.push({ textSpeed, battleScene, battleStyle, sound, buttonMode, frameType });
  return out;
}

/** Option changes needed to go from one variant to another, as text (for example `Frame type → 5`). */
export function changesBetween(from: OptionVariant, to: OptionVariant): string[] {
  const out: string[] = [];
  if (to.textSpeed !== from.textSpeed) out.push(`Text speed → ${to.textSpeed}`);
  if (to.battleScene !== from.battleScene) out.push(`Battle scene → ${to.battleScene}`);
  if (to.battleStyle !== from.battleStyle) out.push(`Battle style → ${to.battleStyle}`);
  if (to.sound !== from.sound) out.push(`Sound → ${to.sound}`);
  if (to.buttonMode !== from.buttonMode) out.push(`Button mode → ${to.buttonMode}`);
  if (to.frameType !== from.frameType) out.push(`Frame type → ${to.frameType}`);
  return out;
}

// Stable tie-break key. Same spelling as the native app so equal-time matches order the same way.
const KEY_TEXT = { Slow: 'slow', Mid: 'mid', Fast: 'fast' } as const;
const KEY_STYLE = { Shift: 'shift', Set: 'set' } as const;
const KEY_SOUND = { Mono: 'mono', Stereo: 'stereo' } as const;
const KEY_BUTTON = { Normal: 'normal', LR: 'lr', 'L=A': 'la' } as const;
export const variantKey = (v: OptionVariant): string =>
  `${KEY_TEXT[v.textSpeed]}${v.battleScene === 'On'}${KEY_STYLE[v.battleStyle]}${KEY_SOUND[v.sound]}${KEY_BUTTON[v.buttonMode]}${v.frameType}`;

/** Sum of every word except the play-time digits, for a character with this variant's options. */
export const variantBase = (c: Character, v: OptionVariant): number =>
  (fixedSum(applyVariant(c, v)) + timeWord(v.buttonMode, 0)) >>> 0;

/**
 * Calls `hit(frames, seed)` for every play time in `[lo, hi]` (already clamped) whose checksum is a shiny
 * seed, given `base` from `variantBase`. The loops split the time into minutes, seconds and frames so the
 * inner loop is a few additions.
 */
export function scanVariant(base: number, lo: number, hi: number, hit: (frames: number, seed: number) => void): void {
  const jMin = Math.floor(lo / 3600), jMax = Math.floor(hi / 3600);
  for (let m = jMin; m <= jMax; m++) {
    const sLo = m === jMin ? Math.floor((lo - m * 3600) / 60) : 0;
    const sHi = m === jMax ? Math.floor((hi - m * 3600) / 60) : 59;
    for (let s = sLo; s <= sHi; s++) {
      const row = m * 3600 + s * 60;
      const fLo = m === jMin && s === sLo ? lo - row : 0;
      const fHi = m === jMax && s === sHi ? hi - row : 59;
      const part = (base + s * 256 + m) >>> 0;
      for (let f = fLo; f <= fHi; f++) {
        const sum = (part + f * 65536) >>> 0;
        const seed = (((sum >>> 16) + (sum & 0xffff)) & 0xffff) >>> 0;
        if (SHINY_TABLE[seed] === 1) hit(row + f, seed);
      }
    }
  }
}

export interface ShinyTarget {
  frames: number;
  seed: number;
  /** Option changes needed, relative to the options searched from (empty = none). */
  changes: string[];
  variant: OptionVariant;
}

export interface SearchProgress { done: number; total: number }

/**
 * Every play time in `[minFrames, maxFrames]` (inclusive, clamped to 0..MAX_FRAMES) whose checksum is a
 * shiny seed for this character. With `tune`, all 1440 option combinations are tried. Otherwise the
 * options stay as set. Sorted by number of option changes, then time, then a stable key.
 * This is a generator so a worker can report progress. It yields after each option variant and returns all matches.
 */
export function* searchShiny(c: Character, minFrames: number, maxFrames: number, tune: boolean): Generator<SearchProgress, ShinyTarget[]> {
  const lo = Math.max(0, clampInt(minFrames, -1e9, 1e9));
  const hi = Math.min(MAX_FRAMES, clampInt(maxFrames, -1e9, 1e9));
  if (lo > hi) return [];
  const current = variantOf(c);
  const variants = tune ? allVariants() : [current];
  const found: ShinyTarget[] = [];
  const key = new Map<ShinyTarget, string>();
  for (let n = 0; n < variants.length; n++) {
    const v = variants[n]!;
    let changes: string[] | null = null;
    scanVariant(variantBase(c, v), lo, hi, (frames, seed) => {
      changes ??= changesBetween(current, v);
      found.push({ frames, seed, changes, variant: v });
    });
    yield { done: n + 1, total: variants.length };
  }
  for (const t of found) key.set(t, variantKey(t.variant));
  found.sort((a, b) =>
    a.changes.length - b.changes.length || a.frames - b.frames || (key.get(a)! < key.get(b)! ? -1 : key.get(a)! > key.get(b)! ? 1 : 0));
  return found;
}

export interface ShinySearchResult { targets: ShinyTarget[]; totalMatches: number }

/** Run the search to the end (no progress). `limit` caps the list, not the count. */
export function shinyTargets(c: Character, minFrames: number, maxFrames: number, tune: boolean, limit = 500): ShinySearchResult {
  const gen = searchShiny(c, minFrames, maxFrames, tune);
  let step = gen.next();
  while (!step.done) step = gen.next();
  return { targets: step.value.slice(0, limit), totalMatches: step.value.length };
}

/** Frame range for whole-minute input: `[minMin*3600, maxMin*3600 + 3599]`. */
export const minutesToFrames = (minMin: number, maxMin: number): [number, number] => [minMin * 3600, maxMin * 3600 + 3599];
