import { describe, expect, it, vi } from 'vitest';
import { cuesFor } from '../src/core/scheduler';
import { BEEP_IDS, DEFAULT_CUES, flashEnabled, needsConfirmation, parseCueSettings, soundEnabled } from '../src/cues/gating';
import { BEEP_DATA } from '../src/cues/beeps';
import { outputDelayMs } from '../src/ui/audio-controls';
import { FINAL_RATE, audioPlan, beepBytes, startAudioCues } from '../src/cues/audio';

describe('cue mode settings', () => {
  it('defaults to Both with ping1 at full volume and no audio delay', () => {
    expect(DEFAULT_CUES).toMatchObject({ mode: 'both', sound: 'ping1', volume: 100, audioLatencyMs: 0 });
    expect(parseCueSettings(undefined)).toEqual(DEFAULT_CUES);
  });
  it('stays Visual for a save from before cue types, whose one Bias was visual', () => {
    expect(parseCueSettings(undefined, { biasFrames: -4 }).mode).toBe('visual');
    expect(parseCueSettings({ mode: 'audio' }, { biasFrames: -4 }).mode).toBe('audio');
    expect(parseCueSettings(undefined, { extraDelayMs: 9726 }).mode).toBe('both'); // a current save
  });
  it('keeps saved settings that predate the mode, and fixes bad values field by field', () => {
    expect(parseCueSettings({ flashMs: 200, latencyMs: 5, noFlash: true })).toEqual({ ...DEFAULT_CUES, flashMs: 200, latencyMs: 5, noFlash: true });
    const p = parseCueSettings({ mode: 'loud', sound: 'nope', volume: 400, audioLatencyMs: -9999 });
    expect(p).toMatchObject({ mode: 'both', sound: 'ping1', volume: 100, audioLatencyMs: -1000 });
    expect(parseCueSettings({ mode: 'both', sound: 'clack', volume: 40, audioLatencyMs: 80 })).toMatchObject({ mode: 'both', sound: 'clack', volume: 40, audioLatencyMs: 80 });
  });
  it('Audio mode has no flash and no flash warning, Visual has no sound, Both has both', () => {
    const at = (mode: 'visual' | 'audio' | 'both') => ({ ...DEFAULT_CUES, mode, noFlash: false });
    expect([flashEnabled(at('visual'), false), soundEnabled(at('visual'))]).toEqual([true, false]);
    expect([flashEnabled(at('audio'), false), soundEnabled(at('audio'))]).toEqual([false, true]);
    expect([flashEnabled(at('both'), false), soundEnabled(at('both'))]).toEqual([true, true]);
    expect(needsConfirmation(200, 5, at('audio'), false)).toBe(false);
    expect(needsConfirmation(200, 5, at('both'), false)).toBe(true);
  });
});

describe('the embedded beeps', () => {
  it('are the four FlowTimer WAV files: RIFF, 48kHz stereo 16-bit, 45 to 83ms', () => {
    expect([...BEEP_IDS]).toEqual(['ping1', 'ping2', 'click1', 'clack']);
    const ms = BEEP_IDS.map((id) => {
      const b = beepBytes(id);
      const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
      expect(String.fromCharCode(...b.slice(0, 4))).toBe('RIFF');
      expect([v.getUint16(22, true), v.getUint32(24, true), v.getUint16(34, true)]).toEqual([2, 48000, 16]);
      return Math.round(((b.length - 44) / 4 / 48000) * 1000);
    });
    expect(ms).toEqual([45, 83, 50, 57]);
    expect(beepBytes('ping1').length).toBe(8764);
    expect(Object.keys(BEEP_DATA)).toHaveLength(4);
  });
});

describe('audioPlan', () => {
  const cues = cuesFor(2000, 500, 3); // 1000, 1500, 2000 (final)
  it('places each cue on the audio clock from the page clock, with the final one higher', () => {
    const plan = audioPlan(cues, 10_000, 0, 10_000, 5);
    expect(plan.map((p) => p.at)).toEqual([6, 6.5, 7]);
    expect(plan.map((p) => p.rate)).toEqual([1, 1, FINAL_RATE]);
    expect(FINAL_RATE).toBeGreaterThan(1);
  });
  it('a positive audio latency plays the sound that much earlier', () => {
    expect(audioPlan(cues, 10_000, 100, 10_000, 5).map((p) => p.at)).toEqual([5.9, 6.4, 6.9]);
    expect(audioPlan(cues, 10_000, -100, 10_000, 5)[0]!.at).toBeCloseTo(6.1, 10);
  });
  it('measures from now, so time spent decoding is not added', () => {
    expect(audioPlan(cues, 10_000, 0, 10_400, 5).map((p) => p.at)).toEqual([5.6, 6.1, 6.6]);
  });
  it('skips cues already well past and plays a just-missed one at once', () => {
    const plan = audioPlan(cues, 10_000, 0, 11_520, 5); // 1000 is 520ms ago, 1500 is 20ms ago, 2000 is ahead
    expect(plan.map((p) => p.final)).toEqual([false, true]);
    expect(plan[0]!.at).toBe(5); // clamped to now
  });
});

describe('startAudioCues', () => {
  const cues = cuesFor(2000, 500, 3);
  function fakeContext() {
    const sources: { start: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn>; disconnect: ReturnType<typeof vi.fn>; playbackRate: { value: number }; buffer: unknown; connect: ReturnType<typeof vi.fn> }[] = [];
    const gain = { gain: { value: 1 }, connect: vi.fn(), disconnect: vi.fn() };
    const ctx = {
      currentTime: 5, destination: {}, state: 'running', resume: vi.fn(async () => {}),
      createGain: () => gain,
      createBufferSource: () => { const s = { start: vi.fn(), stop: vi.fn(), disconnect: vi.fn(), connect: vi.fn(), playbackRate: { value: 1 }, buffer: null as unknown }; sources.push(s); return s; },
    };
    return { ctx, sources, gain };
  }
  it('schedules every cue at once with the volume as a linear gain, and stop silences them', () => {
    const { ctx, sources, gain } = fakeContext();
    const buffer = {} as AudioBuffer;
    const h = startAudioCues({ ctx: ctx as unknown as AudioContext, buffer, cues, startedAt: 10_000, latencyMs: 0, volume: 40, now: () => 10_000 });
    expect(sources).toHaveLength(3);
    expect(gain.gain.value).toBeCloseTo(0.4, 10);
    expect(sources.map((s) => s.start.mock.calls[0]![0])).toEqual([6, 6.5, 7]);
    expect(sources.map((s) => s.playbackRate.value)).toEqual([1, 1, FINAL_RATE]);
    expect(sources.every((s) => s.buffer === buffer)).toBe(true);
    h.stop();
    expect(sources.every((s) => s.stop.mock.calls.length === 1)).toBe(true);
    expect(gain.disconnect).toHaveBeenCalled();
  });
});

describe('outputDelayMs', () => {
  it('adds the reported output and base latency in whole ms, and says nothing for none', () => {
    expect(outputDelayMs({ outputLatency: 0.0421, baseLatency: 0.01 })).toBe(52);
    expect(outputDelayMs({ baseLatency: 0.0107 })).toBe(11);
    expect(outputDelayMs({ outputLatency: 0 })).toBeNull();
    expect(outputDelayMs(undefined)).toBeNull();
  });
});
