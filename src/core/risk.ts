import type { Gender, Starter } from './checksum';
import { OUTCOME_WEIGHTS, bandOf, type ScoreBand } from './score';
import { FAINT_BY_OUTCOME } from './survival-table';

// The risk level (SPEC 5.4c). The app tells the user how likely a run is to go wrong, in three words. Two things can go wrong:
// no play time of the path reaches a shiny seed for the encounters the player meets (the target score), and the player's Pokemon faints
// (the rival battle and the wild battles leave no time to heal, and a faint ends the run). Both are chances, so the chance the run
// works is the product of the two and the risk is what is left. The difficulty of the save itself (the one-frame window) is not part of it.

export type RiskLevel = 'low' | 'medium' | 'high';
export const RISK_NAME: Record<RiskLevel, string> = { low: 'Low', medium: 'Medium', high: 'High' };

/** A chance of the run going wrong under this is Low, under `RISK_HIGH` is Medium, otherwise High. Judgment values. */
export const RISK_LOW = 0.15;
export const RISK_HIGH = 0.35;

/** The level of a chance (0 to 1) that the run goes wrong, or that the player faints. */
export const riskLevel = (chance: number): RiskLevel => (chance < RISK_LOW ? 'low' : chance < RISK_HIGH ? 'medium' : 'high');

/** The level of the path alone, from the target score: Great is Low, Good is Medium, Risky is High. */
const BAND_RISK: Record<ScoreBand, RiskLevel> = { great: 'low', good: 'medium', risky: 'high' };
export const pathRisk = (score: number): RiskLevel => BAND_RISK[bandOf(score)];

const ORDER: Record<RiskLevel, number> = { low: 0, medium: 1, high: 2 };
/** True when a run that works with this chance (0 to 1) has a risk level no higher than `max`. */
export const withinRisk = (success: number, max: RiskLevel): boolean => ORDER[riskLevel(1 - success)] <= ORDER[max];

/** The chance of fainting per encounter outcome (`OUTCOMES` order) for this gender and starter. */
export const faintByOutcome = (gender: Gender, starter: Starter): readonly number[] => FAINT_BY_OUTCOME[gender][starter];

/** The chance of fainting somewhere in the run, over all outcomes by how likely each is. */
export function faintChance(gender: Gender, starter: Starter): number {
  const f = faintByOutcome(gender, starter);
  return OUTCOME_WEIGHTS.reduce((sum, w, o) => sum + w * f[o]!, 0);
}
