import { describe, expect, it } from 'vitest';
import { spreadOf } from '../src/core/jirachi';
import { NATURES, describeNature, natureEffect, natureIndex } from '../src/core/natures';
import { SHINY_SEEDS } from '../src/core/shiny';

// Read-only reference outside the project (the owner's spreads list for all 65,536 seeds). The glob is empty
// when the file is not there, and then the file tests say so and stop.
const files = import.meta.glob('../../Jirachi_Spreads.txt', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const text = Object.values(files)[0];
/** SHA-256 of Jirachi_Spreads.txt as recorded when this task was written. */
const SPREADS_SHA256 = '05726f7b0c2dc27603ce52c41cd5091ec779699bddf1f569f38095faecd17d53';

const hex = (n: number, w: number) => n.toString(16).toUpperCase().padStart(w, '0');
const hash = async (s: string) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map((b) => hex(b, 2).toLowerCase()).join('');

describe('Jirachi spread from a seed', () => {
  it('seed 2354 gives PID B1CB01F5, IVs 31/3/11/25/11/17 and Mild', () => {
    const s = spreadOf(0x2354);
    expect(hex(s.pid, 8)).toBe('B1CB01F5');
    expect(s.ivs.join('/')).toBe('31/3/11/25/11/17');
    expect(s.nature).toBe('Mild');
    expect(s.shiny).toBe(false);
  });

  it('the nine shiny seeds are the ones marked shiny, and no others', () => {
    const marked: number[] = [];
    for (let seed = 0; seed < 65536; seed++) if (spreadOf(seed).shiny) marked.push(seed);
    expect(marked).toEqual([...SHINY_SEEDS]);
    expect(marked.map((s) => hex(s, 4))).toEqual(['353D', '3D60', '7236', '7360', '9359', 'A030', 'CF37', 'ECDD', 'F500']);
  });

  it('uses the low 16 bits of the seed only', () => {
    expect(spreadOf(0x12345)).toEqual({ ...spreadOf(0x2345), seed: 0x2345 });
  });

  it('every seed matches Jirachi_Spreads.txt: PID, IVs and nature (0 differences), and the file digest is the recorded one', async () => {
    if (text === undefined) { console.warn('Jirachi_Spreads.txt not found, skipped'); return; }
    expect(await hash(text)).toBe(SPREADS_SHA256);
    const lines = text.split(/\r?\n/);
    expect(lines[0]).toBe('SEED PID      HP Atk Def SpA SpD Spe  Nature');
    const body = lines.slice(1).filter((l) => l.trim() !== '');
    expect(body).toHaveLength(65536);
    let differences = 0;
    body.forEach((line, seed) => {
      const s = spreadOf(seed);
      const mine = `${hex(seed, 4)} ${hex(s.pid, 8)} (${s.ivs.join(', ')}) ${s.nature}`;
      if (!line.startsWith(mine)) { differences++; if (differences < 5) expect(line).toBe(mine); }
    });
    expect(differences).toBe(0);
  });
});

describe('nature table', () => {
  // Written out by hand from the game's table, independent of the rule in natures.ts.
  const TABLE: Record<string, string> = {
    Hardy: 'neutral', Lonely: '+Atk -Def', Brave: '+Atk -Spe', Adamant: '+Atk -SpA', Naughty: '+Atk -SpD',
    Bold: '+Def -Atk', Docile: 'neutral', Relaxed: '+Def -Spe', Impish: '+Def -SpA', Lax: '+Def -SpD',
    Timid: '+Spe -Atk', Hasty: '+Spe -Def', Serious: 'neutral', Jolly: '+Spe -SpA', Naive: '+Spe -SpD',
    Modest: '+SpA -Atk', Mild: '+SpA -Def', Quiet: '+SpA -Spe', Bashful: 'neutral', Rash: '+SpA -SpD',
    Calm: '+SpD -Atk', Gentle: '+SpD -Def', Sassy: '+SpD -Spe', Careful: '+SpD -SpA', Quirky: 'neutral',
  };
  it('has 25 natures in the game order and every effect matches the game', () => {
    expect(NATURES).toHaveLength(25);
    expect(Object.keys(TABLE)).toEqual([...NATURES]);
    NATURES.forEach((n, i) => expect(describeNature(i), n).toBe(TABLE[n]));
  });
  it('Adamant is +Atk -SpA, Naughty is +Atk -SpD and Mild is +SpA -Def (the printed list in the Python tool is wrong for the first two)', () => {
    expect(natureEffect(natureIndex('Adamant'))).toEqual({ up: 'Atk', down: 'SpA' });
    expect(natureEffect(natureIndex('Naughty'))).toEqual({ up: 'Atk', down: 'SpD' });
    expect(natureEffect(natureIndex('Mild'))).toEqual({ up: 'SpA', down: 'Def' });
  });
  it('five neutral natures raise and lower nothing, and the other twenty raise one stat and lower a different one', () => {
    const effects = NATURES.map((_, i) => natureEffect(i));
    expect(effects.filter((e) => e.up === null)).toHaveLength(5);
    for (const e of effects) if (e.up !== null) expect(e.up).not.toBe(e.down);
    expect(natureIndex(' mild ')).toBe(16);
    expect(natureIndex('Nope')).toBe(-1);
  });
});
