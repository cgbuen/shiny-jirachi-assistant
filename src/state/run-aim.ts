import { OUTCOMES, bestNudgeAt, type Nudge } from '../core/planner';
import { outcomeFor } from '../core/nudge';
import { runCharacter, type RunState } from './run';

/** The best nudge at the Run's target for the species ticked so far, or null (no target, or none reaches a shiny). */
export function runNudge(run: RunState): Nudge | null {
  if (run.target === null || run.id === null) return null;
  return bestNudgeAt(runCharacter(run), outcomeFor(run.seen), run.target, run.want ?? undefined);
}

/** The distinct shiny seeds the target can reach across the 8 encounter outcomes (just the wanted one when a nature was asked for). */
export function targetSeeds(run: RunState): number[] {
  if (run.target === null || run.id === null) return [];
  const c = runCharacter(run);
  const seeds = new Set<number>();
  for (const o of OUTCOMES) {
    const n = bestNudgeAt(c, o, run.target, run.want ?? undefined);
    if (n) seeds.add(n.seed);
  }
  return [...seeds];
}
