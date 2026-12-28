// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/preact';
import { playTimeFrames } from '../src/core/checksum';
import { DEFAULT_CUES, type CueSettings } from '../src/cues/gating';
import { initialRun, type RunState } from '../src/state/run';
import { Run } from '../src/ui/run';

afterEach(cleanup);
const at = (patch: Partial<RunState>): RunState => ({ ...initialRun(), ...patch });
const view = (state: RunState, cue: Partial<CueSettings>) =>
  render(<Run state={state} dispatch={() => {}} cue={{ ...DEFAULT_CUES, ...cue }} reducedMotion={false} />);

describe('cue wording in the Run', () => {
  it.each([
    ['both', false, '8 flashes and beeps'],
    ['audio', false, '8 beeps'],
    ['visual', false, '8 flashes'],
    ['visual', true, '8 ticks on the sweep bar'],
    ['both', true, '8 beeps'],
  ] as const)('the Commit step names what %s cues do (never flash: %s)', (mode, noFlash, words) => {
    view(at({ step: 'arm', startedAt: 0, id: { frame: 4500, tid: 17070, sid: 2128 }, target: playTimeFrames(8, 2, 27) }), { mode, noFlash });
    expect(screen.getByTestId('arm-cues').textContent).toBe(`Cues: ${words}, 500ms apart, the last one at the target.`);
  });

  it.each([['both', true], ['audio', true], ['visual', false]] as const)('the Start step warns about Bluetooth when %s cues make sound: %s', (mode, warns) => {
    view(at({ step: 'start' }), { mode });
    expect(screen.queryByTestId('start-bluetooth') !== null).toBe(warns);
  });
});
