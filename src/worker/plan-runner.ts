import PlanWorker from './plan.worker?worker&inline';
import { runPlanJob, type ComboRows, type PlanFromWorker, type PlanRunner } from './plan-job';

/** Same generator, on the main thread in 8 ms slices. The fallback when no worker can be made, and used in tests. */
export const chunkedPlanRunner: PlanRunner = (job, onProgress) => {
  let cancelled = false;
  const done = new Promise<ComboRows[] | null>((resolve) => {
    const gen = runPlanJob(job);
    const slice = () => {
      if (cancelled) { resolve(null); return; }
      const end = performance.now() + 8;
      let step = gen.next();
      while (!step.done) {
        onProgress(step.value);
        if (performance.now() > end) { setTimeout(slice, 0); return; }
        step = gen.next();
      }
      resolve(step.value);
    };
    setTimeout(slice, 0);
  });
  return { done, cancel: () => { cancelled = true; } };
};

/** Scores in an inline worker (works from file://); falls back to slices on the main thread. */
export const workerPlanRunner: PlanRunner = (job, onProgress) => {
  let worker: Worker;
  try {
    worker = new PlanWorker();
  } catch {
    return chunkedPlanRunner(job, onProgress);
  }
  let finish: (r: ComboRows[] | null) => void = () => {};
  let fail: (e: unknown) => void = () => {};
  const done = new Promise<ComboRows[] | null>((resolve, reject) => { finish = resolve; fail = reject; });
  worker.onmessage = (e: MessageEvent<PlanFromWorker>) => {
    if (e.data.kind === 'progress') onProgress(e.data.progress);
    else { worker.terminate(); finish(e.data.result); }
  };
  worker.onerror = (e) => { worker.terminate(); fail(new Error(e.message || 'The planning worker failed.')); };
  worker.postMessage(job);
  return { done, cancel: () => { worker.terminate(); finish(null); } };
};
