import { describe, expect, it } from 'vitest';
import { formatClock } from './Clock';

describe('formatClock', () => {
  it('writes minutes and two digits for the seconds', () => {
    expect(formatClock(125)).toBe('2:05');
    expect(formatClock(60)).toBe('1:00');
    expect(formatClock(9)).toBe('0:09');
  });

  it('rounds up, so the clock shows 0:00 only when the time is out', () => {
    expect(formatClock(0.2)).toBe('0:01');
    expect(formatClock(59.5)).toBe('1:00');
    expect(formatClock(0)).toBe('0:00');
    expect(formatClock(-3)).toBe('0:00');
  });
});
