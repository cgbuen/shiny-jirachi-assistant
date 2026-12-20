import type { Progress } from '../core/planner';

// One way to run a long job as a generator, either in a worker or in 8 ms slices on the main thread.
// The plan scoring and the Identify play times use it. The Calculator's target search has its own older
// pair of files (`chunked-runner.ts`, `worker-runner.ts`) with the same shape.

/** `done` resolves to null when cancelled and rejects on failure. */
export interface Running<R> { done: Promise<R | null>; cancel(): void }
export type FromWorker<R> = { kind: 'progress'; progress: Progress } | { kind: 'done'; result: R };

/** The generator on the main thread in 8 ms slices. The fallback when no worker can be made, and used in tests. */
export function runChunked<J, R>(job: J, make: (job: J) => Generator<Progress, R>, onProgress: (p: Progress) => void): Running<R> {
  let cancelled = false;
  const done = new Promise<R | null>((resolve) => {
    const gen = make(job);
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
}

/** The job in a worker (an inline one works from file://); the slices above when no worker can be made. */
export function runInWorker<J, R>(job: J, makeWorker: () => Worker, fallback: () => Running<R>, onProgress: (p: Progress) => void): Running<R> {
  let worker: Worker;
  try {
    worker = makeWorker();
  } catch {
    return fallback();
  }
  let finish: (r: R | null) => void = () => {};
  let fail: (e: unknown) => void = () => {};
  const done = new Promise<R | null>((resolve, reject) => { finish = resolve; fail = reject; });
  worker.onmessage = (e: MessageEvent<FromWorker<R>>) => {
    if (e.data.kind === 'progress') onProgress(e.data.progress);
    else { worker.terminate(); finish(e.data.result); }
  };
  worker.onerror = (e) => { worker.terminate(); fail(new Error(e.message || 'The background worker failed.')); };
  worker.postMessage(job);
  return { done, cancel: () => { worker.terminate(); finish(null); } };
}

/** The worker side: run the generator, posting progress at most every 30 ms, then the result. */
export function serveJob<J, R>(make: (job: J) => Generator<Progress, R>): void {
  const ctx = self as unknown as { postMessage(m: FromWorker<R>): void; onmessage: ((e: MessageEvent<J>) => void) | null };
  ctx.onmessage = (e) => {
    const gen = make(e.data);
    let step = gen.next();
    let last = 0;
    while (!step.done) {
      const now = performance.now();
      if (now - last > 30) { last = now; ctx.postMessage({ kind: 'progress', progress: step.value }); }
      step = gen.next();
    }
    ctx.postMessage({ kind: 'done', result: step.value });
  };
}
