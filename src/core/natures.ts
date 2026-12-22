// The standard Gen III nature table. Index = PID mod 25. Oracle: the game's table, not the printed list in
// `Jirachi Search.py` (that list shows Adamant and Naughty as +Def, which is wrong. Its seed search does
// not use it). Rule: the raised stat is index div 5 and the lowered stat is index mod 5, over
// Atk, Def, Spe, SpA, SpD. When they are equal the nature is neutral.

export const NATURES = [
  'Hardy', 'Lonely', 'Brave', 'Adamant', 'Naughty', 'Bold', 'Docile', 'Relaxed', 'Impish', 'Lax', 'Timid', 'Hasty', 'Serious',
  'Jolly', 'Naive', 'Modest', 'Mild', 'Quiet', 'Bashful', 'Rash', 'Calm', 'Gentle', 'Sassy', 'Careful', 'Quirky',
] as const;
export type Nature = (typeof NATURES)[number];

/** Stat order used everywhere in the identifier: HP, Atk, Def, SpA, SpD, Spe. */
export const STATS = ['HP', 'Atk', 'Def', 'SpA', 'SpD', 'Spe'] as const;
export type StatName = (typeof STATS)[number];

const BOOSTABLE: readonly StatName[] = ['Atk', 'Def', 'Spe', 'SpA', 'SpD'];

export interface NatureEffect { up: StatName | null; down: StatName | null }

export function natureEffect(index: number): NatureEffect {
  const up = BOOSTABLE[Math.floor(index / 5)]!;
  const down = BOOSTABLE[index % 5]!;
  return up === down ? { up: null, down: null } : { up, down };
}

/** Index of a nature by name (case-insensitive), or -1. */
export const natureIndex = (name: string): number => NATURES.findIndex((n) => n.toLowerCase() === name.trim().toLowerCase());

/** "+Atk -SpA", or "neutral". */
export function describeNature(index: number): string {
  const e = natureEffect(index);
  return e.up === null ? 'neutral' : `+${e.up} -${e.down}`;
}
