import type { ComboRows, PlanJob, PlanRunner } from '../../src/worker/plan-job';

/**
 * A plan runner for UI tests that need a known list of targets: it skips the planner and returns the given
 * play times (frames) for every combination, all at full coverage. Every job it was given is kept in `jobs`.
 */
export function fixedPlanRunner(frames: readonly number[], seeds: number[] = [0xf500]): { runner: PlanRunner; jobs: PlanJob[] } {
  const jobs: PlanJob[] = [];
  const runner: PlanRunner = (job) => {
    jobs.push(job);
    const result: ComboRows[] = job.combos.map(({ starter, clock }) => ({
      starter, clock, rows: frames.filter((f) => f >= job.lo && f <= job.hi).map((f) => ({ frames: f, coverage: 8, worst: 0, seeds })),
    }));
    return { done: Promise.resolve(result), cancel: () => undefined };
  };
  return { runner, jobs };
}
