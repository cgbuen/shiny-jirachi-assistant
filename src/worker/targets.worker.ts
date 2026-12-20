import { searchShiny } from '../core/shiny';
import { LIST_LIMIT, type FromWorker, type ToWorker } from './protocol';

// Runs one search per message. Progress is sent every few variants so the page can draw a bar
// without being flooded.
const ctx = self as unknown as { postMessage(m: FromWorker): void; onmessage: ((e: MessageEvent<ToWorker>) => void) | null };

ctx.onmessage = (e) => {
  const job = e.data;
  const gen = searchShiny(job.character, job.minFrames, job.maxFrames, job.tune);
  let step = gen.next();
  let last = 0;
  while (!step.done) {
    const now = performance.now();
    if (now - last > 30) { last = now; ctx.postMessage({ kind: 'progress', progress: step.value }); }
    step = gen.next();
  }
  ctx.postMessage({ kind: 'done', result: { targets: step.value.slice(0, LIST_LIMIT), totalMatches: step.value.length } });
};
