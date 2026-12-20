// What a WISHMKR Jirachi looks like for a given seed (the block-0 checksum). Generation per SPEC 5.10:
// five outputs of the same LCG used for the PID. The berry rule is unverified (SPEC 5.10).

import { isShiny } from './shiny';
import { NATURES, type Nature } from './natures';

export { NATURES };

const next = (s: number): number => (Math.imul(s, 0x41c64e6d) + 0x6073) >>> 0;

export type Berry = 'Salac' | 'Ganlon';

export interface Spread {
  seed: number;
  pid: number;
  nature: Nature;
  /** Shiny against the Jirachi's own OT (TID 20043, SID 0), so it does not depend on the player's ids. */
  shiny: boolean;
  /** HP, Atk, Def, SpA, SpD, Spe. */
  ivs: readonly [number, number, number, number, number, number];
  /** From the unverified rule: Salac if floor(r5 / 3) is even, otherwise Ganlon. */
  berry: Berry;
}

export function spreadOf(seed: number): Spread {
  const r1 = next(seed & 0xffff), r2 = next(r1), r3 = next(r2), r4 = next(r3), r5 = next(r4);
  const pid = (((r1 >>> 16) << 16) | (r2 >>> 16)) >>> 0;
  const v1 = r3 >>> 16, v2 = r4 >>> 16;
  return {
    seed: seed & 0xffff,
    pid,
    nature: NATURES[pid % 25]!,
    shiny: isShiny(seed),
    ivs: [v1 & 31, (v1 >> 5) & 31, (v1 >> 10) & 31, (v2 >> 5) & 31, (v2 >> 10) & 31, v2 & 31],
    berry: Math.floor((r5 >>> 16) / 3) % 2 === 0 ? 'Salac' : 'Ganlon',
  };
}
