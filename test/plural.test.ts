import { describe, expect, it } from 'vitest';
import { plural } from '../src/ui/plural';

describe('plural', () => {
  it('is singular for 1 and -1 only', () => {
    expect([-2, -1, 0, 1, 2, 1.5].map((n) => plural(n, 'frame'))).toEqual(['frames', 'frame', 'frames', 'frame', 'frames', 'frames']);
  });
  it('takes an irregular plural', () => {
    expect(plural(1, 'entry', 'entries')).toBe('entry');
    expect(plural(3, 'entry', 'entries')).toBe('entries');
  });
});
