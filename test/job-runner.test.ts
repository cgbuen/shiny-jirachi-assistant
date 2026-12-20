import { describe, expect, it, vi } from 'vitest';
import { runChunked, runInWorker, type FromWorker } from '../src/worker/job-runner';
import { playTimesFor, playTimesSteps } from '../src/core/identify';
import { chunkedTimesRunner } from '../src/worker/times-runner';
import type { Character } from '../src/core/checksum';
import type { Progress } from '../src/core/planner';

function* count(n: number): Generator<Progress, number> {
  for (let i = 0; i < n; i++) yield { done: i, total: n };
  return n * 10;
}

describe('runChunked', () => {
  it('returns the generator result and reports progress', async () => {
    const seen: number[] = [];
    const r = await runChunked(5, count, (p) => seen.push(p.done)).done;
    expect(r).toBe(50);
    expect(seen).toEqual([0, 1, 2, 3, 4]);
  });
  it('resolves to null when cancelled before it finishes', async () => {
    const running = runChunked(5, count, () => {});
    running.cancel();
    expect(await running.done).toBeNull();
  });
});

class FakeWorker {
  onmessage: ((e: MessageEvent<FromWorker<number>>) => void) | null = null;
  onerror: ((e: ErrorEvent) => void) | null = null;
  terminated = false;
  posted: unknown[] = [];
  postMessage(m: unknown) { this.posted.push(m); }
  terminate() { this.terminated = true; }
  say(m: FromWorker<number>) { this.onmessage!({ data: m } as MessageEvent<FromWorker<number>>); }
}
const asWorker = (w: FakeWorker) => w as unknown as Worker;

describe('runInWorker', () => {
  it('sends the job, passes progress through and resolves with the result, then ends the worker', async () => {
    const w = new FakeWorker();
    const seen: Progress[] = [];
    const running = runInWorker<string, number>('job', () => asWorker(w), () => { throw new Error('no fallback'); }, (p) => seen.push(p));
    expect(w.posted).toEqual(['job']);
    w.say({ kind: 'progress', progress: { done: 1, total: 4 } });
    w.say({ kind: 'done', result: 42 });
    expect(await running.done).toBe(42);
    expect(seen).toEqual([{ done: 1, total: 4 }]);
    expect(w.terminated).toBe(true);
  });
  it('rejects with the worker error and ends the worker', async () => {
    const w = new FakeWorker();
    const running = runInWorker<string, number>('job', () => asWorker(w), () => { throw new Error('x'); }, () => {});
    w.onerror!({ message: 'boom' } as ErrorEvent);
    await expect(running.done).rejects.toThrow('boom');
    expect(w.terminated).toBe(true);
  });
  it('cancel ends the worker and resolves to null', async () => {
    const w = new FakeWorker();
    const running = runInWorker<string, number>('job', () => asWorker(w), () => { throw new Error('x'); }, () => {});
    running.cancel();
    expect(w.terminated).toBe(true);
    expect(await running.done).toBeNull();
  });
  it('uses the fallback when no worker can be made', async () => {
    const fallback = vi.fn(() => runChunked(3, count, () => {}));
    const running = runInWorker<number, number>(3, () => { throw new Error('no workers here'); }, fallback, () => {});
    expect(fallback).toHaveBeenCalledOnce();
    expect(await running.done).toBe(30);
  });
});

const R: Character = {
  name: '\uFF3A\uFF3A\uFF3A\uFF27\uFF27', gender: 'Boy', tid: 17070, sid: 2128, clock: 'XX:00', starter: 'Mudkip',
  seenZigzagoon: false, seenWurmple: false, seenWingull: false,
  textSpeed: 'Fast', battleScene: 'Off', battleStyle: 'Set', sound: 'Stereo', buttonMode: 'L=A', frameType: 10,
};

describe('play times as a job', () => {
  it('the sliced runner gives the same list as the direct call', async () => {
    const got = await chunkedTimesRunner({ character: R, seeds: [0xf500, 0x353d], tune: false, limitPerSeed: 50 }, () => {}).done;
    expect(got).toEqual(playTimesFor(R, [0xf500, 0x353d], false, 50));
    expect(got!.length).toBeGreaterThan(0);
  });
  it('reports one step per option combination', () => {
    const g = playTimesSteps(R, [0xf500], true, 5);
    let n = 0; let total = 0;
    let s = g.next();
    while (!s.done) { n++; total = s.value.total; s = g.next(); }
    expect(total).toBe(1440);
    expect(n).toBe(1440);
    const one = playTimesSteps(R, [0xf500], false, 5);
    let m = 0; let t = one.next(); while (!t.done) { m++; t = one.next(); }
    expect(m).toBe(1);
  });
});
