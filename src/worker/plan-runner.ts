import PlanWorker from './plan.worker?worker&inline';
import { runChunked, runInWorker } from './job-runner';
import { runPlanJob, type PlanRunner } from './plan-job';

/** Scoring on the main thread in slices. The fallback when no worker can be made, and used in tests. */
export const chunkedPlanRunner: PlanRunner = (job, onProgress) => runChunked(job, runPlanJob, onProgress);

/** Scores in an inline worker (works from file://), or in slices on the main thread when no worker can be made. */
export const workerPlanRunner: PlanRunner = (job, onProgress) =>
  runInWorker(job, () => new PlanWorker(), () => chunkedPlanRunner(job, onProgress), onProgress);
