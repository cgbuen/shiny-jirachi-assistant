import { describe, expect, it } from 'vitest';
import golden from './golden/checksum.json';
import {
  type ButtonMode, type Character, type Clock, type Gender, type Starter, type TextSpeed, type BattleScene,
  type BattleStyle, type Sound,
  DEFAULT_CHARACTER, MAX_FRAMES, checksumAt, fixedSum, fold, formatPlayTime, hex4, idWord, nameWord, optionsWord,
  playTimeFrames, results, seenWord, secretWord, starterWord, clockWord, timeWord,
} from '../src/core/checksum';
import { CHARSET } from '../src/core/charset';

// One golden vector as written by tools/golden/checksum.swift.
interface GoldenInput {
  name: string; gender: string; tid: number; sid: number; clock: string; starter: string;
  seenZigzagoon: boolean; seenWurmple: boolean; seenWingull: boolean;
  textSpeed: string; battleScene: string; battleStyle: string; sound: string; buttonMode: string;
  frameType: number; totalFrames: number;
}
interface GoldenVector { label: string; input: GoldenInput; output: { checksum: string; words: Record<string, string> } }

function toCharacter(i: GoldenInput): { c: Character; frames: number } {
  return {
    frames: i.totalFrames,
    c: {
      name: i.name, gender: i.gender as Gender, tid: i.tid, sid: i.sid, clock: i.clock as Clock, starter: i.starter as Starter,
      seenZigzagoon: i.seenZigzagoon, seenWurmple: i.seenWurmple, seenWingull: i.seenWingull,
      textSpeed: i.textSpeed as TextSpeed, battleScene: i.battleScene as BattleScene, battleStyle: i.battleStyle as BattleStyle,
      sound: i.sound as Sound, buttonMode: i.buttonMode as ButtonMode, frameType: i.frameType,
    },
  };
}
const hex8 = (n: number) => n.toString(16).toUpperCase().padStart(8, '0');

// Reference character R and the spec's literal values (independent of the golden file).
const R: Character = {
  name: '\uFF3A\uFF3A\uFF3A\uFF27\uFF27', gender: 'Boy', tid: 17070, sid: 2128, clock: 'XX:00', starter: 'Mudkip',
  seenZigzagoon: true, seenWurmple: false, seenWingull: false,
  textSpeed: 'Fast', battleScene: 'Off', battleStyle: 'Set', sound: 'Stereo', buttonMode: 'L=A', frameType: 2,
};
const f = (m: number, s: number, fr: number) => playTimeFrames(m, s, fr);

describe('spec reference values', () => {
  it('R at 8m02s27f is F500 and at 8m02s24f is F4FD', () => {
    expect(hex4(checksumAt(R, f(8, 2, 27)))).toBe('F500');
    expect(hex4(checksumAt(R, f(8, 2, 24)))).toBe('F4FD');
  });
  it('Jay with default options at 0 is 25D9', () => {
    const jay: Character = { ...DEFAULT_CHARACTER, name: '\uFF2A\uFF41\uFF59', clock: 'XX:00', starter: 'Treecko' };
    expect(hex4(checksumAt(jay, 0))).toBe('25D9');
  });
  it('one minute with one frame fewer leaves the checksum unchanged', () => {
    expect(checksumAt(R, f(9, 2, 26))).toBe(checksumAt(R, f(8, 2, 27)));
    expect(checksumAt(R, f(8, 2, 27) + 1)).toBe((checksumAt(R, f(8, 2, 27)) + 1) & 0xffff);
  });
});

describe('charset', () => {
  it('has the 76 characters of the game table with unique codes except the full-width space', () => {
    expect(CHARSET.size).toBe(76);
    expect(CHARSET.get('\u3000')).toBe(0);
    expect(CHARSET.get('\uFF21')).toBe(187); // Ａ
    expect(CHARSET.get('\uFF5A')).toBe(238); // ｚ
    expect(CHARSET.get('A')).toBeUndefined(); // ASCII is not accepted
    const codes = [...CHARSET.values()];
    expect(new Set(codes).size).toBe(76);
  });
});

