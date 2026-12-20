import { runPlanJob, type PlanFromWorker, type PlanJob } from './plan-job';

const ctx = self as unknown as { postMessage(m: PlanFromWorker): void; onmessage: ((e: MessageEvent<PlanJob>) => void) | null };

ctx.onmessage = (e) => {
  const gen = runPlanJob(e.data);
  let step = gen.next();
  let last = 0;
  while (!step.done) {
    const now = performance.now();
    if (now - last > 30) { last = now; ctx.postMessage({ kind: 'progress', progress: step.value }); }
    step = gen.next();
  }
  ctx.postMessage({ kind: 'done', result: step.value });
};
