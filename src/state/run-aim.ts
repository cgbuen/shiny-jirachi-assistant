import { OUTCOMES, bestNudgeAt, type Nudge, type Want } from '../core/planner';
import { wantedSeeds } from '../core/desired';
import { outcomeFor } from '../core/nudge';
import { runCharacter, type RunState } from './run';

/** What a nudge may land on: the nature picked with the target, else the desired natures. */
export const aimWant = (run: RunState): Want => run.want ?? wantedSeeds(run.plan.natures);

/** The best nudge at the Run's target for the species ticked so far, or null (no target, or none reaches a shiny). */
export function runNudge(run: RunState): Nudge | null {
  if (run.target === null || run.id === null) return null;
  return bestNudgeAt(runCharacter(run), outcomeFor(run.seen), run.target, aimWant(run));
}

/** The distinct shiny seeds the target can reach across the 8 encounter outcomes (only desired natures, or the one picked with the target). */
export function targetSeeds(run: RunState): number[] {
  if (run.target === null || run.id === null) return [];
  const c = runCharacter(run);
  const seeds = new Set<number>();
  for (const o of OUTCOMES) {
    const n = bestNudgeAt(c, o, run.target, aimWant(run));
    if (n) seeds.add(n.seed);
  }
  return [...seeds];
}
