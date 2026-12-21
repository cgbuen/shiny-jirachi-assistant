// Sound cues (SPEC 5.7). Every cue of a group is scheduled at once on the audio clock, so a throttled or hidden tab
// cannot make one late. The plan is a pure function; `startAudioCues` wires it to Web Audio (injectable for tests).

import type { Cue } from '../core/scheduler';
import { BEEP_DATA } from './beeps';
import type { BeepId } from './gating';

/** The final cue plays the same sound faster, which is higher: 1.5 is a fifth up. */
export const FINAL_RATE = 1.5;
/** A cue this far past is dropped, not played late. */
const LATE_LIMIT_S = 0.05;

export interface PlannedSound { /** Audio clock time in seconds. */ at: number; rate: number; final: boolean }

/**
 * Cue sounds on the audio clock. `nowPerf` (the page clock) and `nowCtx` (the audio clock, seconds) are the same
 * instant, so time spent decoding is not added. A just-missed cue plays at once, an older one is skipped.
 */
export function audioPlan(cues: readonly Cue[], startedAt: number, latencyMs: number, nowPerf: number, nowCtx: number): PlannedSound[] {
  return cues.flatMap((c) => {
    const at = nowCtx + (startedAt + c.atMs - latencyMs - nowPerf) / 1000;
    if (at < nowCtx - LATE_LIMIT_S) return [];
    return [{ at: Math.max(at, nowCtx), rate: c.final ? FINAL_RATE : 1, final: c.final }];
  }).sort((a, b) => a.at - b.at);
}

/** The original WAV file of a beep. */
export function beepBytes(id: BeepId): Uint8Array {
  const bin = atob(BEEP_DATA[id]);
  return Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
}

let shared: AudioContext | undefined;
/** One audio context for the page, made on first use (a click). Undefined where Web Audio is missing. */
export function audioContext(): AudioContext | undefined {
  if (shared) return shared;
  const Ctor = typeof AudioContext === 'undefined' ? undefined : AudioContext;
  if (!Ctor) return undefined;
  try { shared = new Ctor({ latencyHint: 'interactive' }); } catch { return undefined; }
  return shared;
}

const decoded = new WeakMap<AudioContext, Map<BeepId, Promise<AudioBuffer>>>();
/** The beep as an audio buffer, decoded once per context. */
export function decodeBeep(ctx: AudioContext, id: BeepId): Promise<AudioBuffer> {
  let m = decoded.get(ctx);
  if (!m) { m = new Map(); decoded.set(ctx, m); }
  let p = m.get(id);
  if (!p) {
    const b = beepBytes(id);
    p = ctx.decodeAudioData(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer);
    m.set(id, p);
    p.catch(() => m.delete(id)); // a failed decode may be tried again
  }
  return p;
}

/** Resumes a suspended context. False when the browser still will not play sound. */
export async function ensureRunning(ctx: AudioContext): Promise<boolean> {
  if (ctx.state === 'running') return true;
  try { await ctx.resume(); } catch { return false; }
  return (ctx.state as string) === 'running';
}

export interface AudioStart {
  ctx: AudioContext; buffer: AudioBuffer; cues: readonly Cue[]; startedAt: number; latencyMs: number; volume: number;
  /** The page clock; `performance.now` unless a test says otherwise. */
  now?: () => number;
}

/** Schedules every cue sound now. `stop()` silences whatever has not played. */
export function startAudioCues(o: AudioStart): { stop: () => void } {
  const gain = o.ctx.createGain();
  gain.gain.value = o.volume / 100;
  gain.connect(o.ctx.destination);
  const sources: AudioBufferSourceNode[] = [];
  for (const p of audioPlan(o.cues, o.startedAt, o.latencyMs, (o.now ?? (() => performance.now()))(), o.ctx.currentTime)) {
    const s = o.ctx.createBufferSource();
    s.buffer = o.buffer;
    s.playbackRate.value = p.rate;
    s.connect(gain);
    s.start(p.at);
    sources.push(s);
  }
  return {
    stop: () => {
      for (const s of sources) { try { s.stop(); } catch { /* already finished */ } s.disconnect(); }
      gain.disconnect();
    },
  };
}

/** One beep now, for the "play sound" button. */
export async function playPreview(id: BeepId, volume: number, final = false): Promise<boolean> {
  const ctx = audioContext();
  if (!ctx || !(await ensureRunning(ctx))) return false;
  const buffer = await decodeBeep(ctx, id);
  const gain = ctx.createGain();
  gain.gain.value = volume / 100;
  gain.connect(ctx.destination);
  const s = ctx.createBufferSource();
  s.buffer = buffer;
  s.playbackRate.value = final ? FINAL_RATE : 1;
  s.connect(gain);
  s.start();
  return true;
}
