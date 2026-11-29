import { describe, expect, it } from 'vitest';
import { adjustTimer, formatClock, pauseTimer, remainingMs, resumeTimer, startTimer } from './rest-timer';

describe('rest timer', () => {
  it('cuenta con tiempos absolutos y soporta +/-15 s, pausa y reanudar', () => {
    const t0 = startTimer(90, 'Press', 0);
    expect(remainingMs(t0, 30_000)).toBe(60_000);
    const t1 = adjustTimer(t0, 15, 30_000);
    expect(remainingMs(t1, 30_000)).toBe(75_000);
    const t2 = adjustTimer(t1, -15, 30_000);
    expect(remainingMs(t2, 30_000)).toBe(60_000);
    const p = pauseTimer(t2, 40_000);
    expect(remainingMs(p, 100_000)).toBe(50_000);
    const r = resumeTimer(p, 100_000);
    expect(remainingMs(r, 120_000)).toBe(30_000);
    expect(remainingMs(r, 999_999)).toBe(0);
  });
  it('formatClock', () => {
    expect(formatClock(90_000)).toBe('1:30');
    expect(formatClock(4_100)).toBe('0:05');
  });
});
