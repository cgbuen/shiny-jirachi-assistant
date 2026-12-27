import type { Character, Clock, Starter } from '../core/checksum';
import type { Running } from './job-runner';
import { scoreWindow, type Progress } from '../core/planner';

/** Score starter and clock combinations over a play-time window (Run screen, Target step). */
export interface PlanJob {
  character: Character;
  combos: ReadonlyArray<{ starter: Starter; clock: Clock }>;
  /** Inclusive play-time window in frames. */
  lo: number;
  hi: number;
  /** Desired shiny seeds (SPEC 5.4d). Left out: any of the nine. */
  want?: readonly number[] | undefined;
}

/**
 * A scored play time as sent back: where it is, how many of the 8 outcomes it reaches, the distinct shiny seeds its nudges land on
 * (sorted), and per outcome (in `OUTCOMES` order) which shiny seeds some option combination takes it to (bit i is `SHINY_SEEDS[i]`).
 * The score and the ranking are worked out from the masks on the page, because they depend on the time now.
 */
export interface PlanRow { frames: number; coverage: number; seeds: number[]; masks: number[] }

export interface ComboRows { starter: Starter; clock: Clock; rows: PlanRow[] }

/** Starts scoring. `done` resolves to null when cancelled and rejects on failure. */
export type RunningPlan = Running<ComboRows[]>;
export type PlanRunner = (job: PlanJob, onProgress: (p: Progress) => void) => RunningPlan;

/**
 * The scoring itself, as a generator so a worker or a sliced main-thread loop can drive it. Only play times
 * with at least one covered outcome are kept, and only frames, coverage, the seeds reached and the masks are sent back: the
 * per-outcome nudges are recomputed for the one play time the user picks.
 */
export function* runPlanJob(job: PlanJob): Generator<Progress, ComboRows[]> {
  const out: ComboRows[] = [];
  const n = job.combos.length;
  for (let i = 0; i < n; i++) {
    const { starter, clock } = job.combos[i]!;
    const g = scoreWindow({ ...job.character, starter, clock }, job.lo, job.hi, job.want);
    let s = g.next();
    while (!s.done) { yield { done: i * 1000 + (1000 * s.value.done) / s.value.total, total: n * 1000 }; s = g.next(); }
    out.push({ starter, clock, rows: s.value.map((r) => ({
      frames: r.frames, coverage: r.coverage,
      seeds: [...new Set(r.nudges.flatMap((nd) => (nd ? [nd.seed] : [])))].sort((a, b) => a - b),
      masks: r.masks,
    })) });
  }
  return out;
}
