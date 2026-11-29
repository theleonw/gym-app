import { describe, expect, it } from 'vitest';
import { routinePayloadSchema } from './routine-schema';

const ex = { exercise_id: '0fa943de-fb33-4891-bad3-e3e789b63920', target_sets: 3, rep_min: 6, rep_max: 8, rest_seconds: 150 };

describe('routinePayloadSchema', () => {
  it('acepta un payload mínimo y aplica defaults', () => {
    const r = routinePayloadSchema.parse({ name: 'Push/Pull', days: [{ name: 'Push', exercises: [ex] }] });
    expect(r.days[0]!.exercises[0]!.warmup_sets).toBe(0);
    expect(r.activate).toBe(false);
  });
  it('rechaza rep_min > rep_max', () => {
    const r = routinePayloadSchema.safeParse({ name: 'X', days: [{ name: 'D', exercises: [{ ...ex, rep_min: 12, rep_max: 8 }] }] });
    expect(r.success).toBe(false);
  });
  it('rechaza días vacíos y más de 7 días', () => {
    expect(routinePayloadSchema.safeParse({ name: 'X', days: [] }).success).toBe(false);
    const days = Array.from({ length: 8 }, () => ({ name: 'D', exercises: [ex] }));
    expect(routinePayloadSchema.safeParse({ name: 'X', days }).success).toBe(false);
  });
});