describe('golden data from the native Swift code', () => {
  const g = golden as unknown as {
    named: GoldenVector[]; random: GoldenVector[]; clamp: (GoldenVector & { minutes?: number; seconds?: number; frames?: number; checksum?: string; totalFrames?: number })[];
    names: GoldenVector[];
    results: { label: string; input: GoldenInput; range: number; rows: { frames: number; time: string; shift: number; checksum: string }[] }[];
  };
  const check = (v: GoldenVector) => {
    const { c, frames } = toCharacter(v.input);
    const w = v.output.words;
    expect(hex8(nameWord(c.name))).toBe(w.name);
    expect(hex8(idWord(c))).toBe(w.id);
    expect(hex8(secretWord(c))).toBe(w.secret);
    expect(hex8(optionsWord(c))).toBe(w.options);
    expect(hex8(starterWord(c))).toBe(w.starter);
    expect(hex8(seenWord(c))).toBe(w.seen);
    expect(hex8(clockWord(c))).toBe(w.clock);
    expect(hex8(timeWord(c.buttonMode, frames))).toBe(w.time);
    expect(hex4(checksumAt(c, frames))).toBe(v.output.checksum);
  };

  it('has the expected amount of data', () => {
    expect(g.named).toHaveLength(3);
    expect(g.random).toHaveLength(600);
    expect(g.names.length).toBeGreaterThanOrEqual(10);
  });
  it('named vectors match word by word', () => g.named.forEach(check));
  it('600 random vectors match word by word', () => g.random.forEach(check));
  it('name edge cases match (invalid characters, truncation, combining marks)', () => g.names.forEach(check));
  it('out-of-range inputs clamp like the native model', () => {
    for (const v of g.clamp) {
      if (v.minutes !== undefined) {
        const frames = playTimeFrames(v.minutes, v.seconds!, v.frames!);
        expect(frames).toBe(v.totalFrames);
        const c = { ...DEFAULT_CHARACTER, name: '\uFF21' };
        expect(hex4(checksumAt(c, frames))).toBe(v.checksum);
      } else {
        check(v);
      }
    }
  });
  it('results tables match row by row, including both clamped edges', () => {
    for (const t of g.results) {
      const { c, frames } = toCharacter(t.input);
      const rows = results(c, frames, t.range);
      expect(rows, t.label).toEqual(t.rows);
    }
  });
});

describe('boundaries and structure', () => {
  const extremes: [number, number][] = [[0, 0], [65535, 65535], [0, 65535], [65535, 0]];
  it('handles TID and SID extremes, frame types 1 and 20, and play times 0 and the maximum without leaving 16 bits', () => {
    for (const [tid, sid] of extremes) {
      for (const frameType of [1, 20]) {
        for (const frames of [0, MAX_FRAMES]) {
          const v = checksumAt({ ...R, tid, sid, frameType }, frames);
          expect(Number.isInteger(v)).toBe(true);
          expect(v).toBeGreaterThanOrEqual(0);
          expect(v).toBeLessThanOrEqual(0xffff);
        }
      }
    }
  });
  it('frame type changes the checksum by 8 per step', () => {
    const a = fixedSum({ ...R, frameType: 5 });
    const b = fixedSum({ ...R, frameType: 6 });
    expect(b - a).toBe(8);
  });
  it('fold adds the halves and drops the carry out of 16 bits', () => {
    expect(fold(0x0001_0001)).toBe(2);
    expect(fold(0xffff_ffff)).toBe(0xfffe);
    expect(fold(0)).toBe(0);
  });
  it('results has 2*range+1 rows when not clamped, the shift-0 row at the center, and clamps at both ends', () => {
    const mid = results(R, f(8, 2, 27), 60);
    expect(mid).toHaveLength(121);
    expect(mid[60]).toMatchObject({ shift: 0, checksum: 'F500', time: '08m 02s 27F' });
    expect(results(R, 10, 60)[0]!.frames).toBe(0);
    expect(results(R, MAX_FRAMES - 5, 60).at(-1)!.frames).toBe(MAX_FRAMES);
    expect(results(R, 100, 0)).toHaveLength(1);
  });
  it('formats play time like the native table', () => {
    expect(formatPlayTime(0)).toBe('00m 00s 00F');
    expect(formatPlayTime(MAX_FRAMES)).toBe('59m 59s 59F');
  });
});
