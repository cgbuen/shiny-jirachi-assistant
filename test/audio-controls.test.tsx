// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/preact';
import { DEFAULT_CUES } from '../src/cues/gating';
import { AudioControls } from '../src/ui/audio-controls';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

// The page keeps one AudioContext (and its decoded beeps) for good, so every test here shares the first one made.
// `decode` is read on each call, so a test can change what decoding does. A failed decode is not kept, so the
// failing test comes first and the working one retries it.
let decode: () => Promise<unknown> = async () => ({});
const source = { start: vi.fn(), connect: vi.fn(), playbackRate: { value: 1 }, buffer: null as unknown };
function stubAudio() {
  source.start.mockClear();
  class FakeContext {
    state = 'running'; destination = {}; outputLatency = 0.02; baseLatency = 0.01;
    resume = async () => {};
    decodeAudioData = () => decode();
    createGain = () => ({ gain: { value: 1 }, connect: vi.fn() });
    createBufferSource = () => source;
  }
  vi.stubGlobal('AudioContext', FakeContext);
  return source;
}

const mount = () => render(<AudioControls id="t" settings={{ ...DEFAULT_CUES, mode: 'audio' }} onChange={() => {}} />);

describe('Play sound', () => {
  it('says so when the beep cannot be decoded, and does not leave an unhandled rejection', async () => {
    decode = () => Promise.reject(new Error('bad data'));
    const source = stubAudio();
    mount();
    fireEvent.click(screen.getByRole('button', { name: 'Play final cue sound' }));
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('The browser could not play this sound.'));
    expect(source.start).not.toHaveBeenCalled();
    expect(screen.queryByTestId('output-delay')).toBeNull();
  });

  it('plays the sound and shows what the browser reports for the output delay', async () => {
    decode = async () => ({});
    const source = stubAudio();
    mount();
    fireEvent.click(screen.getByRole('button', { name: 'Play sound' }));
    await waitFor(() => expect(screen.getByTestId('output-delay').textContent).toContain('about 30ms'));
    expect(source.start).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('status')).toBeNull();
  });
});
