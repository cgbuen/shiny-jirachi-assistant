import { useEffect, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import type { Cue } from '../core/scheduler';
import { audioContext, decodeBeep, ensureRunning, startAudioCues } from './audio';
import { flashEnabled, soundEnabled, type CueSettings } from './gating';
import { scheduleCues, startCueLoop, type FlashKind, type Fired } from './raf-engine';
import { sweepAt } from './sweep';

/** The system "reduce motion" preference. */
export const prefersReducedMotion = (): boolean =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export interface CueRun {
  /** `performance.now()` value at Start. Cue times are milliseconds after it. */
  startedAt: number;
  cues: readonly Cue[];
  /** Time from the first to the final cue of one group. */
  span: number;
}

/**
 * Draws the cues for a run inside one panel: the sweep bar (always shown while running), the cue sound when the
 * mode has one, and, if flashing is on, the panel's own background flash (mid-tone colors, a different one for the final cue).
 * `children` (the countdown, for example) sit in the panel and flash with it. Nothing outside the panel
 * flashes, and there is no full-page mode.
 */
export function CueRunner(props: {
  run: CueRun | null; settings: CueSettings; reducedMotion?: boolean; onFire?: (f: Fired) => void;
  children?: ComponentChildren;
  /** Called every frame with the time since Start, in ms. */
  onTick?: (timerMs: number) => void;
  /** Called with the median frame period (ms) when the run ends. */
  onEnd?: (periodMs: number) => void;
}) {
  const reduced = props.reducedMotion ?? prefersReducedMotion();
  const flashOn = flashEnabled(props.settings, reduced);
  const soundOn = soundEnabled(props.settings);
  const [flash, setFlash] = useState<FlashKind>('none');
  const [blocked, setBlocked] = useState(false);
  const [wasHidden, setWasHidden] = useState(false);
  const [ticks, setTicks] = useState<number[]>([]);
  const fill = useRef<HTMLDivElement>(null);
  const last = useRef<{ flash: FlashKind; key: string }>({ flash: 'none', key: '' });
  const cb = useRef(props);
  cb.current = props;

  useEffect(() => {
    const run = props.run;
    if (!run) { setFlash('none'); setTicks([]); return; }
    const sched = scheduleCues(run.cues, run.startedAt, props.settings.latencyMs);
    const loop = startCueLoop({
      cues: sched,
      flashMs: props.settings.flashMs,
      onFire: (f) => cb.current.onFire?.(f),
      onFrame: (t, kind) => {
        cb.current.onTick?.(t - run.startedAt);
        const sw = sweepAt(run.cues, t - run.startedAt, run.span);
        if (fill.current) fill.current.style.transform = `scaleX(${sw?.progress ?? 0})`;
        const key = sw ? sw.ticks.join(',') : '';
        if (key !== last.current.key) { last.current.key = key; setTicks(sw ? sw.ticks : []); }
        const shown: FlashKind = flashOn ? kind : 'none';
        if (shown !== last.current.flash) { last.current.flash = shown; setFlash(shown); }
      },
    });
    return () => { cb.current.onEnd?.(loop.period()); loop.stop(); last.current = { flash: 'none', key: '' }; setFlash('none'); };
  }, [props.run, props.settings.flashMs, props.settings.latencyMs, flashOn]);

  // A hidden tab stops drawing, so the flash and sweep bar can be late. Remember it for the run and after, until the next run.
  useEffect(() => {
    if (!props.run) return;
    setWasHidden(document.hidden);
    const on = () => { if (document.hidden) setWasHidden(true); };
    document.addEventListener('visibilitychange', on);
    return () => document.removeEventListener('visibilitychange', on);
  }, [props.run]);

  // The sound: every cue is scheduled at once on the audio clock once the beep is decoded.
  useEffect(() => {
    const run = props.run;
    setBlocked(false);
    if (!run || !soundOn) return;
    let cancelled = false;
    let handle: { stop: () => void } | undefined;
    const { sound, volume, audioLatencyMs } = props.settings;
    (async () => {
      const ctx = audioContext();
      if (!ctx || !(await ensureRunning(ctx))) { if (!cancelled) setBlocked(true); return; }
      const buffer = await decodeBeep(ctx, sound);
      if (cancelled) return;
      handle = startAudioCues({ ctx, buffer, cues: run.cues, startedAt: run.startedAt, latencyMs: audioLatencyMs, volume });
    })().catch(() => { if (!cancelled) setBlocked(true); });
    return () => { cancelled = true; handle?.stop(); };
  }, [props.run, soundOn, props.settings.sound, props.settings.volume, props.settings.audioLatencyMs]);

  return (
    <>
      <div class={flash === 'none' ? 'cue-panel' : `cue-panel ${flash}`} hidden={!props.run} data-testid="cue-panel">
        {props.children}
        {blocked ? <p class="notice" role="status" data-testid="sound-blocked">The browser did not allow sound, so this run has no sound. Click the page, then start again.</p> : null}
        <div class="sweep" role="img" aria-label="Sweep bar: time to the final cue">
          <div class="sweep-fill" ref={fill} />
          {ticks.map((x, i) => (
            <span key={i} class={i === ticks.length - 1 ? 'sweep-tick final' : 'sweep-tick'} style={{ left: `${x * 100}%` }} />
          ))}
        </div>
      </div>
      {wasHidden ? (
        <p class="notice" role="status" data-testid="tab-hidden">
          This tab was hidden during the run, so the flash and the sweep bar may have been late.{soundOn ? ' The sound was scheduled ahead and should still be on time.' : ''} Keep the page in front and visible, then run it again.
        </p>
      ) : null}
    </>
  );
}
