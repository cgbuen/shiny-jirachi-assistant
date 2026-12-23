import { describe, expect, it } from 'vitest';
import { runAnnouncement } from '../src/ui/announce';

const at = (step: 'plan' | 'start' | 'tid' | 'target' | 'arm', armed = false, finished = false) => ({ step, armed, finished });

describe('runAnnouncement', () => {
  it('names the step, its number and the total when the step changes', () => {
    expect(runAnnouncement(at('plan'), at('start'))).toBe('Step 2 of 5: Start.');
    expect(runAnnouncement(at('target'), at('arm'))).toBe('Step 5 of 5: Commit.');
    expect(runAnnouncement(at('tid'), at('plan'))).toBe('Step 1 of 5: Plan.'); // Start over
  });
  it('says Committed when the run is armed, and Back to the Target step when it is let go (the step changes too, the armed change wins)', () => {
    expect(runAnnouncement(at('arm'), at('arm', true))).toBe('Committed. The timer is running.');
    expect(runAnnouncement(at('arm', true), at('target'))).toBe('Back to the Target step.');
  });
  it('says the Plan step, not Back to the Target step, when New attempt on the Done card starts over', () => {
    expect(runAnnouncement(at('arm', true), at('plan'))).toBe('Step 1 of 5: Plan.');
  });
  it('says Done once, when the committed Run finishes', () => {
    expect(runAnnouncement(at('arm', true), at('arm', true, true))).toBe('Done. Add this attempt to the log.');
    expect(runAnnouncement(at('arm', true, true), at('arm', true, true))).toBeNull();
  });
  it('says nothing when neither changed', () => {
    expect(runAnnouncement(at('target'), at('target'))).toBeNull();
    expect(runAnnouncement(at('arm', true), at('arm', true))).toBeNull();
  });
});
