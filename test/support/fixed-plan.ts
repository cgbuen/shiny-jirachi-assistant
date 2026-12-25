import { SHINY_SEEDS } from '../../src/core/shiny';
import type { ComboRows, PlanJob, PlanRunner } from '../../src/worker/plan-job';

/**
 * A fixed target: a play time, the shiny seeds its nudges land on, and (default 8) how many outcomes reach them. Outcomes are taken in
 * `OUTCOMES` order, so the first ones are the likely ones: 8 is every outcome, 5 leaves out the three rarest.
 */
export type FixedTarget = number | { frames: number; seeds: number[]; coverage?: number; /** Outcomes per seed, taken one seed after another, when they differ from `coverage`. */ perSeed?: Record<number, number> };

const bit = (seed: number) => 1 << SHINY_SEEDS.indexOf(seed);

/** The per-outcome seed masks for a fixed target: each seed in `perSeed` gets the next run of outcomes, otherwise every seed gets the first `coverage`. */
function masksFor(x: { seeds: number[]; coverage: number; perSeed?: Record<number, number> | undefined }): number[] {
  const masks = new Array<number>(8).fill(0);
  if (x.perSeed === undefined) {
    for (let o = 0; o < Math.min(8, x.coverage); o++) masks[o] = x.seeds.reduce((m, sd) => m | bit(sd), 0);
    return masks;
  }
  let at = 0;
  for (const sd of x.seeds) {
    const n = x.perSeed[sd] ?? 0;
    for (let o = at; o < Math.min(8, at + n); o++) masks[o]! |= bit(sd);
    at += n;
  }
  return masks;
}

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
      starter, clock, rows: norm.filter((x) => x.frames >= job.lo && x.frames <= job.hi).map((x) => {
        const masks = masksFor(x);
        return { frames: x.frames, coverage: masks.filter((m) => m !== 0).length, seeds: x.seeds, masks };
      }),
    }));
    return { done: Promise.resolve(result), cancel: () => undefined };
  };
  return { runner, jobs };
}
