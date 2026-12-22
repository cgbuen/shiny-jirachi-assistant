import TargetsWorker from './targets.worker?worker&inline';
import { chunkedRunner } from './chunked-runner';
import type { FromWorker, Runner, SearchResult } from './protocol';

/** Runs the search in an inline worker (works from file://, see tasks/spike.md), or in slices on the main thread when no worker can be made. */
export const workerRunner: Runner = (job, onProgress) => {
  let worker: Worker;
  try {
    worker = new TargetsWorker();
  } catch {
    return chunkedRunner(job, onProgress);
  }
  let finish: (r: SearchResult | null) => void = () => {};
  let fail: (e: unknown) => void = () => {};
  const done = new Promise<SearchResult | null>((resolve, reject) => { finish = resolve; fail = reject; });
  worker.onmessage = (e: MessageEvent<FromWorker>) => {
    if (e.data.kind === 'progress') onProgress(e.data.progress);
    else { worker.terminate(); finish(e.data.result); }
  };
  worker.onerror = (e) => { worker.terminate(); fail(new Error(e.message || 'The search worker failed.')); };
  worker.postMessage(job);
  return { done, cancel: () => { worker.terminate(); finish(null); } };
};
