// Task 1 spike. Throwaway: answers three questions about file:// delivery. Not part of the app.
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const results: Record<string, unknown> = {};
const show = () => { $<HTMLTextAreaElement>('results').value = JSON.stringify(results, null, 2); };

// ---- 0. environment
results.env = {
  userAgent: navigator.userAgent,
  protocol: location.protocol,
  origin: location.origin,
  devicePixelRatio: devicePixelRatio,
  screen: `${screen.width}x${screen.height}`,
  hardwareConcurrency: navigator.hardwareConcurrency,
  lowPowerHint: 'check macOS Low Power Mode / battery saver manually',
};
$('env').textContent = JSON.stringify(results.env, null, 2);

// ---- shared: animation-frame gap monitor
let gaps: number[] = [];
let monitoring = false;
function monitorFrames(on: boolean) {
  monitoring = on;
  if (!on) return;
  gaps = [];
  let last = performance.now();
  const tick = (t: number) => {
    gaps.push(t - last);
    last = t;
    if (monitoring) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
const maxGap = () => Math.round(Math.max(0, ...gaps) * 10) / 10;

// ---- 1. worker vs chunked
function loop(n: number, x0: number): number {
  let x = x0;
  for (let i = 0; i < n; i++) x = (Math.imul(x ^ i, 0x41c64e6d) + 0x6073) | 0;
  return x;
}
const workerSrc = `self.onmessage=function(e){var n=e.data,x=0,t0=performance.now();for(var i=0;i<n;i++){x=(Math.imul(x^i,0x41C64E6D)+0x6073)|0;}self.postMessage({x:x,ms:performance.now()-t0});};`;
const w: Record<string, unknown> = {};
results.worker = w;
$('runWorker').onclick = () => {
  const n = Number(($('iters') as HTMLInputElement).value) || 3e8;
  $('workerOut').textContent = 'running...';
  try {
    const url = URL.createObjectURL(new Blob([workerSrc], { type: 'text/javascript' }));
    const worker = new Worker(url);
    monitorFrames(true);
    const t0 = performance.now();
    worker.onmessage = (e: MessageEvent<{ x: number; ms: number }>) => {
      monitorFrames(false);
      w.blobWorker = { ok: true, iterations: n, totalMs: Math.round(performance.now() - t0), workerMs: Math.round(e.data.ms), maxFrameGapMs: maxGap(), checksum: e.data.x };
      $('workerOut').textContent = JSON.stringify(w.blobWorker, null, 2);
      worker.terminate(); URL.revokeObjectURL(url); show();
    };
    worker.onerror = (e) => {
      monitorFrames(false);
      w.blobWorker = { ok: false, error: String(e.message || 'worker error event') };
      $('workerOut').textContent = JSON.stringify(w.blobWorker, null, 2); show();
    };
    worker.postMessage(n);
  } catch (err) {
    w.blobWorker = { ok: false, error: String(err) };
    $('workerOut').textContent = JSON.stringify(w.blobWorker, null, 2); show();
  }
};
$('runChunked').onclick = async () => {
  const n = Number(($('iters') as HTMLInputElement).value) || 3e8;
  $('workerOut').textContent = 'running...';
  monitorFrames(true);
  const t0 = performance.now();
  let done = 0, x = 0;
  const slice = 1_000_000, budget = 8;
  const yieldNow = () => new Promise<void>((r) => { const c = new MessageChannel(); c.port1.onmessage = () => r(); c.port2.postMessage(0); });
  while (done < n) {
    const s0 = performance.now();
    while (done < n && performance.now() - s0 < budget) { const k = Math.min(slice, n - done); x = loop(k, x ^ done); done += k; }
    await yieldNow();
  }
  monitorFrames(false);
  w.chunked = { ok: true, iterations: n, totalMs: Math.round(performance.now() - t0), maxFrameGapMs: maxGap(), checksum: x, sliceBudgetMs: budget };
  $('workerOut').textContent = JSON.stringify(w.chunked, null, 2); show();
};

// ---- 2. localStorage
const ls: Record<string, unknown> = {};
results.localStorage = ls;
const KEY = 'jirachi-spike-1';
function lsRead() {
  try {
    const v = localStorage.getItem(KEY);
    ls.available = true;
    ls.valueOnLoad = v;
    $('lsOut').textContent = `available: yes\nvalue: ${v ?? '(none)'}\norigin: ${location.origin}\nhref: ${location.href}`;
  } catch (err) {
    ls.available = false; ls.error = String(err);
    $('lsOut').textContent = 'localStorage threw: ' + String(err);
  }
  show();
}
$('lsWrite').onclick = () => { try { localStorage.setItem(KEY, new Date().toISOString() + ' from ' + location.href); } catch (e) { ls.writeError = String(e); } lsRead(); };
$('lsClear').onclick = () => { try { localStorage.removeItem(KEY); } catch (e) { ls.clearError = String(e); } lsRead(); };
lsRead();

// ---- 3. cue timing
let hiddenDuring = false;
document.addEventListener('visibilitychange', () => { if (document.hidden) hiddenDuring = true; });
$('squareOnly').onchange = () => { $('square').style.display = ($('squareOnly') as HTMLInputElement).checked ? 'block' : 'none'; };
$('runCue').onclick = () => {
  const interval = 500, count = 120, first = performance.now() + 1500;
  const targets = Array.from({ length: count + 1 }, (_, k) => first + k * interval);
  const errors: number[] = [], deltas: number[] = [];
  let idx = 0, last = 0;
  hiddenDuring = false;
  const squareOnly = ($('squareOnly') as HTMLInputElement).checked;
  const body = document.body, sq = $('square');
  const flash = (final: boolean) => {
    if (squareOnly) { sq.classList.add('on'); setTimeout(() => sq.classList.remove('on'), 120); }
    else { body.classList.add('flash'); body.classList.toggle('final', final); setTimeout(() => body.classList.remove('flash', 'final'), 120); }
  };
  $('cueOut').textContent = 'running for about 61 s... keep this window visible';
  const tick = (t: number) => {
    if (last) deltas.push(t - last);
    last = t;
    const recent = deltas.slice(-30).sort((a, b) => a - b);
    const dt = recent.length ? recent[Math.floor(recent.length / 2)]! : 16.7;
    while (idx < targets.length && targets[idx]! - t < dt / 2) { errors.push(t - targets[idx]!); flash(idx === count); idx++; }
    if (idx < targets.length) requestAnimationFrame(tick); else finish();
  };
  const finish = () => {
    const sorted = [...deltas].sort((a, b) => a - b);
    const med = sorted[Math.floor(sorted.length / 2)] ?? 0;
    const abs = errors.map(Math.abs).sort((a, b) => a - b);
    const r = (x: number) => Math.round(x * 100) / 100;
    const out = {
      cues: errors.length,
      medianFrameMs: r(med), estimatedHz: r(1000 / med),
      maxFrameMs: r(Math.max(...deltas)),
      framesOver1p5xMedian: deltas.filter((d) => d > 1.5 * med).length,
      totalFrames: deltas.length,
      errorMeanMs: r(errors.reduce((a, b) => a + b, 0) / errors.length),
      errorMaxAbsMs: r(abs[abs.length - 1]!),
      errorP95AbsMs: r(abs[Math.floor(abs.length * 0.95)]!),
      halfFrameMs: r(med / 2),
      cuesBeyondHalfFrame: abs.filter((a) => a > med / 2 + 0.5).length,
      hiddenDuringTest: hiddenDuring,
      squareOnly,
    };
    results.cueTiming = out;
    $('cueOut').textContent = JSON.stringify(out, null, 2); show();
  };
  requestAnimationFrame(tick);
};

$('copy').onclick = async () => { show(); try { await navigator.clipboard.writeText($<HTMLTextAreaElement>('results').value); } catch { $<HTMLTextAreaElement>('results').select(); } };
show();
