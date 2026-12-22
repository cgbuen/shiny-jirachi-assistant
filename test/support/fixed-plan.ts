import { SHINY_SEEDS } from '../../src/core/shiny';
import type { ComboRows, PlanJob, PlanRunner } from '../../src/worker/plan-job';

/** A fixed target: a play time, the shiny seeds its nudges land on, and (default 8) how many outcomes each of them takes. */
export type FixedTarget = number | { frames: number; seeds: number[]; coverage?: number; /** Outcomes per seed, when they differ from `coverage` for every listed seed. */ perSeed?: Record<number, number> };

/**
 * A plan runner for UI tests that need a known list of targets: it skips the planner and returns the given
 * play times (frames) for every combination, all at full coverage. Every job it was given is kept in `jobs`.
 * A target may name its own seeds, to test lists with several natures.
 */
export function fixedPlanRunner(targets: readonly FixedTarget[], seeds: number[] = [0xf500]): { runner: PlanRunner; jobs: PlanJob[] } {
  const jobs: PlanJob[] = [];
  const norm = targets.map((x) => (typeof x === 'number' ? { frames: x, seeds, coverage: 8 } : { coverage: 8, ...x }));
  const runner: PlanRunner = (job) => {
    jobs.push(job);
    const result: ComboRows[] = job.combos.map(({ starter, clock }) => ({
      starter, clock, rows: norm.filter((x) => x.frames >= job.lo && x.frames <= job.hi).map((x) => ({
        frames: x.frames, coverage: x.coverage, worst: 0, seeds: x.seeds,
        seedCoverage: SHINY_SEEDS.map((s) => ('perSeed' in x && x.perSeed?.[s] !== undefined ? x.perSeed[s]! : x.seeds.includes(s) ? x.coverage : 0)),
      })),
    }));
    return { done: Promise.resolve(result), cancel: () => undefined };
  };
  return { runner, jobs };
}
