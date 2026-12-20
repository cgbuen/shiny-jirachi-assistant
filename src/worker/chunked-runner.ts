import { searchShiny, type ShinyTarget } from '../core/shiny';
import { LIST_LIMIT, type Runner, type SearchResult } from './protocol';

/**
 * Runs the same generator on the main thread in short slices. Used when a worker cannot be created
 * and in tests. About 1.4 times slower than a worker (tasks/spike.md) but the page stays smooth.
 */
export const chunkedRunner: Runner = (job, onProgress) => {
  let cancelled = false;
  const done = new Promise<SearchResult | null>((resolve) => {
    const gen = searchShiny(job.character, job.minFrames, job.maxFrames, job.tune);
    const slice = () => {
      if (cancelled) { resolve(null); return; }
      const end = performance.now() + 8;
      let step = gen.next();
      while (!step.done) {
        onProgress(step.value);
        if (performance.now() > end) { setTimeout(slice, 0); return; }
        step = gen.next();
      }
      resolve(finishResult(step.value));
    };
    setTimeout(slice, 0);
  });
  return { done, cancel: () => { cancelled = true; } };
};

const finishResult = (all: ShinyTarget[]): SearchResult => ({ targets: all.slice(0, LIST_LIMIT), totalMatches: all.length });
