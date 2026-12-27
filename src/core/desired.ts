// Desired natures (SPEC 5.4d). Each of the nine shiny seeds has its own nature, so a choice of natures is a choice of seeds.

import { spreadOf } from './jirachi';
import { SHINY_SEEDS } from './shiny';

export const natureOf = (seed: number): string => spreadOf(seed).nature;

/** The nine shiny seeds in the order of their nature names. */
export const SEEDS_BY_NATURE: readonly number[] = [...SHINY_SEEDS].sort((a, b) => natureOf(a).localeCompare(natureOf(b)));

/** The seeds to narrow searches to, or undefined when all nine are desired. */
export const wantedSeeds = (natures: readonly number[]): readonly number[] | undefined =>
  (natures.length >= SHINY_SEEDS.length ? undefined : natures);

/** The names, alphabetical and comma separated. */
export const natureNames = (seeds: readonly number[]): string => SEEDS_BY_NATURE.filter((s) => seeds.includes(s)).map(natureOf).join(', ');

/** Three or more names are given as a count, so a one-line summary stays short. */
const NAMED_UP_TO = 2;

/** The summary of the Plan step's Desired natures control. */
export function desiredSummary(natures: readonly number[]): string {
  if (natures.length >= SHINY_SEEDS.length) return 'any';
  if (natures.length === 0) return 'none';
  return natures.length <= NAMED_UP_TO ? natureNames(natures) : `${natures.length} of ${SHINY_SEEDS.length}`;
}

/** What the collapsed Plan row adds, or '' when any nature will do. */
export function planRowNatures(natures: readonly number[]): string {
  if (natures.length >= SHINY_SEEDS.length) return '';
  if (natures.length === 0) return 'no natures';
  return natures.length <= NAMED_UP_TO ? natureNames(natures) : `${natures.length} natures`;
}
